"""Issue 2998: /api/users/me/ acotado y con duración de la llamada interna en logs."""

import logging
from unittest import mock

import pytest
import requests
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from comedores.models import Comedor, Programas
from pwa.identity_services import contexto_espacios
from core.internal_services import RespuestaInterna, pedir_json_interno
from core.models import Provincia
from django.test import RequestFactory
from pwa.models import AccesoComedorPWA

CLAVES_ME = {
    "id",
    "username",
    "email",
    "first_name",
    "last_name",
    "is_superuser",
    "is_staff",
    "groups",
    "profile",
    "scope",
    "pwa",
    "roles",
    "permissions",
    "espacios_comunitarios_disponible",
}
MAX_QUERIES_ME = 15  # 14 representante; +1 alcance territorial provincial
MAX_QUERIES_CONTEXTO = 7
CONTEXT_PATH = "/interno/espacios/contexto/"


def _usuario_con_espacios(username, cantidad, provincial=False):
    provincia = Provincia.objects.create(nombre=f"Provincia {username}")
    programa = Programas.objects.create(nombre=f"Programa {username}")
    user = get_user_model().objects.create_user(
        username=username, email=f"{username}@example.com", password="pass12345"
    )
    ids = []
    for i in range(cantidad):
        comedor = Comedor.objects.create(
            nombre=f"Espacio {username} {i}", provincia=provincia, programa=programa
        )
        AccesoComedorPWA.objects.create(
            user=user,
            comedor=comedor,
            rol=AccesoComedorPWA.ROL_REPRESENTANTE,
            activo=True,
        )
        ids.append(comedor.id)
    if provincial:
        user.profile.es_usuario_provincial = True
        user.profile.provincia = provincia
        user.profile.save(update_fields=["es_usuario_provincial", "provincia"])
    return user, ids


def _get_me(user):
    token, _ = Token.objects.get_or_create(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    with CaptureQueriesContext(connection) as queries:
        response = client.get("/api/users/me/")
    assert response.status_code == 200
    return response, len(queries)


@pytest.mark.django_db
@pytest.mark.parametrize("provincial", [False, True])
def test_users_me_queries_no_dependen_de_cantidad_de_espacios(provincial):
    user_1, _ = _usuario_con_espacios("u1", 1, provincial=provincial)
    user_n, _ = _usuario_con_espacios("un", 25, provincial=provincial)

    _, queries_1 = _get_me(user_1)
    _, queries_n = _get_me(user_n)

    assert queries_1 == queries_n
    assert queries_n <= MAX_QUERIES_ME


@pytest.mark.django_db
def test_contexto_espacios_queries_no_dependen_de_cantidad_de_espacios():
    user_1, _ = _usuario_con_espacios("c1", 1)
    user_n, _ = _usuario_con_espacios("cn", 25)
    factory = RequestFactory()
    conteos = []
    for user in (user_1, user_n):
        request = factory.get(CONTEXT_PATH)
        request.user = user
        with CaptureQueriesContext(connection) as queries:
            respuesta = contexto_espacios(request)
        assert respuesta.status == 200
        conteos.append(len(queries))

    assert conteos[0] == conteos[1]
    assert conteos[1] <= MAX_QUERIES_CONTEXTO


@pytest.mark.django_db
def test_users_me_contrato_representante_sin_cambios():
    user, ids = _usuario_con_espacios("contrato", 3)

    response, _ = _get_me(user)

    assert set(response.data.keys()) == CLAVES_ME
    assert sorted(response.data["pwa"]["comedores_representados"]) == sorted(ids)
    assert response.data["espacios_comunitarios_disponible"] is True


@pytest.fixture
def servicio_remoto():
    with (
        mock.patch(
            "core.internal_services.backend_de_app",
            return_value={"origin": "http://backend-x"},
        ),
        mock.patch("core.internal_services.requests.request") as request_mock,
    ):
        yield request_mock


def _respuesta_ok():
    ctx = mock.MagicMock()
    ctx.__enter__.return_value.status_code = 200
    ctx.__enter__.return_value.json.return_value = {"pwa": {}}
    return ctx


def _llamar():
    request = RequestFactory().get("/api/users/me/")
    return pedir_json_interno(request, "pwa", CONTEXT_PATH)


def test_llamada_interna_lenta_registra_duracion(servicio_remoto, caplog):
    servicio_remoto.return_value = _respuesta_ok()
    with mock.patch("core.internal_services.time.monotonic", side_effect=[10.0, 10.8]):
        with caplog.at_level(logging.WARNING, logger="core.internal_services"):
            respuesta = _llamar()

    assert respuesta == RespuestaInterna(200, {"pwa": {}})
    mensajes = [r.getMessage() for r in caplog.records]
    assert any(
        "Servicio interno lento" in m and "duracion_ms=800" in m for m in mensajes
    )


def test_llamada_interna_rapida_no_registra_warning(servicio_remoto, caplog):
    servicio_remoto.return_value = _respuesta_ok()
    with mock.patch("core.internal_services.time.monotonic", side_effect=[10.0, 10.05]):
        with caplog.at_level(logging.WARNING, logger="core.internal_services"):
            _llamar()

    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]


def test_llamada_interna_con_timeout_registra_error_y_duracion(servicio_remoto, caplog):
    servicio_remoto.side_effect = requests.Timeout()
    with caplog.at_level(logging.WARNING, logger="core.internal_services"):
        respuesta = _llamar()

    assert respuesta == RespuestaInterna(503, None)
    mensajes = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert len(mensajes) == 1
    assert mensajes[0].startswith(
        "Servicio interno no disponible: GET /interno/espacios/contexto/"
    )
    assert "Timeout" in mensajes[0]
    assert "duracion_ms=" in mensajes[0]
