import re
from types import SimpleNamespace

import pytest
from django.contrib.auth.context_processors import PermWrapper
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.template.loader import render_to_string
from django.urls import reverse

from cursos.forms import CursoForm
from cursos.models import Curso
from usuarios.web_navigation import _administration, _legajos

pytestmark = pytest.mark.django_db


@pytest.fixture
def editor(client, django_user_model):
    usuario = django_user_model.objects.create_user(username="editor-cursos")
    usuario.user_permissions.add(
        *Permission.objects.filter(content_type__app_label="cursos")
    )
    client.force_login(usuario)
    return usuario


@pytest.fixture
def borrador():
    return {
        "titulo": "Primer curso",
        "descripcion": "Descripción breve.",
        "presentacion": "Bienvenida.",
        "objetivos": "Practicar",
        "recorrido": "Inicio\nMateriales",
        "video_integrador": "https://example.org/video",
        "puntos": "40",
        "material-TOTAL_FORMS": "2",
        "material-INITIAL_FORMS": "0",
        "material-0-titulo": "Guía",
        "material-0-tipo": "pdf",
        "material-0-url": "https://example.org/guia.pdf",
        "material-0-ORDER": "2",
        "material-1-titulo": "Demostración",
        "material-1-tipo": "video",
        "material-1-url": "https://example.org/demo",
        "material-1-ORDER": "1",
        "pregunta-TOTAL_FORMS": "1",
        "pregunta-INITIAL_FORMS": "0",
        "pregunta-0-enunciado": "Elegí la opción correcta.",
        "pregunta-0-opciones": "Primera\nSegunda",
        "pregunta-0-correctas": "2",
        "minimo_aciertos": "1",
    }


def test_programa_navegacion_y_formulario_pas(client, editor):
    menu = _legajos(editor, vat_sidebar_only=False)
    fch = next(item for item in menu["children"] if item["id"] == "fch")
    assert [(item["label"], item["href"]) for item in fch["children"]] == [
        ("Constructor de Cursos", "/v2/cursos/"),
        ("Cursos para aprobar", "/v2/cursos/para-aprobar/"),
    ]
    url = reverse("cursos_programas")
    assert client.get(url).status_code == 200
    assert client.post(url, {"programa": "otro"}).context["form"].errors["programa"]
    listado = reverse("cursos_listar", args=["pas"])
    assert client.post(url, {"programa": "pas"}).url == listado
    assert client.get(listado).status_code == 200
    assert client.get(reverse("cursos_listar", args=["otro"])).status_code == 404
    assert client.get(reverse("cursos_crear", args=["otro"])).status_code == 404
    alta = client.get(reverse("cursos_crear", args=["pas"]))
    assert alta.status_code == 200
    assert alta.context["form"].fields["puntos"].required
    assert "puntos" not in CursoForm().fields
    assert b'data-curso-formset="material"' in alta.content


def test_guardar_previsualizar_y_editar_borrador(client, editor, borrador):
    alta = client.post(reverse("cursos_crear", args=["pas"]), borrador)
    curso = Curso.objects.get()
    vista_previa = reverse("cursos_previsualizar", args=[curso.pk])
    assert alta.url == vista_previa
    assert curso.programa == "pas"
    assert curso.puntos == 40
    assert [fila["titulo"] for fila in curso.materiales] == ["Demostración", "Guía"]
    assert curso.preguntas[0]["correctas"] == [2]
    previa = client.get(vista_previa)
    assert previa.status_code == 200
    assert b"40 puntos" in previa.content
    assert b"Primer curso" in client.get(reverse("cursos_listar", args=["pas"])).content

    editar = reverse("cursos_editar", args=[curso.pk])
    assert client.get(editar).context["preguntas"].initial[0]["correctas"] == "2"
    video, guia = curso.materiales
    borrador.update(
        {
            "puntos": "0",
            "material-INITIAL_FORMS": "2",
            "material-0-id": guia["id"],
            "material-0-titulo": "Guía actualizada",
            "material-1-id": video["id"],
            "material-1-DELETE": "on",
            "pregunta-INITIAL_FORMS": "1",
            "pregunta-0-id": curso.preguntas[0]["id"],
        }
    )
    assert client.post(editar, borrador).url == vista_previa
    curso.refresh_from_db()
    assert curso.puntos == 0
    assert len(curso.materiales) == 1
    assert curso.materiales[0]["id"] == guia["id"]
    assert curso.materiales[0]["titulo"] == "Guía actualizada"


@pytest.mark.parametrize("valor", ["", "-1", "1.5"])
def test_pas_rechaza_puntos_invalidos(client, editor, borrador, valor):
    borrador["puntos"] = valor
    respuesta = client.post(reverse("cursos_crear", args=["pas"]), borrador)
    assert respuesta.context["form"].errors["puntos"]
    assert not Curso.objects.exists()


@pytest.mark.parametrize(
    ("campo", "valor", "formulario", "error"),
    [
        ("material-0-url", "ftp://example.org/guia.pdf", "materiales", "url"),
        ("pregunta-0-correctas", "3", "preguntas", "correctas"),
        ("pregunta-0-correctas", "A", "preguntas", "correctas"),
        ("pregunta-0-correctas", "1, 1", "preguntas", "correctas"),
        ("pregunta-0-opciones", "Igual\nIgual", "preguntas", "opciones"),
        ("minimo_aciertos", "2", "form", "minimo_aciertos"),
    ],
)
def test_valida_materiales_y_evaluacion(
    client, editor, borrador, campo, valor, formulario, error
):
    borrador[campo] = valor
    respuesta = client.post(reverse("cursos_crear", args=["pas"]), borrador)
    errores = respuesta.context[formulario].errors
    assert error in (errores if formulario == "form" else errores[0])
    assert not Curso.objects.exists()


def test_permisos_de_lectura_y_edicion(client, django_user_model):
    usuario = django_user_model.objects.create_user(username="lector-cursos")
    client.force_login(usuario)
    url = reverse("cursos_programas")
    assert client.get(url).status_code == 403
    assert _administration(usuario, vat_sidebar_only=False) is None

    usuario.user_permissions.add(
        Permission.objects.get(content_type__app_label="cursos", codename="view_curso")
    )
    assert client.get(url).status_code == 200
    alta = reverse("cursos_crear", args=["pas"])
    assert client.get(alta).status_code == 403
    assert client.post(alta, {}).status_code == 403


def test_borrador_admite_filas_opcionales_vacias(client, editor, borrador):
    datos = {
        clave: valor
        for clave, valor in borrador.items()
        if not clave.startswith(("material-", "pregunta-"))
    }
    datos.update(
        {
            "material-TOTAL_FORMS": "1",
            "material-INITIAL_FORMS": "0",
            "material-0-tipo": "",
            "pregunta-TOTAL_FORMS": "1",
            "pregunta-INITIAL_FORMS": "0",
            "minimo_aciertos": "",
        }
    )
    respuesta = client.post(reverse("cursos_crear", args=["pas"]), datos)
    assert respuesta.status_code == 302
    curso = Curso.objects.get()
    assert curso.materiales == []
    assert curso.preguntas == []


def test_subir_descargar_y_reemplazar_pdf(client, editor, borrador):
    contenido = b"%PDF-1.7\nPrueba de adjunto"
    borrador["material-0-url"] = ""
    borrador["material-0-archivo_pdf"] = SimpleUploadedFile(
        "guia.pdf", contenido, content_type="application/pdf"
    )
    assert (
        client.post(reverse("cursos_crear", args=["pas"]), borrador).status_code == 302
    )
    curso = Curso.objects.get()
    guia = curso.materiales[1]
    assert guia["pdf_adjunto"]
    descarga = reverse("cursos_descargar_pdf", args=[curso.pk, guia["id"]])
    respuesta = client.get(descarga)
    assert respuesta.status_code == 200
    assert b"".join(respuesta.streaming_content) == contenido
    assert respuesta["Content-Disposition"] == 'attachment; filename="guia.pdf"'

    editar = reverse("cursos_editar", args=[curso.pk])
    borrador.pop("material-0-archivo_pdf")
    borrador.update(
        {
            "material-INITIAL_FORMS": "2",
            "material-0-id": guia["id"],
            "material-1-id": curso.materiales[0]["id"],
            "pregunta-INITIAL_FORMS": "1",
            "pregunta-0-id": curso.preguntas[0]["id"],
        }
    )
    assert client.post(editar, borrador).status_code == 302
    assert client.get(descarga).status_code == 200
    borrador["material-0-url"] = "https://example.org/guia.pdf"
    assert client.post(editar, borrador).status_code == 302
    assert client.get(descarga).status_code == 404
    assert not curso.archivos_pdf.exists()


def test_rechaza_archivo_que_no_es_pdf(client, editor, borrador):
    borrador["material-0-url"] = ""
    borrador["material-0-archivo_pdf"] = SimpleUploadedFile(
        "guia.pdf", b"archivo incorrecto", content_type="application/pdf"
    )
    respuesta = client.post(reverse("cursos_crear", args=["pas"]), borrador)
    assert (
        "Seleccioná un archivo PDF válido."
        in respuesta.context["materiales"].errors[0]["archivo_pdf"]
    )
    assert not Curso.objects.exists()


def test_descarga_requiere_permiso_y_material_del_curso(
    client, django_user_model, editor, borrador
):
    borrador["material-0-url"] = ""
    borrador["material-0-archivo_pdf"] = SimpleUploadedFile("guia.pdf", b"%PDF-1.7")
    client.post(reverse("cursos_crear", args=["pas"]), borrador)
    curso = Curso.objects.get()
    guia = curso.materiales[1]
    assert (
        client.get(
            reverse("cursos_descargar_pdf", args=[curso.pk + 1, guia["id"]])
        ).status_code
        == 404
    )
    client.force_login(
        django_user_model.objects.create_user(username="sin-permiso-pdf")
    )
    assert (
        client.get(
            reverse("cursos_descargar_pdf", args=[curso.pk, guia["id"]])
        ).status_code
        == 403
    )


@pytest.mark.parametrize(
    ("correctas", "tipo", "control"),
    [
        ("2", "Selección simple", b'type="radio"'),
        ("1, 2", "Selección múltiple", b'type="checkbox"'),
    ],
)
def test_vista_previa_indica_tipo_de_seleccion(
    client, editor, borrador, correctas, tipo, control
):
    borrador["pregunta-0-correctas"] = correctas
    respuesta = client.post(
        reverse("cursos_crear", args=["pas"]), borrador, follow=True
    )
    assert tipo.encode() in respuesta.content
    assert control in respuesta.content


def test_editar_muestra_solo_las_filas_guardadas_y_registra_cambios(
    client, editor, borrador
):
    client.post(reverse("cursos_crear", args=["pas"]), borrador)
    curso = Curso.objects.get()
    editar = reverse("cursos_editar", args=[curso.pk])
    respuesta = client.get(editar)
    assert len(respuesta.context["materiales"].forms) == 2
    assert len(respuesta.context["preguntas"].forms) == 1
    assert b"Agregar material" in respuesta.content
    assert b"Agregar pregunta" in respuesta.content
    assert "id_pregunta-1-enunciado" not in respuesta.content.decode()

    video, guia = curso.materiales
    borrador.update(
        {
            "material-INITIAL_FORMS": "2",
            "material-0-id": guia["id"],
            "material-1-id": video["id"],
            "pregunta-INITIAL_FORMS": "1",
            "pregunta-0-id": curso.preguntas[0]["id"],
        }
    )
    assert client.post(editar, borrador).status_code == 302
    assert curso.historial.count() == 1
    borrador["titulo"] = "Título actualizado"
    borrador["pregunta-0-enunciado"] = "Pregunta actualizada"
    # Los índices iniciales siguen el orden de los materiales guardados.
    assert client.post(editar, borrador).status_code == 302
    cambio = curso.historial.first()
    assert cambio.accion == "edicion"
    assert cambio.usuario == editor.username
    assert cambio.fecha is not None
    assert cambio.campos == ["Título", "Preguntas de evaluación"]
    previa = client.get(reverse("cursos_previsualizar", args=[curso.pk]))
    assert b"Historial de cambios" in previa.content
    assert b"Preguntas de evaluaci" in previa.content


def test_editar_curso_sin_preguntas_ofrece_agregar_sin_abrir_campos(client, editor):
    curso = Curso.objects.create(programa="pas", titulo="Sin preguntas", puntos=0)
    respuesta = client.get(reverse("cursos_editar", args=[curso.pk]))
    assert not respuesta.context["materiales"].forms
    assert not respuesta.context["preguntas"].forms
    assert b"Agregar pregunta" in respuesta.content
    assert b'id="id_pregunta-0-enunciado"' not in respuesta.content


@pytest.mark.parametrize(
    ("ruta", "activo"),
    [
        ("cursos/<int:pk>/editar/", True),
        ("vat/cursos/<int:pk>/", False),
        ("api/vat/web/cursos/", False),
    ],
)
def test_menu_marca_cursos_solo_en_sus_rutas(rf, editor, ruta, activo):
    request = rf.get("/")
    request.user = editor
    request.resolver_match = SimpleNamespace(route=ruta)
    html = render_to_string(
        "includes/sidebar/opciones.html",
        {"request": request, "perms": PermWrapper(editor)},
    )
    enlace = re.search(
        r'<a href="/v2/cursos/"\s+class="([^"]*)"',
        html,
    )
    assert enlace
    assert ("active" in enlace.group(1).split()) is activo
