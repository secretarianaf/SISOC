"""Payload additions of the DataCalle web API for the Relevamientos redesign.

Same endpoints as ``test_web_datacalle_relevamientos.py`` and
``test_web_datacalle_casos.py``: the list flag and rows, the detail summary,
the close origin, the case sections and the RN-15 privacy rule.
"""

import datetime
import json

import pytest
from django.contrib.auth.models import Permission, User
from django.test import Client
from django.utils import timezone

from core.models import Localidad, Municipio, Provincia
from datacalle.models import Encuesta, Relevamiento
from datacalle.services import es_clave_privada_rn15, persona_entrevistada_texto
from dispositivos.models import Dispositivo
from users.models import ProfileTerritorialScope, RelevadorCalleProvincia

ROOT = "/api/web/dispositivos/datacalle/"
LIST = ROOT + "relevamientos/"
CASOS = ROOT + "casos/"
PERMISOS = (
    "view_relevamiento",
    "add_relevamiento",
    "change_relevamiento",
    "delete_relevamiento",
    "view_encuesta",
)

pytestmark = pytest.mark.django_db


def _user(username, provincia=None, **names):
    user = User.objects.create_user(username, **names)
    profile = user.profile
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.es_usuario_provincial = provincia is not False and provincia is not None
    profile.save()
    if provincia:
        ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    user.user_permissions.add(
        *Permission.objects.filter(
            content_type__app_label="datacalle", codename__in=PERMISOS
        )
    )
    return User.objects.get(pk=user.pk)


def _login(user):
    client = Client()
    client.force_login(user)
    return client


@pytest.fixture(name="cba")
def cba_fixture():
    return Provincia.objects.create(nombre="Córdoba")


@pytest.fixture(name="web")
def web_fixture():
    return _login(_user("gestion", first_name="Gestora", last_name="Prueba"))


def _relevamiento(provincia, **extra):
    datos = {
        "denominacion": "Operativo invierno",
        "provincia": provincia,
        "fase": Relevamiento.Fase.ESPACIO_PUBLICO,
        "area_operativa": "Plaza",
        "fecha_inicio": datetime.date(2026, 9, 15),
        "fecha_fin": datetime.date(2026, 9, 17),
    }
    datos.update(extra)
    return Relevamiento.objects.create(**datos)


def _caso(relevamiento, **extra):
    datos = {"relevamiento": relevamiento, "estado": "completa"}
    datos.update(extra)
    return Encuesta.objects.create(**datos)


def _dispositivo(provincia, **extra):
    datos = {
        "nombre_institucion": "Hogar Norte",
        "tipo_gestion": "estatal",
        "cuit_institucion": "20123456789",
        "provincia": provincia,
        "municipio": Municipio.objects.create(nombre="Capital", provincia=provincia),
        "calle": "Calle",
        "altura": "1",
        "telefono_prefijo": "221",
        "telefono_numero": "1",
        "responsable_nombre_completo": "Ana",
        "responsable_dni": "12345678",
        "tipo_dispositivo": "refugio",
        "modalidad_funcionamiento": "permanente",
        "capacidad_total_plazas": "0_15",
    }
    datos.update(extra)
    return Dispositivo.objects.create(**datos)


def test_list_flags_a_provincial_user_without_province(cba):
    _relevamiento(cba)
    provincial = _user("sin_provincia")
    provincial.profile.es_usuario_provincial = True
    provincial.profile.save()
    body = _login(User.objects.get(pk=provincial.pk)).get(LIST).json()

    assert body["sin_provincia"] is True
    assert body["count"] == 0


def test_list_does_not_flag_national_or_scoped_users(cba, web):
    _relevamiento(cba)
    con_provincia = _login(_user("cordobes", provincia=cba))

    assert web.get(LIST).json()["sin_provincia"] is False
    assert con_provincia.get(LIST).json()["sin_provincia"] is False


def test_list_rows_carry_place_area_and_period(cba, web):
    capital = Municipio.objects.create(nombre="Capital", provincia=cba)
    centro = Localidad.objects.create(nombre="Centro", municipio=capital)
    relevamiento = _relevamiento(cba, municipio=capital)
    relevamiento.localidades.add(centro)
    sin_municipio = _relevamiento(cba, denominacion="Sin municipio")

    filas = {f["id"]: f for f in web.get(LIST).json()["results"]}
    fila = filas[str(relevamiento.pk)]

    assert fila["municipio"] == str(capital)
    assert fila["localidades"] == ["Centro"]
    assert fila["area_operativa"] == "Plaza"
    assert fila["periodo"] == {"inicio": "15/09/2026", "fin": "17/09/2026"}
    assert filas[str(sin_municipio.pk)]["municipio"] is None
    assert filas[str(sin_municipio.pk)]["localidades"] == []


def test_detail_summary_counts_groups_and_last_sync(cba, web):
    dispositivo = _dispositivo(cba)
    relevamiento = _relevamiento(cba, dispositivo=dispositivo)
    _caso(relevamiento, es_cabecera_grupo=True, personas_observadas=3)
    _caso(relevamiento, es_cabecera_grupo=True, personas_observadas=2)
    ultimo = _caso(relevamiento)
    borrado = _caso(relevamiento)
    sync = timezone.make_aware(datetime.datetime(2026, 9, 16, 18, 30))
    Encuesta.objects.update(updated_at=sync - datetime.timedelta(days=1))
    Encuesta.objects.filter(pk=ultimo.pk).update(updated_at=sync)
    borrado.delete()
    Encuesta.all_objects.filter(pk=borrado.pk).update(
        updated_at=timezone.make_aware(datetime.datetime(2027, 1, 1, 9, 0))
    )

    body = web.get(f"{LIST}{relevamiento.pk}/").json()

    assert body["resumen_casos"]["grupos"] == 2
    assert body["resumen_casos"]["casos"] == 3
    assert body["sincronizado"] == "16/09/2026 18:30"
    assert body["area_operativa"] == "Plaza"
    assert body["dispositivo"] == "Hogar Norte"


def test_detail_without_cases_or_device_has_null_sync_and_device(cba, web):
    body = web.get(f"{LIST}{_relevamiento(cba).pk}/").json()

    assert body["sincronizado"] is None
    assert body["dispositivo"] is None
    assert body["resumen_casos"]["grupos"] == 0


def test_detail_cases_carry_relevador_load_date_and_person_text(cba, web):
    relevador = _user("rel", first_name="Ana", last_name="Campo")
    relevamiento = _relevamiento(cba)
    _caso(
        relevamiento,
        relevador=relevador,
        fecha_inicio=timezone.make_aware(datetime.datetime(2026, 9, 16, 10, 5)),
        persona_entrevistada="r14a17_varon#1",
    )
    _caso(relevamiento, fecha_inicio=None, persona_entrevistada="")

    casos = web.get(f"{LIST}{relevamiento.pk}/").json()["casos"]
    con, sin = casos[0], casos[1]

    assert con["relevador"] == "Ana Campo"
    assert con["cargado_completo"] == "16/09/2026 10:05"
    assert con["persona_texto"] == "Varón de 14 a 17 años"
    assert sin["relevador"] is None
    assert sin["persona_texto"] == ""


@pytest.mark.parametrize(
    ("valor", "texto"),
    [
        ("r18a29_mujer#2", "Mujer de 18 a 29 años"),
        ("r60mas_varon#1", "Varón de 60 años o más"),
        ("", ""),
    ],
)
def test_person_text_in_plain_language(valor, texto):
    assert persona_entrevistada_texto(valor) == texto


def test_close_origin_is_web_without_field_data_and_app_with_it(cba, web):
    por_web = _relevamiento(cba, denominacion="Cerrado en la web")
    assert web.post(f"{LIST}{por_web.pk}/cerrar/").status_code == 200
    por_app = _relevamiento(cba, denominacion="Cerrado en la app")
    por_app.estado = Relevamiento.Estado.FINALIZADO
    por_app.fecha_cierre = timezone.make_aware(datetime.datetime(2026, 9, 17, 23, 50))
    por_app.lat, por_app.lon = -31.4, -64.2
    por_app.observacion_asentamiento = ["muebles"]
    por_app.save()

    web_cierre = web.get(f"{LIST}{por_web.pk}/").json()["cierre"]
    app_cierre = web.get(f"{LIST}{por_app.pk}/").json()["cierre"]

    assert web_cierre["origen"] == "web"
    assert web_cierre["fecha_dia"] == timezone.localdate().strftime("%d/%m/%Y")
    assert app_cierre["origen"] == "app"
    assert app_cierre["fecha_dia"] == "17/09/2026"
    assert web.get(f"{LIST}{_relevamiento(cba).pk}/").json()["cierre"] is None


def test_case_links_its_operativo_and_groups_answers_in_three_sections(cba, web):
    relevamiento = _relevamiento(cba)
    caso = _caso(
        relevamiento,
        respuestas={
            "lugarHallazgo": "plaza",
            "tieneDocumento": "si",
            "dondeDuermeEstaNoche": "calle",
            "claveDesconocida": "valor crudo",
        },
    )

    body = web.get(f"{CASOS}{caso.pk}/").json()

    assert body["relevamiento"] == {
        "id": str(relevamiento.pk),
        "denominacion": "Operativo invierno",
        "url": f"/datacalle/relevamientos/{relevamiento.pk}/",
    }
    assert [s["id"] for s in body["secciones"]] == ["inicio", "persona", "trayectoria"]
    assert [s["titulo"] for s in body["secciones"]] == [
        "Inicio de la encuesta",
        "La persona",
        "Trayectoria, ingresos y cierre",
    ]
    etiquetas = {
        s["id"]: [i["etiqueta"] for i in s["items"]] for s in body["secciones"]
    }
    assert len(etiquetas["inicio"]) == 1
    assert len(etiquetas["persona"]) == 1
    # Trayectoria + the key the instrument does not know ("Otros datos").
    assert len(etiquetas["trayectoria"]) == 2
    assert "claveDesconocida" in etiquetas["trayectoria"]
    assert body["es_version_anterior"] is False


def test_case_with_a_retired_question_is_an_older_version(cba, web):
    caso = _caso(
        _relevamiento(cba), respuestas={"yaEntrevistadaDatos": "datos de otra vez"}
    )
    body = web.get(f"{CASOS}{caso.pk}/").json()

    assert body["es_version_anterior"] is True
    assert [s["id"] for s in body["secciones"]] == ["inicio", "persona", "trayectoria"]


def test_case_without_answers_still_lists_the_three_sections(cba, web):
    body = web.get(f"{CASOS}{_caso(_relevamiento(cba)).pk}/").json()

    assert [s["items"] for s in body["secciones"]] == [[], [], []]


def test_case_hides_location_group_and_consent_target_rn15(cba, web):
    caso = _caso(
        _relevamiento(cba),
        respuestas={
            "ubicacionGrupo": {"lat": -31.4123, "lon": -64.1999},
            "grupoObservado": {"r18a29_varon": 7},
            "grupoFamiliar": [{"vinculo": "hermano-secreto"}],
            "personaEntrevistada": "r18a29_mujer#2",
            "grupoId": "grupo-secreto",
            "esCabeceraGrupo": True,
            "tieneDocumento": "si",
        },
        lat=-31.4123,
        lon=-64.1999,
        grupo_id="grupo-secreto",
        es_cabecera_grupo=True,
        persona_entrevistada="r18a29_mujer#2",
    )

    respuesta = web.get(f"{CASOS}{caso.pk}/")
    cuerpo = respuesta.json()
    # The whole body is scanned: the consent target can leak through any key.
    texto = json.dumps(cuerpo, ensure_ascii=False)

    assert respuesta.status_code == 200
    for prohibido in (
        "ubicacionGrupo",
        "grupoObservado",
        "grupoFamiliar",
        "personaEntrevistada",
        "grupoId",
        "esCabeceraGrupo",
        "grupo-secreto",
        "hermano-secreto",
        "-31.4123",
        "-64.1999",
        "r18a29",
        "Ubicación",
        "Grupo observado",
        "vínculos",
        "persona_entrevistada_etiqueta",
        "(persona",
        caso.persona_entrevistada_etiqueta,
        persona_entrevistada_texto(caso.persona_entrevistada),
    ):
        assert prohibido not in texto, prohibido
    todas = [i for s in cuerpo["secciones"] for i in s["items"]]
    assert len(todas) == 1
    assert [i["valor"] for i in todas] == ["Sí"]


def test_detail_cases_hide_group_label_and_place_rn15(cba, web):
    relevamiento = _relevamiento(cba)
    _caso(
        relevamiento,
        persona_entrevistada="r18a29_mujer#2",
        lugar_hallazgo="espacio_publico",
    )

    casos = web.get(f"{LIST}{relevamiento.pk}/").json()["casos"]

    assert len(casos) == 1
    assert "persona" not in casos[0]
    assert "lugar" not in casos[0]
    assert "(persona" not in json.dumps(casos, ensure_ascii=False)
    assert casos[0]["persona_texto"] == "Mujer de 18 a 29 años"


def test_create_rejects_a_device_in_baja_rn18(cba, web):
    entrevistador = _user("entrevistadora", first_name="Ana", last_name="Campo")
    entrevistador.profile.es_relevador_calle = True
    entrevistador.profile.datacalle_rol = "entrevistador"
    entrevistador.profile.save()
    RelevadorCalleProvincia.objects.create(profile=entrevistador.profile, provincia=cba)
    baja = _dispositivo(cba, estado=Dispositivo.Estado.BAJA)

    respuesta = web.post(
        f"{LIST}crear/",
        {
            "denominacion": "Operativo en refugio",
            "provincia": cba.id,
            "fase": Relevamiento.Fase.DISPOSITIVO_ALOJAMIENTO,
            "dispositivo": baja.id,
            "fecha_inicio": "2026-09-15",
            "fecha_fin": "2026-09-17",
            "equipo": [entrevistador.id],
        },
    )

    assert respuesta.status_code == 400
    assert "dispositivo" in respuesta.json()["errors"]
    assert not Relevamiento.objects.exists()


def test_rn15_private_keys_by_name_type_and_coordinate_id():
    for clave in ("ubicacionGrupo", "grupoFamiliar", "personaEntrevistada", "lat"):
        assert es_clave_privada_rn15(clave) is True
    assert es_clave_privada_rn15("tieneDocumento") is False
