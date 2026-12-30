"""Baja lógica de un Dispositivo (RN-18, HU-D08, RN-06; issue #3060, T3a).

"La baja es lógica: el dispositivo conserva sus datos, no se puede elegir para
operativos nuevos y se puede reactivar." Dar de baja queda bloqueado mientras
el dispositivo tenga operativos de DataCalle vigentes. Los endpoints usan la
misma regla que la eliminación (ANY ``delete_dispositivo`` y alcance
territorial). Georef nunca se consulta: los estados se leen de lo guardado.
"""

import datetime

import pytest
from django.contrib.auth.models import Permission, User
from django.core.cache import cache
from django.test import Client
from django.urls import reverse

from core.models import Municipio, Provincia
from datacalle.models import Relevamiento
from dispositivos.models import Dispositivo
from dispositivos.services import _location_signature
from users.models import ProfileTerritorialScope

ROOT = "/api/web/dispositivos/"
LIST = ROOT + "listado/"
BAJA = ROOT + "{}/dar-de-baja/"
REACTIVAR = ROOT + "{}/reactivar/"
ALL_PERMS = (
    "view_dispositivo",
    "ver_mapa_dispositivo",
    "add_dispositivo",
    "change_dispositivo",
    "delete_dispositivo",
)

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _clean_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def _no_georef(monkeypatch):
    def _forbidden(**kwargs):
        raise AssertionError(f"unexpected Georef call {kwargs}")

    monkeypatch.setattr("dispositivos.services.locate_address", _forbidden)


def _user(username, *perms, provincia=None):
    user = User.objects.create_user(username)
    profile = user.profile
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.es_usuario_provincial = provincia is not None
    profile.save()
    if provincia is not None:
        ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    user.user_permissions.add(
        *Permission.objects.filter(
            content_type__app_label="dispositivos", codename__in=perms
        )
    )
    return User.objects.get(pk=user.pk)


def _login(user):
    client = Client()
    client.force_login(user)
    return client


@pytest.fixture(name="geo")
def geo_fixture():
    pa = Provincia.objects.create(nombre="Buenos Aires")
    pb = Provincia.objects.create(nombre="Cordoba")
    return {
        "pa": pa,
        "pb": pb,
        "ma": Municipio.objects.create(nombre="Azul", provincia=pa),
        "mb": Municipio.objects.create(nombre="Capital", provincia=pb),
    }


def _dispositivo(geo, nombre, provincia="pa", **extra):
    datos = {
        "nombre_institucion": nombre,
        "tipo_gestion": "estatal",
        "cuit_institucion": "20123456789",
        "provincia": geo[provincia],
        "municipio": geo["ma" if provincia == "pa" else "mb"],
        "calle": "Calle",
        "altura": "100",
        "telefono_prefijo": "221",
        "telefono_numero": "1",
        "responsable_nombre_completo": "Ana",
        "responsable_dni": "12345678",
        "tipo_dispositivo": "hogar_transito",
        "modalidad_funcionamiento": "permanente",
        "capacidad_total_plazas": "16_30",
    }
    datos.update(extra)
    return Dispositivo.objects.create(**datos)


def _operativo(dispositivo, denominacion="Operativo"):
    return Relevamiento.objects.create(
        denominacion=denominacion,
        provincia=dispositivo.provincia,
        fase=Relevamiento.Fase.DISPOSITIVO_ALOJAMIENTO,
        dispositivo=dispositivo,
        fecha_inicio=datetime.date(2026, 9, 1),
        fecha_fin=datetime.date(2026, 9, 3),
    )


def _guardar_georef(dispositivo, status):
    Dispositivo.objects.filter(pk=dispositivo.pk).update(
        ubicacion_georef={
            "signature": _location_signature(dispositivo),
            "result": {"status": status},
        }
    )


@pytest.fixture(name="web")
def web_fixture():
    return _login(_user("disp_admin", *ALL_PERMS))


# --- Modelo -------------------------------------------------------------------


def test_un_dispositivo_nuevo_nace_activo(geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    dispositivo.refresh_from_db()
    assert (dispositivo.estado, dispositivo.fecha_baja) == ("activo", None)


# --- Dar de baja --------------------------------------------------------------


def test_dar_de_baja_conserva_los_datos_y_avisa(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")

    respuesta = web.post(BAJA.format(dispositivo.pk))

    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "id": dispositivo.pk,
        "estado": "baja",
        "estado_display": "Baja",
        "cambiado": True,
        "message": (
            "Hogar San José dado de baja. Lo podés reactivar desde el listado "
            "o desde su legajo"
        ),
        "level": "success",
    }
    dispositivo.refresh_from_db()
    assert dispositivo.estado == "baja"
    assert dispositivo.fecha_baja is not None
    assert dispositivo.nombre_institucion == "Hogar San José"
    assert Dispositivo.objects.filter(pk=dispositivo.pk).exists()


def test_dar_de_baja_dos_veces_no_cambia_la_fecha(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    web.post(BAJA.format(dispositivo.pk))
    dispositivo.refresh_from_db()
    primera = dispositivo.fecha_baja

    respuesta = web.post(BAJA.format(dispositivo.pk))

    assert respuesta.status_code == 200
    assert respuesta.json()["cambiado"] is False
    assert respuesta.json()["level"] == "info"
    dispositivo.refresh_from_db()
    assert (dispositivo.estado, dispositivo.fecha_baja) == ("baja", primera)


def test_dar_de_baja_queda_bloqueado_con_operativos_de_datacalle(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    _operativo(dispositivo, "Uno")
    _operativo(dispositivo, "Dos")

    respuesta = web.post(BAJA.format(dispositivo.pk))

    motivo = (
        "No se puede dar de baja porque tiene 2 operativos de DataCalle. "
        "Se conserva activo para no perder la trazabilidad de esos relevamientos."
    )
    assert respuesta.status_code == 409
    assert respuesta.json() == {"detail": motivo, "motivo_baja_bloqueada": motivo}
    dispositivo.refresh_from_db()
    assert (dispositivo.estado, dispositivo.fecha_baja) == ("activo", None)


def test_un_operativo_en_la_papelera_no_bloquea_la_baja(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    _operativo(dispositivo).delete()

    respuesta = web.post(BAJA.format(dispositivo.pk))

    assert respuesta.status_code == 200
    dispositivo.refresh_from_db()
    assert dispositivo.estado == "baja"


# --- Reactivar ----------------------------------------------------------------


def test_reactivar_vuelve_a_activo_sin_confirmacion(web, geo):
    dispositivo = _dispositivo(geo, "Refugio Municipal Norte")
    web.post(BAJA.format(dispositivo.pk))

    respuesta = web.post(REACTIVAR.format(dispositivo.pk))

    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "id": dispositivo.pk,
        "estado": "activo",
        "estado_display": "Activo",
        "cambiado": True,
        "message": (
            "Refugio Municipal Norte reactivado: ya se puede elegir para "
            "operativos nuevos"
        ),
        "level": "success",
    }
    dispositivo.refresh_from_db()
    assert (dispositivo.estado, dispositivo.fecha_baja) == ("activo", None)


def test_reactivar_un_activo_no_cambia_nada(web, geo):
    dispositivo = _dispositivo(geo, "Refugio Municipal Norte")

    respuesta = web.post(REACTIVAR.format(dispositivo.pk))

    assert respuesta.status_code == 200
    assert respuesta.json()["cambiado"] is False
    dispositivo.refresh_from_db()
    assert dispositivo.estado == "activo"


# --- Permisos y alcance -------------------------------------------------------


@pytest.mark.parametrize("url", [BAJA, REACTIVAR])
def test_sin_permiso_de_eliminar_o_fuera_de_alcance_no_cambia(geo, url):
    dispositivo = _dispositivo(geo, "Hogar San José")
    casos = [
        (Client(), (401, 403)),
        (_login(_user("solo_ver", "view_dispositivo", "change_dispositivo")), (403,)),
        (_login(_user("otra_prov", "delete_dispositivo", provincia=geo["pb"])), (404,)),
    ]
    for client, esperados in casos:
        respuesta = client.post(url.format(dispositivo.pk))
        assert respuesta.status_code in esperados
    dispositivo.refresh_from_db()
    assert dispositivo.estado == "activo"


@pytest.mark.parametrize("url", [BAJA, REACTIVAR])
def test_solo_acepta_post(web, geo, url):
    dispositivo = _dispositivo(geo, "Hogar San José")
    assert web.get(url.format(dispositivo.pk)).status_code == 405


def test_baja_y_reactivar_nativos_redirigen_al_legajo_con_mensaje(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    legajo = reverse("dispositivos_detalle", args=[dispositivo.pk])

    baja = web.post(reverse("dispositivos_dar_de_baja", args=[dispositivo.pk]))
    assert (baja.status_code, baja["Location"]) == (302, legajo)
    dispositivo.refresh_from_db()
    assert dispositivo.estado == "baja"

    reactivar = web.post(reverse("dispositivos_reactivar", args=[dispositivo.pk]))
    assert (reactivar.status_code, reactivar["Location"]) == (302, legajo)
    dispositivo.refresh_from_db()
    assert dispositivo.estado == "activo"
    assert [
        m["message"] for m in web.get(f"{ROOT}{dispositivo.pk}/").json()["messages"]
    ] == [
        "Hogar San José dado de baja. Lo podés reactivar desde el listado o "
        "desde su legajo",
        "Hogar San José reactivado: ya se puede elegir para operativos nuevos",
    ]


def test_baja_nativa_bloqueada_avisa_y_no_cambia(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    _operativo(dispositivo)

    respuesta = web.post(reverse("dispositivos_dar_de_baja", args=[dispositivo.pk]))

    assert respuesta.status_code == 302
    dispositivo.refresh_from_db()
    assert dispositivo.estado == "activo"
    mensajes = web.get(f"{ROOT}{dispositivo.pk}/").json()["messages"]
    assert mensajes == [
        {
            "message": (
                "No se puede dar de baja porque tiene 1 operativo de DataCalle. "
                "Se conserva activo para no perder la trazabilidad de ese "
                "relevamiento."
            ),
            "level": "error",
        }
    ]


def test_la_eliminacion_existente_sigue_igual(web, geo):
    libre = _dispositivo(geo, "Libre")
    usado = _dispositivo(geo, "Usado")
    _operativo(usado)

    web.post(reverse("dispositivos_eliminar", args=[libre.pk]))
    bloqueado = web.post(reverse("dispositivos_eliminar", args=[usado.pk]))

    assert not Dispositivo.objects.filter(pk=libre.pk).exists()
    assert bloqueado["Location"] == reverse("dispositivos_detalle", args=[usado.pk])
    assert Dispositivo.objects.filter(pk=usado.pk).exists()


# --- Listado: estado, filtro y conteos ----------------------------------------


def test_listado_filtra_por_estado_y_cuenta_para_los_chips(web, geo):
    activo = _dispositivo(geo, "Activo")
    con_operativo = _dispositivo(geo, "Con operativo")
    _operativo(con_operativo)
    baja = _dispositivo(geo, "En baja")
    web.post(BAJA.format(baja.pk))
    _dispositivo(geo, "De otra provincia", provincia="pb")

    todos = web.get(LIST).json()
    activos = web.get(LIST, {"estado": "activo"}).json()
    bajas = web.get(LIST, {"estado": "baja"}).json()
    invalido = web.get(LIST, {"estado": "otro"}).json()

    assert todos["count"] == 4 and invalido["count"] == 4
    assert {f["nombre_institucion"] for f in activos["results"]} == {
        "Activo",
        "Con operativo",
        "De otra provincia",
    }
    assert [f["nombre_institucion"] for f in bajas["results"]] == ["En baja"]
    resumen = {
        "total": 4,
        "por_estado": [
            {"valor": "activo", "etiqueta": "Activo", "total": 3},
            {"valor": "baja", "etiqueta": "Baja", "total": 1},
        ],
    }
    assert todos["resumen"] == resumen and bajas["resumen"] == resumen
    assert bajas["filters"]["estado"] == "baja"
    assert todos["can_dar_de_baja"] is True

    filas = {f["nombre_institucion"]: f for f in todos["results"]}
    assert filas["Activo"]["estado"] == "activo"
    assert filas["Activo"]["estado_display"] == "Activo"
    assert filas["Activo"]["puede_dar_de_baja"] is True
    assert filas["Activo"]["motivo_baja_bloqueada"] is None
    assert filas["Activo"]["plazas"] == "16 a 30 plazas"
    assert filas["Activo"]["urls"]["dar_de_baja"] == BAJA.format(activo.pk)
    assert filas["Activo"]["urls"]["reactivar"] == REACTIVAR.format(activo.pk)
    assert filas["Con operativo"]["puede_dar_de_baja"] is False
    assert filas["Con operativo"]["motivo_baja_bloqueada"].startswith(
        "No se puede dar de baja porque tiene 1 operativo de DataCalle."
    )
    assert filas["En baja"]["estado"] == "baja"
    assert filas["En baja"]["estado_display"] == "Baja"
    assert filas["En baja"]["puede_dar_de_baja"] is False
    assert filas["En baja"]["motivo_baja_bloqueada"] is None


def test_conteos_respetan_el_alcance_territorial(geo):
    _dispositivo(geo, "Propio")
    _dispositivo(geo, "Ajeno", provincia="pb")
    client = _login(_user("prov", "view_dispositivo", provincia=geo["pa"]))

    data = client.get(LIST).json()

    assert data["resumen"]["total"] == 1
    assert data["can_dar_de_baja"] is False


def test_listado_expone_el_estado_de_ubicacion_guardado(web, geo):
    ubicado = _dispositivo(geo, "Ubicado", latitud="-36.7", longitud="-59.8")
    ambiguo = _dispositivo(geo, "Ambiguo")
    _guardar_georef(ambiguo, "ambiguous")
    sin = _dispositivo(geo, "Sin coincidencia")
    _guardar_georef(sin, "not_found")
    _dispositivo(geo, "Pendiente")

    filas = {f["nombre_institucion"]: f for f in web.get(LIST).json()["results"]}

    assert filas[ubicado.nombre_institucion]["ubicacion"] == {
        "status": "located",
        "label": "Ubicado",
    }
    assert filas["Ambiguo"]["ubicacion"] == {
        "status": "ambiguous",
        "label": "Dirección ambigua",
    }
    assert filas["Sin coincidencia"]["ubicacion"] == {
        "status": "not_found",
        "label": "Sin coincidencia",
    }
    assert filas["Pendiente"]["ubicacion"] == {"status": "pending", "label": None}


# --- Legajo -------------------------------------------------------------------


def test_legajo_expone_estado_baja_bloqueada_y_ubicacion(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    _operativo(dispositivo)

    data = web.get(f"{ROOT}{dispositivo.pk}/").json()

    assert data["estado"] == "activo"
    assert data["estado_display"] == "Activo"
    assert data["fecha_baja"] is None
    assert data["puede_dar_de_baja"] is False
    assert data["motivo_baja_bloqueada"].startswith(
        "No se puede dar de baja porque tiene 1 operativo de DataCalle."
    )
    assert data["can_dar_de_baja"] is True
    assert data["ubicacion"] == {"status": "pending", "label": None}
    assert data["meta"]["plazas"] == "16 a 30 plazas"
    assert data["urls"] == {
        "dar_de_baja": BAJA.format(dispositivo.pk),
        "reactivar": REACTIVAR.format(dispositivo.pk),
        "ubicacion": f"{ROOT}{dispositivo.pk}/ubicacion/",
    }


def test_legajo_en_baja_muestra_la_fecha(web, geo):
    dispositivo = _dispositivo(geo, "Hogar San José")
    web.post(BAJA.format(dispositivo.pk))

    data = web.get(f"{ROOT}{dispositivo.pk}/").json()

    assert data["estado"] == "baja"
    assert data["fecha_baja"] == datetime.date.today().strftime("%d/%m/%Y")
    assert data["puede_dar_de_baja"] is False


def test_el_servicio_no_disponible_es_un_estado_representable(web, geo, monkeypatch):
    dispositivo = _dispositivo(geo, "Hogar San José")
    monkeypatch.setattr(
        "dispositivos.services.locate_address", lambda **_: {"status": "unavailable"}
    )

    respuesta = web.get(f"{ROOT}{dispositivo.pk}/ubicacion/")
    etiquetas = web.get(f"{ROOT}{dispositivo.pk}/").json()["ubicacion_etiquetas"]

    assert respuesta.status_code == 503
    assert respuesta.json() == {"status": "unavailable"}
    assert etiquetas == {
        "located": "Ubicado",
        "ambiguous": "Dirección ambigua",
        "not_found": "Sin coincidencia",
        "unavailable": "Servicio no disponible",
    }


# --- Mapa ---------------------------------------------------------------------


def test_mapa_no_incluye_los_no_ubicados_y_lleva_las_plazas(web, geo):
    _dispositivo(geo, "Ubicado", latitud="-36.7", longitud="-59.8")
    ambiguo = _dispositivo(geo, "Ambiguo")
    _guardar_georef(ambiguo, "ambiguous")
    sin = _dispositivo(geo, "Sin coincidencia")
    _guardar_georef(sin, "not_found")
    _dispositivo(geo, "Pendiente")

    devices = web.get(ROOT + "mapa/").json()["devices"]

    assert {d["name"] for d in devices} == {"Ubicado", "Pendiente"}
    ubicado = next(d for d in devices if d["name"] == "Ubicado")
    assert ubicado["plazas"] == "16 a 30 plazas"
    assert ubicado["estado"] == "activo"
    assert ubicado["estado_display"] == "Activo"
