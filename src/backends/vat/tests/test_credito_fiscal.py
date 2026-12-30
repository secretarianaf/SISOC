import pytest
from django.contrib.auth.models import Permission, User
from django.contrib.contenttypes.models import ContentType
from rest_framework.test import APIClient

from VAT.models import Centro, InstitucionIdentificadorHist

pytestmark = pytest.mark.django_db
URL = "/api/vat/credito-fiscal/institucion/"


@pytest.fixture
def cliente(settings):
    settings.CREDITO_FISCAL_API_KEY = "a" * 40
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION="Api-Key " + settings.CREDITO_FISCAL_API_KEY)
    return client


def test_credencial_exclusiva(cliente, api_client, settings):
    assert APIClient().post(URL, {}).status_code == 403
    assert api_client.post(URL, {}).status_code == 403
    assert cliente.post(URL, {"cue": "abc"}).status_code == 400
    settings.CREDITO_FISCAL_API_KEY = ""
    assert cliente.post(URL, {}).status_code == 403


def test_cue_exacto_y_referente(cliente):
    centro = Centro.objects.create(codigo="001234567", nombre="Centro")
    user = User.objects.create_user(username="referente")
    permiso, _ = Permission.objects.get_or_create(
        content_type=ContentType.objects.get_for_model(User),
        codename="role_referentecentrovat",
    )
    user.user_permissions.add(permiso)
    centro.referentes.add(user)
    datos = {"cue": centro.codigo}
    assert cliente.post(URL, datos).json() == {
        **datos,
        "nombre": "Centro",
        "provincia": "",
    }
    assert cliente.post(URL, {"cue": "1234567"}).status_code == 404
    datos["usuario_id"] = user.pk
    respuesta = cliente.post(URL, datos).json()
    assert respuesta["referente_vat"] is True
    assert respuesta["ofertas"] == []
    user.is_active = False
    user.save()
    assert cliente.post(URL, datos).json()["referente_vat"] is False
    centro.activo = False
    centro.save()
    assert cliente.post(URL, datos).status_code == 404


def test_cue_reemplazado_o_ambiguo(cliente):
    centro = Centro.objects.create(codigo="000000001", nombre="Centro")
    InstitucionIdentificadorHist.objects.create(
        centro=centro, tipo_identificador="cue", valor_identificador="000000002"
    )
    assert cliente.post(URL, {"cue": centro.codigo}).status_code == 404
    assert cliente.post(URL, {"cue": "000000002"}).status_code == 200
    Centro.objects.create(codigo="000000002", nombre="Otro")
    assert cliente.post(URL, {"cue": "000000002"}).status_code == 404


def test_solo_ofertas_publicadas(cliente):
    from core.models import Programa
    from VAT.models import (
        ModalidadCursada,
        OfertaInstitucional,
        PlanVersionCurricular,
        Sector,
    )

    centro = Centro.objects.create(codigo="001234567", nombre="Centro")
    usuario = User.objects.create_user(username="sin_rol")
    plan = PlanVersionCurricular.objects.create(
        nombre="Electricidad",
        sector=Sector.objects.create(nombre="Industria"),
        modalidad_cursada=ModalidadCursada.objects.create(nombre="Presencial"),
        horas_reloj=100,
    )
    programa = Programa.objects.create(nombre="Programa de prueba")
    for ciclo, estado in [
        (2025, "cerrada"),
        (2026, "publicada"),
        (2027, "planificada"),
    ]:
        OfertaInstitucional.objects.create(
            centro=centro,
            plan_curricular=plan,
            programa=programa,
            ciclo_lectivo=ciclo,
            estado=estado,
        )
    datos = cliente.post(URL, {"cue": centro.codigo, "usuario_id": usuario.pk}).json()
    assert datos["referente_vat"] is False
    assert datos["ofertas"] == [{"nombre": "Electricidad", "ciclo_lectivo": 2026}]
