"""SISOC#3052 REQ-02 (informe HML 03/12/2026, 3.3): el territorial se
autoasigna el Primer Seguimiento desde la app.

Mismas reglas que los posteriores (solo en comedores de su zona, con un
relevamiento del que colgar el ciclo, ``client_uuid`` idempotente) y la del
backoffice: un solo primer seguimiento por relevamiento, con ``numero_orden=1``.
"""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from comedores.models import Comedor
from core.models import Provincia
from relevamientos.models import PrimerSeguimiento, Relevamiento
from users.models import TerritorialComedorProvincia


def _cliente_territorial(nombre, provincia):
    user = get_user_model().objects.create_user(
        username=f"terr_{nombre}", email=f"terr_{nombre}@example.com", password="x"
    )
    user.profile.es_territorial_comedor = True
    user.profile.save(update_fields=["es_territorial_comedor"])
    TerritorialComedorProvincia.objects.create(
        profile=user.profile, provincia=provincia
    )
    token, _ = Token.objects.get_or_create(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    return client


def _comedor(nombre, provincia):
    return Comedor.objects.create(nombre=f"Comedor {nombre}", provincia=provincia)


def _url(comedor):
    return f"/api/territorial/comedores/{comedor.id}/seguimientos/"


def _alta_primer(client, comedor, uuid):
    return client.post(
        _url(comedor), {"client_uuid": uuid, "tipo": "primer"}, format="json"
    )


@pytest.mark.django_db
def test_autoasignar_primer_seguimiento_crea_el_numero_1_del_ciclo():
    provincia = Provincia.objects.create(nombre="Prov primer ok")
    comedor = _comedor("primer ok", provincia)
    relevamiento = Relevamiento.objects.create(comedor=comedor, estado="Finalizado")
    client = _cliente_territorial("primer_ok", provincia)

    response = _alta_primer(client, comedor, "uuid-primer-ok")

    assert response.status_code == 201
    assert response.data["tipo"] == "primer"
    assert response.data["numero_orden"] == 1
    assert response.data["id_relevamiento"] == relevamiento.id
    assert response.data["asignado_desde_sisoc"] is False
    seguimiento = PrimerSeguimiento.objects.get()
    assert seguimiento.origen == PrimerSeguimiento.ORIGEN_APP
    assert seguimiento.estado == PrimerSeguimiento.ESTADO_ASIGNADO


@pytest.mark.django_db
def test_autoasignar_primer_seguimiento_rechaza_si_el_ciclo_ya_tiene_uno():
    provincia = Provincia.objects.create(nombre="Prov primer dup")
    comedor = _comedor("primer dup", provincia)
    relevamiento = Relevamiento.objects.create(comedor=comedor, estado="Finalizado")
    PrimerSeguimiento.objects.create(
        id_relevamiento=relevamiento,
        tipo=PrimerSeguimiento.TIPO_PRIMER,
        numero_orden=1,
    )
    client = _cliente_territorial("primer_dup", provincia)

    response = _alta_primer(client, comedor, "uuid-primer-dup")

    assert response.status_code == 409
    assert "primer seguimiento" in response.data["detail"]
    assert PrimerSeguimiento.objects.count() == 1


@pytest.mark.django_db
def test_autoasignar_primer_seguimiento_es_idempotente_por_client_uuid():
    provincia = Provincia.objects.create(nombre="Prov primer idem")
    comedor = _comedor("primer idem", provincia)
    Relevamiento.objects.create(comedor=comedor, estado="Finalizado")
    client = _cliente_territorial("primer_idem", provincia)

    primera = _alta_primer(client, comedor, "uuid-primer-idem")
    segunda = _alta_primer(client, comedor, "uuid-primer-idem")

    assert primera.status_code == 201
    assert segunda.status_code == 200
    assert segunda.data["id"] == primera.data["id"]
    assert PrimerSeguimiento.objects.count() == 1


@pytest.mark.django_db
def test_posterior_despues_del_primer_autoasignado_toma_el_numero_2():
    provincia = Provincia.objects.create(nombre="Prov primer post")
    comedor = _comedor("primer post", provincia)
    Relevamiento.objects.create(comedor=comedor, estado="Finalizado")
    client = _cliente_territorial("primer_post", provincia)

    _alta_primer(client, comedor, "uuid-primer-post-1")
    response = client.post(
        _url(comedor),
        {"client_uuid": "uuid-primer-post-2", "tipo": "posterior"},
        format="json",
    )

    assert response.status_code == 201
    assert response.data["numero_orden"] == 2


@pytest.mark.django_db
def test_autoasignar_primer_seguimiento_fuera_de_zona_devuelve_404():
    provincia = Provincia.objects.create(nombre="Prov primer mia")
    ajena = Provincia.objects.create(nombre="Prov primer ajena")
    comedor_ajeno = _comedor("primer ajeno", ajena)
    Relevamiento.objects.create(comedor=comedor_ajeno, estado="Finalizado")
    client = _cliente_territorial("primer_zona", provincia)

    response = _alta_primer(client, comedor_ajeno, "uuid-primer-zona")

    assert response.status_code == 404
    assert not PrimerSeguimiento.objects.exists()
