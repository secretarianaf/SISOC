from copy import deepcopy

import pytest
from django.contrib.auth.models import Permission
from django.test import Client
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework_api_key.models import APIKey

from cursos.tests.datos_constructor import archivo_de_prueba, completar_borrador

pytestmark = pytest.mark.django_db


@pytest.fixture
def actores(django_user_model, settings):
    settings.DEBUG = False
    settings.ENVIRONMENT = "dev"
    settings.ALLOWED_HOSTS = ["localhost", "testserver"]

    def cliente(usuario, permisos):
        persona = django_user_model.objects.create_user(username=usuario)
        persona.user_permissions.add(
            *Permission.objects.filter(
                content_type__app_label="cursos", codename__in=permisos
            )
        )
        sesion = APIClient()
        sesion.force_login(persona)
        return sesion

    editor = cliente("cursos_editor", ("view_curso", "add_curso", "change_curso"))
    revisor = cliente("cursos_revisor", ("view_curso", "aprobar_curso"))
    visitante = cliente("cursos_visitante", ())
    _, clave = APIKey.objects.create_key(name="FCH prueba constructor")
    fch = Client(HTTP_AUTHORIZATION=f"Api-Key {clave}", HTTP_HOST="localhost:8001")
    return editor, revisor, visitante, fch


def respuesta_json(respuesta, codigo=200):
    assert respuesta.status_code == codigo, respuesta.content
    return respuesta.json()


def detalle_url(curso):
    return reverse("cursos_constructor_detalle", args=[curso["id"]])


def accion(cliente, curso, nombre, codigo=200, **datos):
    return respuesta_json(
        cliente.post(
            reverse("cursos_constructor_accion", args=[curso["id"]]),
            {"revision": curso["revision"], "accion": nombre, **datos},
            format="json",
        ),
        codigo,
    )


def guardar(cliente, curso, borrador, codigo=200):
    return respuesta_json(
        cliente.put(
            detalle_url(curso),
            {"revision": curso["revision"], "borrador": borrador},
            format="json",
        ),
        codigo,
    )


def preparar_curso(editor):
    curso = respuesta_json(editor.post(reverse("cursos_constructor_lista")), 201)
    assert (curso["estado"], curso["estado_publicacion"], curso["activo"]) == (
        "borrador",
        "sin_publicar",
        False,
    )
    assert curso["publicacion_anterior"] is None
    adjuntos = [
        respuesta_json(
            editor.post(
                reverse("cursos_constructor_subir", args=[curso["id"]]),
                {"archivo": archivo_de_prueba(clase), "clase": clase},
                format="multipart",
            ),
            201,
        )
        for clase in ("portada", "mapa", "modulo")
    ]
    borrador = completar_borrador(curso["borrador"], "Curso PAS de prueba", *adjuntos)
    guardado = guardar(editor, curso, borrador)
    assert all(p["completo"] for p in guardado["pasos"])
    assert guardado["borrador"]["categoria"] == "PAS"
    assert guardado["borrador"]["nombre_interno"] == "Curso-de-prueba"
    return guardado


def revisar_todo(revisor, curso):
    for momento in curso["momentos"]:
        curso = accion(revisor, curso, "revisar", momento=momento["id"], revisado=True)
    assert all(m["revisado"] for m in curso["momentos"])
    return curso


def test_revision_devolucion_publicacion_y_reactivacion(actores):
    editor, revisor, _, fch = actores
    borrador = preparar_curso(editor)
    pk = borrador["id"]
    publico = reverse("cursos_api_detalle", args=[pk])
    lista = reverse("cursos_constructor_lista")
    assert fch.get(publico).status_code == 404

    pendiente = accion(editor, borrador, "enviar")
    assert (pendiente["estado"], pendiente["estado_publicacion"]) == (
        "pendiente",
        "sin_publicar",
    )
    assert (
        respuesta_json(revisor.get(lista, {"bandeja": "true"}))["results"][0]["id"]
        == pk
    )
    assert "detail" in accion(revisor, pendiente, "aprobar", 400)
    assert "detail" in guardar(editor, pendiente, pendiente["borrador"], 400)

    modulo = pendiente["borrador"]["modulos"][0]["id"]
    observado = accion(
        revisor,
        pendiente,
        "revisar",
        momento=modulo,
        comentario="Agregá el objetivo del recurso.",
    )
    devuelto = accion(
        revisor, observado, "pedir_cambios", comentario="Revisá el primer módulo."
    )
    assert devuelto["estado"] == "con_cambios"
    assert "detail" in accion(editor, devuelto, "enviar", 400)
    cambios = deepcopy(devuelto["borrador"])
    cambios["modulos"][0]["descripcion"] = "Objetivo: conocer el flujo completo."
    corregido = guardar(editor, devuelto, cambios)
    assert guardar(editor, devuelto, cambios, 409)["detail"]
    resuelto = accion(editor, corregido, "resolver", momento=modulo)
    reenviado = accion(editor, resuelto, "enviar")
    publicado = accion(revisor, revisar_todo(revisor, reenviado), "aprobar")
    assert (
        publicado["estado"],
        publicado["estado_publicacion"],
        publicado["activo"],
    ) == ("aprobado", "publicado", True)
    version = respuesta_json(fch.get(publico))
    pregunta = version["evaluacion"]["preguntas"][0]
    assert (pregunta["tipo"], pregunta["correctas"]) == ("multiple", [1])
    assert version["encuesta_cierre"]["preguntas"][0]["tipo"] == "seleccion_multiple"
    archivo = version["modulos"][0]["archivo"]["url"]
    descarga = fch.get(archivo)
    assert descarga.status_code == 200
    assert descarga["Content-Type"] == "application/pdf"
    assert b"".join(descarga.streaming_content).startswith(b"%PDF-")

    for params in ({}, {"bandeja": "true"}):
        verdes = respuesta_json(
            (revisor if params else editor).get(lista, {**params, "publicados": "true"})
        )
        assert [fila["id"] for fila in verdes["results"]] == [pk]
        assert verdes["conteos"]["publicados"] == 1

    editado = guardar(
        editor, publicado, {**publicado["borrador"], "titulo": "Versión nueva"}
    )
    assert editado["estado_publicacion"] == "cambios_pendientes"
    assert editado["publicacion_anterior"]["titulo"] == version["titulo"]
    assert editado["borrador"]["titulo"] == "Versión nueva"
    assert respuesta_json(editor.get(lista, {"publicados": "true"}))["count"] == 1
    assert respuesta_json(fch.get(publico)) == version
    assert editado["pasos"][1]["modificado"] is True
    assert editado["pasos"][0]["modificado"] is False
    pendiente = accion(editor, editado, "enviar")
    assert pendiente["publicacion_anterior"] == editado["publicacion_anterior"]
    observado = accion(
        revisor, pendiente, "revisar", momento="inicio", comentario="Revisá el inicio."
    )
    devuelto = accion(revisor, observado, "pedir_cambios")
    assert devuelto["estado"] == "con_cambios"
    assert devuelto["activo"] is True
    for cliente, params in ((editor, {}), (revisor, {"bandeja": "true"})):
        con_cambios = respuesta_json(
            cliente.get(lista, {**params, "estado": "con_cambios", "page_size": 1})
        )
        assert con_cambios["count"] == 1
        assert con_cambios["conteos"]["con_cambios"] == 1
        assert [fila["id"] for fila in con_cambios["results"]] == [pk]
    assert respuesta_json(fch.get(publico)) == version
    descartado = accion(editor, devuelto, "descartar")
    assert descartado["estado_flujo"] == "aprobado"
    assert descartado["borrador"]["titulo"] == publicado["borrador"]["titulo"]
    assert respuesta_json(fch.get(publico)) == version
    editado = guardar(
        editor, descartado, {**descartado["borrador"], "titulo": "Versión nueva"}
    )

    assert "detail" in accion(editor, editado, "ocultar", 403)
    inactivo = accion(revisor, editado, "ocultar")
    assert (inactivo["estado"], inactivo["estado_publicacion"], inactivo["activo"]) == (
        "desactivado",
        "sin_publicar",
        False,
    )
    assert respuesta_json(fch.get(publico)) == {**version, "activo": False}
    assert inactivo["ocultado_en"]
    assert (
        respuesta_json(revisor.get(lista, {"bandeja": "true", "ocultos": "true"}))[
            "count"
        ]
        == 1
    )
    reeditado = guardar(editor, inactivo, {**inactivo["borrador"], "puntos": 45})
    assert reeditado["estado"] == "desactivado"
    pendiente = accion(editor, reeditado, "enviar")
    assert pendiente["estado_publicacion"] == "sin_publicar"
    reactivado = accion(revisor, revisar_todo(revisor, pendiente), "aprobar")
    assert reactivado["estado_publicacion"] == "sin_publicar"
    reactivado = accion(revisor, reactivado, "mostrar")
    assert reactivado["estado_publicacion"] == "publicado"
    final = respuesta_json(fch.get(publico))
    assert (final["titulo"], final["puntos"], final["activo"]) == (
        "Versión nueva",
        45,
        True,
    )

    historial_url = reverse("cursos_constructor_historial", args=[pk])
    historial = respuesta_json(editor.get(historial_url, {"page_size": 100}))["results"]
    assert {c["accion"] for c in historial} >= {
        "Pidió cambios",
        "Desactivó el curso",
        "Reactivó el curso",
        "Publicó el curso",
    }
    assert historial[0]["usuario"] == "cursos_revisor"


def test_permisos_csrf_y_adjunto_de_otro_curso(actores):
    editor, revisor, visitante, fch = actores
    lista = reverse("cursos_constructor_lista")
    assert APIClient().get(lista).status_code == 401
    assert visitante.get(lista).status_code == 403
    assert editor.get(lista, {"bandeja": "true"}).status_code == 403
    assert revisor.post(lista).status_code == 403
    curso = preparar_curso(editor)
    otro = respuesta_json(editor.post(lista), 201)
    error = guardar(editor, otro, curso["borrador"], 400)
    assert "no corresponde a este curso" in error["detail"]
    assert fch.get(curso["borrador"]["imagen_portada"]["url"]).status_code == 401
    pendiente = accion(editor, curso, "enviar")
    assert "detail" in accion(editor, pendiente, "aprobar", 403)
    assert "detail" in accion(revisor, pendiente, "ocultar", 400)
    sesion_csrf = APIClient(enforce_csrf_checks=True)
    sesion_csrf.cookies = editor.cookies
    assert sesion_csrf.post(lista).status_code == 403
    csrf = (
        sesion_csrf.get(reverse("cursos_constructor_acceso")).cookies["csrftoken"].value
    )
    assert sesion_csrf.post(lista, HTTP_X_CSRFTOKEN=csrf).status_code == 201


@pytest.mark.parametrize("tipo,correctas", [("simple", [1, 2]), ("multiple", [])])
def test_evaluacion_invalida_bloquea_envio(actores, tipo, correctas):
    editor, _, _, _ = actores
    curso = preparar_curso(editor)
    borrador = deepcopy(curso["borrador"])
    borrador["preguntas"][0].update(tipo=tipo, correctas=correctas)
    guardado = guardar(editor, curso, borrador)
    assert not next(p for p in guardado["pasos"] if p["id"] == "evaluacion")["completo"]
    assert "detail" in accion(editor, guardado, "enviar", 400)


def test_busqueda_y_orden_por_titulo_ignoran_mayusculas(actores):
    editor = actores[0]
    lista = reverse("cursos_constructor_lista")
    for titulo in ("Zoonosis", "alimentos sanos", "Seguridad alimentaria"):
        curso = respuesta_json(editor.post(lista), 201)
        guardar(editor, curso, {**curso["borrador"], "titulo": titulo})

    def titulos(**params):
        pagina = respuesta_json(editor.get(lista, params))
        return [fila["titulo"] for fila in pagina["results"]]

    assert titulos(q="SEGURIDAD") == ["Seguridad alimentaria"]
    assert titulos(q="seguridad") == ["Seguridad alimentaria"]
    assert titulos(orden="titulo") == [
        "alimentos sanos",
        "Seguridad alimentaria",
        "Zoonosis",
    ]


def test_publicacion_limpia_opciones_de_la_encuesta(actores):
    editor, revisor, _, fch = actores
    curso = preparar_curso(editor)
    borrador = deepcopy(curso["borrador"])
    seleccion = borrador["encuesta_cierre"]["preguntas"][0]
    seleccion["opciones"] = ["Mapa", "", " Evaluación ", "Mapa", "   ", ""]
    borrador["encuesta_cierre"]["preguntas"].append(
        {
            "id": "5f0d7f0e-9d0a-4a47-9a55-6d0c1d9e1b11",
            "tipo": "abierta",
            "enunciado": "¿Algún comentario?",
            "opciones": ["Sobrante", ""],
        }
    )
    guardado = guardar(editor, curso, borrador)
    pendiente = accion(editor, guardado, "enviar")
    accion(revisor, revisar_todo(revisor, pendiente), "aprobar")

    version = respuesta_json(fch.get(reverse("cursos_api_detalle", args=[curso["id"]])))
    assert [p["opciones"] for p in version["encuesta_cierre"]["preguntas"]] == [
        ["Mapa", "Evaluación"],
        [],
    ]
