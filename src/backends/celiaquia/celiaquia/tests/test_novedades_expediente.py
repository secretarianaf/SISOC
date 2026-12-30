import pytest
from django.urls import reverse

from celiaquia.tests.test_api_escrituras import (
    _coordinador,
    _expediente_con_legajo,
    _provincial,
    _tecnico,
    territorio,
)

from celiaquia.tests.test_api import otro_territorio  # noqa: F401

pytestmark = pytest.mark.django_db


def test_novedad_finalizado_es_por_usuario_y_por_evento(client, territorio):
    primero = _provincial("novedad_primero", territorio[0])
    segundo = _provincial("novedad_segundo", territorio[0])
    coord = _coordinador("novedad_coord")
    expediente, _ = _expediente_con_legajo(
        primero, territorio, "37900001", "NOVEDAD", estado="CRUCE_FINALIZADO"
    )

    def url(action):
        return reverse(f"celiaquia-expediente-{action}", args=[expediente.pk])

    def detalle(usuario):
        client.force_login(usuario)
        response = client.get(url("detail"))
        assert response.status_code == 200
        return response.json()["novedades_pendientes"]

    assert detalle(primero) == []
    client.force_login(coord)
    assert client.post(url("finalizar")).status_code == 200
    assert detalle(coord) == []

    anteriores = detalle(primero)
    assert len(anteriores) == 1
    assert detalle(segundo) == anteriores
    lista = reverse("celiaquia-expediente-list")
    assert client.get(lista).json()["results"][0]["tiene_novedad"] is True

    client.force_login(coord)
    assert (
        client.post(url("reabrir"), {"motivo": "Control de prueba"}).status_code == 200
    )
    assert client.post(url("finalizar")).status_code == 200

    client.force_login(primero)
    assert client.post(url("leer-novedades"), {"ids": anteriores}).status_code == 204
    nuevas = detalle(primero)
    assert len(nuevas) == 1
    assert nuevas != anteriores
    assert client.post(url("leer-novedades"), {"ids": anteriores}).status_code == 204
    assert detalle(primero) == nuevas
    assert client.post(url("leer-novedades"), {"ids": nuevas}).status_code == 204
    assert client.get(lista).json()["results"][0]["tiene_novedad"] is False
    assert detalle(segundo) == anteriores + nuevas


def test_asignacion_nueva_avisa_solo_al_tecnico_destinatario(
    client, territorio, otro_territorio
):
    propietario = _provincial("novedad_asig_prov", territorio[0])
    ajeno = _provincial("novedad_asig_ajeno", otro_territorio[0])
    coord = _coordinador("novedad_asig_coord")
    a, b, c = [_tecnico(f"novedad_asig_{letra}") for letra in "abc"]
    expediente, _ = _expediente_con_legajo(
        propietario, territorio, "37900002", "NOVEDAD-2", estado="RECEPCIONADO"
    )

    def url(action):
        return reverse(f"celiaquia-expediente-{action}", args=[expediente.pk])

    def asignar(tecnico):
        client.force_login(coord)
        assert (
            client.post(url("asignar-tecnico"), {"tecnico_id": tecnico.pk}).status_code
            == 200
        )

    asignar(a)
    client.force_login(a)
    ids_a = client.get(url("detail")).json()["novedades_pendientes"]
    assert len(ids_a) == 1
    assert client.post(url("leer-novedades"), {"ids": ids_a}).status_code == 204
    asignar(a)
    asignar(b)

    client.force_login(a)
    assert client.get(url("detail")).json()["novedades_pendientes"] == []
    client.force_login(b)
    ids_b = client.get(url("detail")).json()["novedades_pendientes"]
    assert len(ids_b) == 1
    assert ids_b != ids_a
    assert client.post(url("leer-novedades"), {"ids": ids_a}).status_code == 204
    assert client.get(url("detail")).json()["novedades_pendientes"] == ids_b

    for usuario in [ajeno, c]:
        client.force_login(usuario)
        assert client.get(url("detail")).status_code == 404
        assert client.post(url("leer-novedades"), {"ids": ids_b}).status_code == 404
    client.force_login(b)
    assert client.get(url("detail")).json()["novedades_pendientes"] == ids_b
