"""Tests del Tablero de DataCalle: reglas de conteo, alcance por usuario y vista.

Los datos son inventados. El código de entrevistado de los casos se usa para
comprobar que no llega a la pantalla.
"""

import datetime
import json
import zoneinfo

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from core.models import Municipio, Provincia
from datacalle.models import Encuesta, Relevamiento
from datacalle.services import aplicar_columnas_indexadas
from datacalle.services.tablero import construir_tablero

URL = "/datacalle/tablero/"
ARGENTINA = zoneinfo.ZoneInfo("America/Argentina/Buenos_Aires")
CODIGO_PERSONA = "LURO15031980"


def _utc(*args):
    return datetime.datetime(*args, tzinfo=datetime.timezone.utc)


def _relevamiento(provincia, municipio, denominacion, **extra):
    datos = {
        "denominacion": denominacion,
        "provincia": provincia,
        "municipio": municipio,
        "fase": Relevamiento.Fase.ESPACIO_PUBLICO,
        "area_operativa": "Plaza",
        "estado": Relevamiento.Estado.EN_CURSO,
        "fecha_inicio": datetime.date(2026, 9, 15),
        "fecha_fin": datetime.date(2026, 9, 19),
    }
    datos.update(extra)
    return Relevamiento.objects.create(**datos)


def _caso(relevamiento, fecha, **respuestas):
    caso = Encuesta(
        relevamiento=relevamiento,
        estado=Encuesta.Estado.COMPLETA,
        fecha_inicio=fecha,
        respuestas={"codigoEntrevistado": CODIGO_PERSONA, **respuestas},
    )
    aplicar_columnas_indexadas(caso)
    caso.save()
    return caso


@pytest.fixture
def escenario(db):
    """Córdoba: dos grupos (uno cerca de la medianoche). Salta: un grupo."""
    cordoba = Provincia.objects.create(nombre="Córdoba")
    salta = Provincia.objects.create(nombre="Salta")
    rio_cuarto = Municipio.objects.create(nombre="Río Cuarto", provincia=cordoba)
    oran = Municipio.objects.create(nombre="Orán", provincia=salta)
    op_cba = _relevamiento(cordoba, rio_cuarto, "Operativo Córdoba")
    op_salta = _relevamiento(
        salta, oran, "Operativo Salta", estado=Relevamiento.Estado.FINALIZADO
    )

    # Grupo 1: 3 personas observadas, 2 casos cargados. La cabecera es del 15/09
    # a las 23:30 (hora argentina); el segundo caso, del 16/09 a las 00:30.
    _caso(
        op_cba,
        _utc(2026, 9, 16, 2, 30),
        grupoId="g1",
        esCabeceraGrupo="si",
        personasObservadas=3,
        realizaEntrevista="si",
        personaEntrevistada="r30a45_varon",
        grupoObservado={"r30a45_varon": 1, "r6a13_mujer": 1, "r18a29_mujer": 1},
        asentamientoMascotas="si",
        identidadGenero="varon",
        tieneDocumento="si",
        documentoTipo="dniArgentino",
        tieneHijos="si",
        cantidadHijos=2,
        cantidadHijosConviven=1,
        ingresoAdicional="si",
        tipoIngresoAdicional=["programaSocialHijos"],
        programaSocialHijosCual=["auh"],
        ubicacionGrupo={"lat": -33.1234, "lon": -64.3456},
    )
    _caso(
        op_cba,
        _utc(2026, 9, 16, 3, 30),
        grupoId="g1",
        esCabeceraGrupo="no",
        realizaEntrevista="",
        personaEntrevistada="r6a13_mujer",
    )
    # Grupo 2: una persona sola, dormida.
    _caso(
        op_cba,
        _utc(2026, 9, 17, 15, 0),
        grupoId="g2",
        esCabeceraGrupo="si",
        personasObservadas=1,
        realizaEntrevista="dormida",
    )
    # Salta: 2 personas, 1 entrevistada.
    _caso(
        op_salta,
        _utc(2026, 9, 18, 15, 0),
        grupoId="s1",
        esCabeceraGrupo="si",
        personasObservadas=2,
        realizaEntrevista="si",
        personaEntrevistada="r46a64_mujer",
        tieneDocumento="no",
        motivoNoTieneDocumento="perdidoRobado",
    )
    # Lo borrado no cuenta: un caso borrado y un operativo borrado con su caso.
    borrado = _caso(
        op_cba,
        _utc(2026, 9, 17, 16, 0),
        grupoId="g3",
        esCabeceraGrupo="si",
        personasObservadas=50,
        realizaEntrevista="si",
    )
    Encuesta.all_objects.filter(pk=borrado.pk).update(deleted_at=timezone.now())
    op_borrado = _relevamiento(cordoba, rio_cuarto, "Operativo borrado")
    _caso(
        op_borrado,
        _utc(2026, 9, 17, 16, 0),
        grupoId="b1",
        esCabeceraGrupo="si",
        personasObservadas=40,
        realizaEntrevista="si",
    )
    Relevamiento.all_objects.filter(pk=op_borrado.pk).update(deleted_at=timezone.now())
    # La migración dashboard/0011 deja la ficha de DataCalle con su política activa.
    _politica_datacalle()
    return {"cordoba": cordoba, "salta": salta, "rio_cuarto": rio_cuarto}


def _tablero(provincia_ids=None):
    with timezone.override(ARGENTINA):
        return construir_tablero(provincia_ids)


def _sumar(filas, campo):
    return sum(f[campo] for f in filas)


def _de(filas, provincia):
    return [f for f in filas if f["p"] == provincia]


def _usuario(username, **extra):
    return get_user_model().objects.create_user(
        username=username,
        email=f"{username}@example.com",
        password="Sisoc12345!",
        **extra,
    )


# ---------- Reglas de conteo ----------


def test_cuenta_observadas_entrevistadas_y_grupos(escenario):
    filas = _de(_tablero()["filas"], "Córdoba")

    assert _sumar(filas, "obs") == 4  # 3 + 1 (sin lo borrado)
    assert _sumar(filas, "ent") == 1
    assert _sumar(filas, "grupos") == 2
    assert _sumar(filas, "solas") == 1
    assert _sumar(filas, "gruposEP") == 2
    noent = {}
    for fila in filas:
        for motivo, cantidad in fila["noent"].items():
            noent[motivo] = noent.get(motivo, 0) + cantidad
    # El grupo 1 tiene 3 personas y 2 casos: una queda "sin encuesta abierta"
    assert noent["sinCaso"] == 1
    assert noent["menorEdad"] == 1
    assert noent["dormida"] == 1
    # observadas = entrevistadas + no entrevistadas
    assert _sumar(filas, "ent") + sum(noent.values()) == _sumar(filas, "obs")


def test_edad_y_sexo_observados_salen_del_grupo(escenario):
    filas = _de(_tablero()["filas"], "Córdoba")
    piramide = {}
    for fila in filas:
        for franja, sexos in fila["fr"].items():
            for sexo, cantidad in sexos.items():
                if cantidad:
                    piramide[(franja, sexo)] = (
                        piramide.get((franja, sexo), 0) + cantidad
                    )

    assert piramide == {
        ("r30a45", "varon"): 1,
        ("r6a13", "mujer"): 1,
        ("r18a29", "mujer"): 1,
    }
    assert sum(f["asent"]["mascotas"] for f in filas) == 1


def test_preguntas_condicionales_tienen_su_propia_base(escenario):
    filas = _tablero()["filas"]
    cordoba = _de(filas, "Córdoba")
    salta = _de(filas, "Salta")

    assert sum(f["cat"]["documentoTipo"].get("dniArgentino", 0) for f in cordoba) == 1
    assert sum(f["base"]["documentoTipo"] for f in cordoba) == 1
    assert sum(f["base"]["motivoNoTieneDocumento"] for f in cordoba) == 0
    assert sum(f["base"]["motivoNoTieneDocumento"] for f in salta) == 1
    # Programa social para hijos: solo a quien lo marcó en "qué ingreso"
    assert (
        sum(f["multi"]["programaSocialHijosCual"].get("auh", 0) for f in cordoba) == 1
    )
    assert sum(f["base"]["programaSocialCual"] for f in cordoba) == 0
    assert sum(f["hijos"]["total"] for f in cordoba) == 2
    assert sum(f["hijos"]["conviven"] for f in cordoba) == 1


def test_un_grupo_cerca_de_medianoche_cuenta_en_el_dia_de_su_cabecera(escenario):
    filas = _de(_tablero()["filas"], "Córdoba")
    por_dia = {f["dia"]: f for f in filas}

    # 23:30 del 15/09 en Argentina = 02:30 del 16/09 en UTC
    assert sorted(por_dia) == ["2026-09-15", "2026-09-17"]
    assert por_dia["2026-09-15"]["obs"] == 3
    assert por_dia["2026-09-15"]["noent"]["menorEdad"] == 1
    assert por_dia["2026-09-17"]["obs"] == 1


def test_una_encuesta_con_fecha_posterior_a_su_carga_cuenta_el_dia_de_carga(db):
    """Un año mal tipeado (2623) no puede estirar el avance por siglos."""
    provincia = Provincia.objects.create(nombre="Catamarca")
    municipio = Municipio.objects.create(nombre="Capital", provincia=provincia)
    operativo = _relevamiento(provincia, municipio, "Operativo")
    caso = _caso(
        operativo,
        _utc(2623, 11, 20, 15, 0),
        grupoId="c1",
        esCabeceraGrupo="si",
        personasObservadas=1,
        realizaEntrevista="si",
    )
    Encuesta.objects.filter(pk=caso.pk).update(created_at=_utc(2026, 11, 28, 15, 0))

    datos = _tablero()

    assert [f["dia"] for f in datos["filas"]] == ["2026-11-28"]
    assert datos["dias"] == ["2026-09-15", "2026-11-28"]


def test_todas_las_filas_tienen_la_misma_forma(escenario):
    filas = _tablero()["filas"]

    assert len(filas) == 3
    for fila in filas[1:]:
        assert fila["cat"].keys() == filas[0]["cat"].keys()
        for pregunta in fila["cat"]:
            assert fila["cat"][pregunta].keys() == filas[0]["cat"][pregunta].keys()
        assert fila["noent"].keys() == filas[0]["noent"].keys()
        assert fila["multi"].keys() == filas[0]["multi"].keys()


def test_operativos_fechas_y_ubicacion(escenario):
    datos = _tablero()

    assert [(o["p"], o["m"], o["estado"]) for o in datos["operativos"]] == [
        ("Córdoba", "Río Cuarto", "en_curso"),
        ("Salta", "Orán", "finalizado"),
    ]
    assert datos["dias"] == ["2026-09-15", "2026-09-19"]
    # Promedio de los GPS del municipio, redondeado: ubica el municipio, no a la persona
    assert datos["coords"] == {"Córdoba|Río Cuarto": [-33.12, -64.35]}
    assert isinstance(datos["etiquetas"], dict)


def test_sin_casos_devuelve_listas_vacias(db):
    datos = _tablero()

    assert datos["filas"] == []
    assert datos["operativos"] == []
    assert datos["dias"] == []


def test_no_viaja_ningun_dato_de_personas(escenario):
    texto = json.dumps(_tablero(), ensure_ascii=False)

    assert CODIGO_PERSONA not in texto
    assert "-33.1234" not in texto
    assert "Operativo Córdoba" not in texto  # tampoco la denominación del operativo


# ---------- Alcance ----------


def test_alcance_provincial_recorta_en_la_consulta(escenario):
    datos = _tablero([escenario["cordoba"].id])

    assert {f["p"] for f in datos["filas"]} == {"Córdoba"}
    assert {o["p"] for o in datos["operativos"]} == {"Córdoba"}
    assert _tablero([])["filas"] == []


# ---------- Acceso: asignaciones de "Administración de tableros" (#2912) ----------


def _politica_datacalle(activa=True):
    """Ficha y política de DataCalle (las crea la migración dashboard/0011)."""
    from dashboard.models import ConfiguracionTableroInterno, Tablero

    tablero, _ = Tablero.objects.update_or_create(
        slug="datacalle-2da-convocatoria",
        defaults={
            "nombre": "2da convocatoria",
            "ruta_interna": URL,
            "activo": True,
            "visible_menu": True,
        },
    )
    ConfiguracionTableroInterno.objects.update_or_create(
        codigo="datacalle", defaults={"tablero": tablero, "activa": activa}
    )
    return tablero


def _asignar(usuario, tipo="provincia", provincia=None, audiencia=None):
    from dashboard.models import ConcesionTablero

    return ConcesionTablero.objects.create(
        usuario=None if audiencia else usuario,
        audiencia=audiencia,
        tablero=_politica_datacalle(),
        tipo=tipo,
        provincia=provincia,
        cdi_id=1 if tipo == "cdi" else None,
    )


def _en_el_menu(usuario):
    from django.test import RequestFactory

    from dashboard.templatetags.dashboard_tags import tableros_para_sidebar

    request = RequestFactory().get("/")
    request.user = usuario
    return URL in [i.get("url") for i in tableros_para_sidebar({"request": request})]


def _provincias_vistas(respuesta):
    return {f["p"] for f in respuesta.context["tablero_datos"]["filas"]}


def test_anonimo_va_al_login(client, escenario):
    respuesta = client.get(URL)

    assert respuesta.status_code == 302
    assert "login" in respuesta["Location"]


def test_sin_asignacion_no_entra_ni_lo_ve_en_el_menu(client, escenario):
    usuario = _usuario("sin_acceso")
    admin = get_user_model().objects.create_superuser(
        username="admin_sin_asignacion", email="a@example.com", password="Sisoc12345!"
    )
    for quien in (usuario, admin):
        client.force_login(quien)
        assert client.get(URL).status_code == 403
        # Autoriza antes del 405: sin acceso, cualquier método da 403
        assert client.post(URL).status_code == 403
        assert not _en_el_menu(quien)


def test_asignacion_individual_ve_solo_su_provincia(client, escenario):
    usuario = _usuario("individual")
    _asignar(usuario, provincia=escenario["cordoba"])
    client.force_login(usuario)

    respuesta = client.get(URL + "?provincia=" + str(escenario["salta"].pk))

    assert respuesta.status_code == 200
    assert _provincias_vistas(respuesta) == {"Córdoba"}
    assert respuesta.context["tablero_alcance"] == {
        "nacional": False,
        "provincias": ["Córdoba"],
    }
    contenido = respuesta.content.decode()
    assert 'id="dc-tablero-datos"' in contenido
    assert "Salta" not in contenido
    assert CODIGO_PERSONA not in contenido
    assert "no-cache" in respuesta["Cache-Control"]
    assert _en_el_menu(usuario)


def test_asignacion_por_audiencia(client, escenario):
    from dashboard.models import AudienciaTableros

    usuario = _usuario("por_audiencia")
    audiencia = AudienciaTableros.objects.create(nombre="Provincias DataCalle")
    audiencia.agregar_miembro(usuario)
    _asignar(None, provincia=escenario["salta"], audiencia=audiencia)
    client.force_login(usuario)

    respuesta = client.get(URL)

    assert respuesta.status_code == 200
    assert _provincias_vistas(respuesta) == {"Salta"}


def test_asignacion_nacional_ve_todo_el_pais(client, escenario):
    usuario = _usuario("nacional")
    _asignar(usuario, tipo="nacional")
    client.force_login(usuario)

    respuesta = client.get(URL)

    assert respuesta.context["tablero_alcance"] == {"nacional": True, "provincias": []}
    assert _provincias_vistas(respuesta) == {"Córdoba", "Salta"}


def test_mas_de_una_provincia_y_revocar_hasta_la_ultima(client, escenario):
    usuario = _usuario("dos_provincias")
    a_cordoba = _asignar(usuario, provincia=escenario["cordoba"])
    a_salta = _asignar(usuario, provincia=escenario["salta"])
    client.force_login(usuario)

    respuesta = client.get(URL)
    assert _provincias_vistas(respuesta) == {"Córdoba", "Salta"}
    assert respuesta.context["tablero_alcance"]["provincias"] == ["Córdoba", "Salta"]

    a_salta.delete()
    assert _provincias_vistas(client.get(URL)) == {"Córdoba"}

    # Sin la última asignación se bloquean el enlace directo y el menú
    a_cordoba.delete()
    assert client.get(URL).status_code == 403
    assert not _en_el_menu(usuario)


def test_asignacion_de_cdi_no_da_acceso(client, escenario):
    usuario = _usuario("solo_cdi")
    _asignar(usuario, tipo="cdi")
    client.force_login(usuario)

    assert client.get(URL).status_code == 403


def test_tablero_desactivado_bloquea_el_enlace_directo(client, escenario):
    usuario = _usuario("tablero_desactivado")
    tablero = _asignar(usuario, tipo="nacional").tablero
    client.force_login(usuario)
    assert client.get(URL).status_code == 200

    tablero.activo = False
    tablero.save(update_fields=["activo"])

    assert client.get(URL).status_code == 503
    assert not _en_el_menu(usuario)


def test_ocultar_del_menu_no_revoca_el_acceso(client, escenario):
    usuario = _usuario("oculto_del_menu")
    tablero = _asignar(usuario, provincia=escenario["cordoba"]).tablero
    tablero.visible_menu = False
    tablero.save(update_fields=["visible_menu"])
    client.force_login(usuario)

    assert not _en_el_menu(usuario)
    assert client.get(URL).status_code == 200


def test_politica_apagada_no_deja_entrar_a_nadie(client, escenario):
    """No hay permisos alternativos: sin la política activa, nadie entra."""
    usuario = _usuario("politica_apagada")
    _asignar(usuario, tipo="nacional")
    _politica_datacalle(activa=False)
    admin = get_user_model().objects.create_superuser(
        username="admin_apagada", email="b@example.com", password="Sisoc12345!"
    )
    for quien in (usuario, admin):
        client.force_login(quien)
        assert client.get(URL).status_code == 403


def test_solo_acepta_get_y_head(client, escenario):
    usuario = _usuario("metodos")
    _asignar(usuario, provincia=escenario["cordoba"])
    client.force_login(usuario)

    assert client.head(URL).status_code == 200
    assert client.post(URL).status_code == 405


# ---------- Consulta al núcleo ----------


def test_core_inaccesible_falla_cerrado(client, escenario, settings):
    from unittest.mock import patch

    import requests

    settings.SISOC_CORE_ORIGIN = "http://core:8000"
    client.force_login(_usuario("sin_core"))
    with patch("requests.Session.get", side_effect=requests.ConnectionError):
        assert client.get(URL).status_code == 503
        assert client.head(URL).status_code == 503


@pytest.mark.parametrize(
    ("respuesta_nucleo", "codigo"),
    [
        ({"estado": "denegado"}, 403),
        ({"estado": "inactiva"}, 403),
        ({"estado": "provincial", "provincias": []}, 503),
        ({"estado": "provincial", "provincias": [True]}, 503),
        ({"estado": "nacional", "provincias": [1]}, 503),
        ({"estado": "otro"}, 503),
    ],
)
def test_respuesta_del_nucleo_invalida_o_sin_acceso(
    client, escenario, settings, respuesta_nucleo, codigo
):
    from unittest.mock import patch

    settings.SISOC_CORE_ORIGIN = "http://core:8000"
    client.force_login(_usuario("respuesta_nucleo"))
    with patch("requests.Session.get") as llamada:
        llamada.return_value.status_code = 200
        llamada.return_value.json.return_value = respuesta_nucleo
        assert client.get(URL).status_code == codigo


def test_consulta_remota_reenvia_solo_la_sesion(client, escenario, settings):
    from unittest.mock import patch

    settings.SISOC_CORE_ORIGIN = "http://core:8000"
    client.force_login(_usuario("remoto_provincial"))
    with patch("requests.Session.get") as llamada:
        llamada.return_value.status_code = 200
        llamada.return_value.json.return_value = {
            "estado": "provincial",
            "provincias": [escenario["cordoba"].pk],
        }
        respuesta = client.get(URL + "?provincia=999")

    assert respuesta.status_code == 200
    assert _provincias_vistas(respuesta) == {"Córdoba"}
    assert llamada.call_args.args[0] == (
        "http://core:8000/interno/tableros/datacalle/alcance/"
    )
    assert set(llamada.call_args.kwargs["cookies"]) == {"sessionid"}
    assert llamada.call_args.kwargs["allow_redirects"] is False


def test_sin_origen_y_sin_nucleo_en_el_proceso_falla_cerrado(
    client, escenario, settings
):
    settings.ROOT_URLCONF = "dispositivos_runtime.urls"
    settings.SISOC_CORE_ORIGIN = ""
    usuario = _usuario("aislado")
    _asignar(usuario, tipo="nacional")
    client.force_login(usuario)

    assert client.get(URL).status_code == 503
