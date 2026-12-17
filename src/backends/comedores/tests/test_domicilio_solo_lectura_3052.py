"""#3052 REQ-03 (ticket #003778): el territorial ve el domicilio del comedor pero no lo edita.

1. ``PATCH /api/relevamiento`` con token de usuario descarta el domicilio del
   bloque ``comedor`` y aplica el resto. Las versiones anteriores de la app lo
   mandan en cada envío, así que no se rechaza. Las API keys de integración lo
   siguen aplicando.
2. ``PATCH /api/territorial/comedores/<id>/`` rechaza con 400 un cambio de
   domicilio. El alta conserva el domicilio editable.
"""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient
from rest_framework_api_key.models import APIKey

from comedores.models import Comedor
from core.models import Provincia
from relevamientos.models import Relevamiento
from users.models import TerritorialComedorProvincia

pytestmark = pytest.mark.django_db

RELEVAMIENTO_URL = "/api/relevamiento"

DOMICILIO_ORIGINAL = {
    "calle": "Choele Choel",
    "numero": 831,
    "entre_calle_1": "Alsina",
    "entre_calle_2": "Mitre",
    "barrio": "Valentín Alsina",
    "codigo_postal": 1822,
    "partido": "Lanús",
}

DOMICILIO_NUEVO = {
    "calle": "Pisada",
    "numero": "742",
    "entre_calle_1": "Otra",
    "entre_calle_2": "Otra más",
    "barrio": "Centro",
    "codigo_postal": "9999",
    "partido": "Otro partido",
}


def _territorial(nombre, provincia):
    user = get_user_model().objects.create_user(
        username=f"terr_{nombre}", password="testpass123"
    )
    user.profile.es_territorial_comedor = True
    user.profile.save(update_fields=["es_territorial_comedor"])
    TerritorialComedorProvincia.objects.create(
        profile=user.profile, provincia=provincia
    )
    token, _ = Token.objects.get_or_create(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    return user, client


def _cliente_api_key():
    _, key = APIKey.objects.create_key(name="gestionar-domicilio-3052")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Api-Key {key}")
    return client


def _comedor(nombre):
    provincia = Provincia.objects.create(nombre=f"Prov {nombre}")
    comedor = Comedor.objects.create(
        nombre=f"Comedor {nombre}", provincia=provincia, **DOMICILIO_ORIGINAL
    )
    return provincia, comedor


def _domicilio(comedor):
    comedor.refresh_from_db()
    return {campo: getattr(comedor, campo) for campo in DOMICILIO_ORIGINAL}


def test_el_territorial_no_cambia_el_domicilio_desde_la_visita_inicial():
    provincia, comedor = _comedor("dom_terr_3052")
    user, client = _territorial("dom_3052", provincia)
    relevamiento = Relevamiento.objects.create(
        comedor=comedor, estado="Visita pendiente", territorial_user=user
    )

    response = client.patch(
        RELEVAMIENTO_URL,
        {
            "sisoc_id": relevamiento.id,
            "comedor": {**DOMICILIO_NUEVO, "comienzo": "01/01/2015"},
        },
        format="json",
    )

    assert response.status_code == 200, response.data
    assert _domicilio(comedor) == DOMICILIO_ORIGINAL
    assert comedor.comienzo == 2015


def test_la_api_key_de_integracion_sigue_actualizando_el_domicilio():
    _, comedor = _comedor("dom_key_3052")
    relevamiento = Relevamiento.objects.create(
        comedor=comedor, estado="Visita pendiente"
    )

    response = _cliente_api_key().patch(
        RELEVAMIENTO_URL,
        {"sisoc_id": relevamiento.id, "comedor": DOMICILIO_NUEVO},
        format="json",
    )

    assert response.status_code == 200, response.data
    domicilio = _domicilio(comedor)
    assert domicilio["calle"] == "Pisada"
    assert domicilio["numero"] == 742
    assert domicilio["barrio"] == "Centro"


def test_el_territorial_no_cambia_el_domicilio_desde_la_ficha_del_comedor():
    provincia, comedor = _comedor("dom_ficha_3052")
    _, client = _territorial("dom_ficha_3052", provincia)

    response = client.patch(
        f"/api/territorial/comedores/{comedor.id}/",
        {"nombre": "Nombre editado", "calle": "Pisada", "barrio": "Centro"},
        format="json",
    )

    assert response.status_code == 400
    assert "domicilio" in str(response.data).lower()
    comedor.refresh_from_db()
    assert comedor.nombre == "Comedor dom_ficha_3052"
    assert _domicilio(comedor) == DOMICILIO_ORIGINAL


def test_el_territorial_sigue_editando_la_ficha_sin_tocar_el_domicilio():
    provincia, comedor = _comedor("dom_nombre_3052")
    _, client = _territorial("dom_nombre_3052", provincia)

    response = client.patch(
        f"/api/territorial/comedores/{comedor.id}/",
        {"nombre": "Nombre editado"},
        format="json",
    )

    assert response.status_code == 200, response.data
    comedor.refresh_from_db()
    assert comedor.nombre == "Nombre editado"
    assert _domicilio(comedor) == DOMICILIO_ORIGINAL
