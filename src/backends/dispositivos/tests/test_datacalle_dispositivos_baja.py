"""DataCalle solo ofrece dispositivos activos para planificar (RN-18, #3060 T3a).

Un dispositivo dado de baja "no se puede elegir para operativos nuevos": no
aparece en las opciones (AJAX nativo y web API) ni lo acepta el formulario al
planificar. Un operativo que ya lo tenía sigue mostrándose y editándose con ese
mismo valor, sin obligar a cambiarlo.
"""

import datetime

import pytest
from django.contrib.auth.models import Permission, User
from django.test import Client

from core.models import Municipio, Provincia
from datacalle.models import Relevamiento
from users.models import RelevadorCalleProvincia
from dispositivos.models import Dispositivo
from dispositivos.services import dar_de_baja_dispositivo

ROOT = "/api/web/dispositivos/datacalle/"
LIST = ROOT + "relevamientos/"
TODOS = (
    "datacalle.view_relevamiento",
    "datacalle.add_relevamiento",
    "datacalle.change_relevamiento",
)

pytestmark = pytest.mark.django_db


def _admin():
    user = User.objects.create_user("gestion")
    profile = user.profile
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.save()
    for code in TODOS:
        app_label, codename = code.split(".")
        user.user_permissions.add(
            Permission.objects.get(content_type__app_label=app_label, codename=codename)
        )
    client = Client()
    client.force_login(user)
    return client


def _entrevistador(provincia):
    user = User.objects.create_user("ana.campo")
    user.profile.es_relevador_calle = True
    user.profile.datacalle_rol = "entrevistador"
    user.profile.save()
    RelevadorCalleProvincia.objects.create(profile=user.profile, provincia=provincia)
    return user


def _dispositivo(provincia, nombre):
    return Dispositivo.objects.create(
        nombre_institucion=nombre,
        tipo_gestion="estatal",
        cuit_institucion="20123456789",
        provincia=provincia,
        municipio=Municipio.objects.filter(provincia=provincia).first(),
        calle="Calle",
        altura="1",
        telefono_prefijo="221",
        telefono_numero="1",
        responsable_nombre_completo="Ana",
        responsable_dni="12345678",
        tipo_dispositivo="refugio",
        modalidad_funcionamiento="permanente",
        capacidad_total_plazas="0_15",
    )


@pytest.fixture(name="escenario")
def escenario_fixture():
    cba = Provincia.objects.create(nombre="Córdoba")
    Municipio.objects.create(nombre="Capital", provincia=cba)
    activo = _dispositivo(cba, "Refugio activo")
    baja = _dispositivo(cba, "Refugio en baja")
    dar_de_baja_dispositivo(baja)
    return {
        "cba": cba,
        "activo": activo,
        "baja": baja,
        "web": _admin(),
        "ana": _entrevistador(cba),
    }


def _datos(escenario, dispositivo, **extra):
    datos = {
        "denominacion": "Operativo invierno",
        "provincia": escenario["cba"].id,
        "fase": Relevamiento.Fase.DISPOSITIVO_ALOJAMIENTO,
        "dispositivo": dispositivo.id,
        "fecha_inicio": "2026-09-15",
        "fecha_fin": "2026-09-19",
        "equipo": [escenario["ana"].id],
    }
    datos.update(extra)
    return datos


def test_las_opciones_solo_ofrecen_dispositivos_activos(escenario):
    web = escenario["web"]
    params = {"provincia_id": escenario["cba"].id}

    nativo = web.get("/datacalle/ajax/dispositivos/", params).json()
    api = web.get(ROOT + "opciones/dispositivos/", params).json()

    esperado = [{"id": escenario["activo"].id, "nombre": "Refugio activo"}]
    assert nativo == esperado and api == esperado


def test_el_formulario_de_alta_no_acepta_uno_en_baja(escenario):
    web = escenario["web"]
    aceptado = web.post(
        LIST + "crear/",
        _datos(escenario, escenario["activo"], denominacion="Con activo"),
    )
    assert aceptado.status_code == 201

    respuesta = web.post(LIST + "crear/", _datos(escenario, escenario["baja"]))

    assert respuesta.status_code == 400
    assert respuesta.json()["errors"]["dispositivo"][0]["code"] == "invalid_choice"
    assert list(Relevamiento.objects.values_list("denominacion", flat=True)) == [
        "Con activo"
    ]


def test_un_operativo_con_dispositivo_en_baja_se_sigue_editando(escenario):
    web = escenario["web"]
    relevamiento = Relevamiento.objects.create(
        denominacion="Previo",
        provincia=escenario["cba"],
        fase=Relevamiento.Fase.DISPOSITIVO_ALOJAMIENTO,
        dispositivo=escenario["activo"],
        fecha_inicio=datetime.date(2026, 9, 1),
        fecha_fin=datetime.date(2026, 9, 3),
    )
    relevamiento.equipo.add(escenario["ana"])
    # Simula un operativo cargado antes de la baja (la baja con operativos
    # vigentes está bloqueada, así que se fuerza el estado directamente).
    Dispositivo.objects.filter(pk=escenario["activo"].pk).update(estado="baja")

    detalle = web.get(f"{LIST}{relevamiento.pk}/")
    formulario = web.get(f"{LIST}{relevamiento.pk}/formulario/").json()
    campos = {c["name"]: c for c in formulario["fields"]}
    editado = web.post(
        f"{LIST}{relevamiento.pk}/editar/",
        _datos(escenario, escenario["activo"], denominacion="Previo editado"),
    )

    assert detalle.status_code == 200
    assert campos["dispositivo"]["value"] == str(escenario["activo"].id)
    opciones = [c["value"] for c in campos["dispositivo"]["choices"]]
    assert str(escenario["activo"].id) in opciones
    assert str(escenario["baja"].id) not in opciones
    assert editado.status_code == 200
    relevamiento.refresh_from_db()
    assert relevamiento.denominacion == "Previo editado"
    assert relevamiento.dispositivo_id == escenario["activo"].id

    otro = web.post(
        f"{LIST}{relevamiento.pk}/editar/",
        _datos(escenario, escenario["baja"]),
    )
    assert otro.status_code == 400
    assert otro.json()["errors"]["dispositivo"][0]["code"] == "invalid_choice"
