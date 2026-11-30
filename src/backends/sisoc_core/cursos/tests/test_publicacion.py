from copy import deepcopy
from datetime import timedelta
from importlib import import_module
from types import SimpleNamespace

import pytest
from django.apps import apps
from django.db import connection
from django.contrib.auth.models import Permission
from django.test import Client
from django.urls import reverse
from django.utils import timezone
from rest_framework_api_key.models import APIKey

from cursos.models import Curso

pytestmark = pytest.mark.django_db


@pytest.fixture
def curso():
    return Curso.objects.create(
        programa=Curso.Programa.PAS,
        titulo="Ejemplo PAS",
        descripcion="Descripción.",
        presentacion="Bienvenida.",
        objetivos="Primero\nSegundo",
        recorrido="Inicio\nEvaluación",
        puntos=40,
        materiales=[
            {
                "id": "a",
                "titulo": "Guía",
                "tipo": "pdf",
                "descripcion": "",
                "url": "https://example.org/guia.pdf",
            },
            {
                "id": "81530560-95d2-45d8-a70a-8d0a1e914cae",
                "titulo": "Adjunto",
                "tipo": "pdf",
                "descripcion": "",
                "url": "",
                "pdf_adjunto": True,
            },
        ],
        preguntas=[
            {
                "id": "p1",
                "enunciado": "Una opción",
                "opciones": ["A", "B"],
                "correctas": [1],
            },
            {
                "id": "p2",
                "enunciado": "Dos opciones",
                "opciones": ["A", "B"],
                "correctas": [1, 2],
            },
        ],
    )


@pytest.fixture
def api_fch(settings):
    settings.DEBUG = False
    settings.ENVIRONMENT = "dev"
    settings.ALLOWED_HOSTS = ["localhost", "testserver"]
    _, clave = APIKey.objects.create_key(name="VAT pruebas")
    return Client(HTTP_HOST="localhost:8001", HTTP_AUTHORIZATION=f"Api-Key {clave}")


def test_publicacion_y_version_del_catalogo(api_fch, client, superuser, curso):
    catalogo = reverse("cursos_api_catalogo")
    detalle = reverse("cursos_api_detalle", args=[curso.pk])
    assert catalogo == "/api/cursos/"
    assert detalle == f"/api/cursos/{curso.pk}/"
    publicar = reverse("cursos_publicar", args=[curso.pk])
    assert api_fch.get(catalogo).json() == {"total": 0, "cursos": []}
    assert api_fch.get(detalle).status_code == 404

    client.force_login(superuser)
    previa = reverse("cursos_previsualizar", args=[curso.pk])
    assert publicar.encode() in client.get(previa).content
    assert client.get(publicar).status_code == 405
    assert client.post(publicar).url == previa

    respuesta = api_fch.get(detalle)
    contenido = respuesta.json()
    assert respuesta.status_code == 200
    assert respuesta["Cache-Control"] == "no-store"
    assert contenido["objetivos"] == ["Primero", "Segundo"]
    assert contenido["materiales"][0]["url"] == "https://example.org/guia.pdf"
    assert contenido["materiales"][1]["pdf_adjunto"]
    assert contenido["materiales"][1]["url"] is None
    assert contenido["evaluacion"]["minimo_aciertos"] == 2
    assert [p["tipo"] for p in contenido["evaluacion"]["preguntas"]] == [
        "simple",
        "multiple",
    ]
    assert [p["correctas"] for p in contenido["evaluacion"]["preguntas"]] == [
        [1],
        [1, 2],
    ]
    otro = Curso.objects.create(
        programa=Curso.Programa.PAS, titulo="Borrador privado", puntos=0
    )
    assert api_fch.get(reverse("cursos_api_detalle", args=[otro.pk])).status_code == 404
    resumen = api_fch.get(catalogo, {"programa": "pas"}).json()
    assert resumen["total"] == 1
    assert resumen["cursos"][0]["id"] == curso.pk
    assert "evaluacion" not in resumen["cursos"][0]
    assert api_fch.get(catalogo, {"programa": "otro"}).status_code == 400

    curso.refresh_from_db()
    curso.titulo = "Cambió el borrador"
    curso.preguntas[0]["correctas"] = [2]
    curso.save()
    version = api_fch.get(detalle).json()
    assert version["titulo"] == "Ejemplo PAS"
    assert version["evaluacion"]["preguntas"][0]["correctas"] == [1]
    assert api_fch.get(catalogo).json()["cursos"][0]["titulo"] == "Ejemplo PAS"
    assert b"Publicar cambios" in client.get(previa).content
    assert client.post(publicar).status_code == 302
    version = api_fch.get(detalle).json()
    assert version["titulo"] == "Cambió el borrador"
    assert version["evaluacion"]["preguntas"][0]["correctas"] == [2]


def test_publicar_requiere_edicion_y_csrf(client, django_user_model, superuser, curso):
    lector = django_user_model.objects.create_user(username="lector-de-publicaciones")
    lector.user_permissions.add(
        Permission.objects.get(content_type__app_label="cursos", codename="view_curso")
    )
    client.force_login(lector)
    url = reverse("cursos_publicar", args=[curso.pk])
    assert client.post(url).status_code == 403
    con_csrf = Client(enforce_csrf_checks=True)
    con_csrf.force_login(superuser)
    assert con_csrf.post(url).status_code == 403
    curso.refresh_from_db()
    assert curso.publicado is None


def test_ambos_get_aceptan_una_api_key_valida_de_sisoc(
    api_fch, client, curso, superuser
):
    client.force_login(superuser)
    assert client.post(reverse("cursos_publicar", args=[curso.pk])).status_code == 302
    otra, clave_otra = APIKey.objects.create_key(name="Otra integración")
    for url in (
        reverse("cursos_api_catalogo"),
        reverse("cursos_api_detalle", args=[curso.pk]),
    ):
        assert api_fch.get(url, HTTP_HOST="testserver").status_code == 200
        assert client.get(url).status_code == 403
        assert (
            client.get(url, HTTP_AUTHORIZATION=f"Api-Key {clave_otra}").status_code
            == 200
        )
        assert (
            client.get(
                url, HTTP_AUTHORIZATION=f"Api-Key {otra.prefix}.valor-incorrecto"
            ).status_code
            == 403
        )


@pytest.mark.parametrize(
    "atributos",
    [
        {"revoked": True},
        {"expiry_date": timezone.now() - timedelta(days=1)},
    ],
)
def test_api_key_revocada_o_vencida(client, curso, atributos):
    registro, clave = APIKey.objects.create_key(name="VAT pruebas")
    APIKey.objects.filter(pk=registro.pk).update(**atributos)
    for url in (
        reverse("cursos_api_catalogo"),
        reverse("cursos_api_detalle", args=[curso.pk]),
    ):
        assert client.get(url, HTTP_AUTHORIZATION=f"Api-Key {clave}").status_code == 403


def test_desactivar_y_reactivar_conserva_el_curso_en_ambos_get(
    api_fch, client, superuser, curso
):
    client.force_login(superuser)
    previo = reverse("cursos_previsualizar", args=[curso.pk])
    estado = reverse("cursos_estado", args=[curso.pk])
    detalle = reverse("cursos_api_detalle", args=[curso.pk])
    catalogo = reverse("cursos_api_catalogo")

    assert client.post(estado, {"accion": "desactivar"}).status_code == 404
    assert b"Vista previa del borrador" in client.get(previo).content
    assert client.post(reverse("cursos_publicar", args=[curso.pk])).status_code == 302
    previa = client.get(previo).content
    assert b"Vista previa del curso" in previa
    assert b"Editar curso" in previa
    assert api_fch.get(detalle).json()["activo"] is True
    assert client.get(estado).status_code == 405
    assert client.post(estado, {"accion": "otro"}).status_code == 400
    assert client.post(estado, {"accion": "desactivar"}).status_code == 302
    assert client.post(estado, {"accion": "desactivar"}).status_code == 302
    assert api_fch.get(detalle).json()["activo"] is False
    assert api_fch.get(catalogo).json()["cursos"][0]["activo"] is False
    assert b"Inactivo" in client.get(reverse("cursos_listar", args=["pas"])).content
    assert b"Reactivar curso" in client.get(previo).content

    assert client.post(estado, {"accion": "activar"}).status_code == 302
    assert api_fch.get(detalle).json()["activo"] is True
    assert list(curso.historial.values_list("accion", flat=True)) == [
        "reactivacion",
        "desactivacion",
        "publicacion",
    ]


def test_desactivar_requiere_permiso_de_edicion(
    client, django_user_model, superuser, curso
):
    url = reverse("cursos_estado", args=[curso.pk])
    client.force_login(superuser)
    assert client.post(reverse("cursos_publicar", args=[curso.pk])).status_code == 302
    lector = django_user_model.objects.create_user(
        username="lector-de-cursos-inactivos"
    )
    lector.user_permissions.add(
        Permission.objects.get(content_type__app_label="cursos", codename="view_curso")
    )
    client.force_login(lector)
    assert client.post(url, {"accion": "desactivar"}).status_code == 403
    curso.refresh_from_db()
    assert curso.activo


@pytest.mark.parametrize("pendiente", [False, True])
def test_migracion_respeta_el_contenido_publicado(curso, pendiente):
    migracion = import_module("cursos.migrations.0005_respuestas_publicadas")
    curso.publicacion = {"evaluacion": {"preguntas": deepcopy(curso.preguntas)}}
    for pregunta in curso.publicacion["evaluacion"]["preguntas"]:
        pregunta.pop("correctas")
    curso.publicado = curso.actualizado
    curso.save(update_fields=["publicado", "publicacion"])
    if pendiente:
        curso.preguntas[0]["correctas"] = [2]
        curso.save()
    editor = SimpleNamespace(connection=connection)
    migracion.incorporar_respuestas(apps, editor)
    curso.refresh_from_db()
    primera = curso.publicacion["evaluacion"]["preguntas"][0]
    assert primera["correctas"] == (None if pendiente else [1])
    migracion.quitar_respuestas(apps, editor)
    curso.refresh_from_db()
    assert "correctas" not in curso.publicacion["evaluacion"]["preguntas"][0]
