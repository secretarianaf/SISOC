"""Issue 2998: `page_size` en /api/comedores/ y filas acotadas a la página."""

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from comedores.api_views import ComedorDetailViewSet
from comedores.models import Comedor, Programas
from core.models import Provincia
from pwa.models import AccesoComedorPWA, CoordinadorEquipoTecnicoPWA

URL = "/api/comedores/"


def _cliente(user):
    token, _ = Token.objects.get_or_create(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    return client


def _usuario(username, **extra):
    return get_user_model().objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password="testpass123",
        **extra,
    )


def _crear_comedores(cantidad, prefijo="Espacio"):
    provincia, _ = Provincia.objects.get_or_create(nombre="Cordoba")
    programa, _ = Programas.objects.get_or_create(nombre="Abordaje Comunitario")
    return [
        Comedor.objects.create(
            nombre=f"{prefijo} {indice:03d}",
            provincia=provincia,
            programa=programa,
        )
        for indice in range(cantidad)
    ]


def _representante(comedores, username="rep_2998"):
    user = _usuario(username)
    for comedor in comedores:
        AccesoComedorPWA.objects.create(
            user=user,
            comedor=comedor,
            rol=AccesoComedorPWA.ROL_REPRESENTANTE,
            activo=True,
        )
    return user


def _coordinador(comedores, username="coord_2998"):
    user = _usuario(username)
    scope = CoordinadorEquipoTecnicoPWA.objects.create(user=user, activo=True)
    scope.comedores_adicionales.add(*comedores)
    return user


def _consultas_pagina_1(user):
    client = _cliente(user)
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(URL)
    assert response.status_code == 200
    return len(ctx.captured_queries)


@pytest.mark.django_db
def test_sin_parametro_devuelve_10_por_defecto():
    user = _representante(_crear_comedores(25))

    response = _cliente(user).get(URL)

    assert response.status_code == 200
    assert response.data["count"] == 25
    assert len(response.data["results"]) == 10


@pytest.mark.django_db
def test_page_size_se_respeta_hasta_el_maximo():
    user = _representante(_crear_comedores(25))

    response = _cliente(user).get(URL, {"page_size": 20})

    assert response.status_code == 200
    assert len(response.data["results"]) == 20
    assert response.data["count"] == 25


@pytest.mark.django_db
@pytest.mark.parametrize("pedido", ["100", "500"])
def test_page_size_por_encima_del_maximo_aplica_el_maximo(pedido):
    user = _representante(_crear_comedores(120))

    response = _cliente(user).get(URL, {"page_size": pedido})

    assert response.status_code == 200
    assert len(response.data["results"]) == 100
    assert response.data["count"] == 120


@pytest.mark.django_db
@pytest.mark.parametrize("pedido", ["abc", "0", "-3", ""])
def test_page_size_invalido_usa_el_default(pedido):
    user = _representante(_crear_comedores(25))

    response = _cliente(user).get(URL, {"page_size": pedido})

    assert response.status_code == 200
    assert len(response.data["results"]) == 10


@pytest.mark.django_db
def test_segunda_pagina_mantiene_el_orden_nombre_id():
    comedores = _crear_comedores(25)
    user = _representante(comedores)
    esperados = [c.id for c in sorted(comedores, key=lambda c: (c.nombre, c.id))]

    response = _cliente(user).get(URL, {"page": 2, "page_size": 20})

    assert response.status_code == 200
    assert [row["id"] for row in response.data["results"]] == esperados[20:]


@pytest.mark.django_db
def test_usuario_no_pwa_tambien_respeta_page_size():
    _crear_comedores(25)
    admin = _usuario("admin_2998", is_superuser=True, is_staff=True)

    response = _cliente(admin).get(URL, {"page_size": 20})

    assert response.status_code == 200
    assert len(response.data["results"]) == 20
    assert response.data["count"] == 25


@pytest.mark.django_db
def test_filas_de_la_pagina_igual_a_las_del_listado_completo():
    user = _representante(_crear_comedores(15))
    view = ComedorDetailViewSet()
    completas = [dict(row) for row in view._get_pwa_spaces_selector_rows(user)]

    response = _cliente(user).get(URL)

    assert len(completas) == 15
    assert [dict(row) for row in response.data["results"]] == completas[:10]
    assert response.data["results"][0]["tipo_asociacion"] == "espacio"


@pytest.mark.django_db
def test_consultas_de_pagina_1_no_dependen_de_la_cantidad_de_espacios_representante():
    user_uno = _representante(_crear_comedores(1, "Uno"), "rep_uno")
    user_n = _representante(_crear_comedores(30, "Muchos"), "rep_muchos")

    assert _consultas_pagina_1(user_uno) == _consultas_pagina_1(user_n)


@pytest.mark.django_db
def test_consultas_de_pagina_1_no_dependen_de_la_cantidad_de_espacios_coordinador():
    user_uno = _coordinador(_crear_comedores(1, "Uno"), "coord_uno")
    user_n = _coordinador(_crear_comedores(30, "Muchos"), "coord_muchos")

    assert _consultas_pagina_1(user_uno) == _consultas_pagina_1(user_n)


@pytest.mark.django_db
def test_coordinador_conserva_tipo_asociacion():
    user = _coordinador(_crear_comedores(3))

    response = _cliente(user).get(URL)

    assert response.status_code == 200
    assert {row["tipo_asociacion"] for row in response.data["results"]} == {
        "coordinador_equipo_tecnico"
    }
