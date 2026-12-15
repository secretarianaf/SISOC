"""Descarga de la Encuesta de satisfacción de CDI desde Reportes (sección 10).

Perfiles con permiso (SIMEPI, con alcance nacional o provincial), perfiles sin
permiso (403, RF-22), filtros, formatos XLSX y CSV y el registro de cada
descarga (RF-23, CP-18).
"""

import re
from datetime import timedelta
from io import BytesIO
from uuid import uuid4

import openpyxl
import pytest
from django.contrib.auth.models import Group, Permission, User
from django.contrib.contenttypes.models import ContentType
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from centrodeinfancia.encuesta_satisfaccion_schema import (
    CAMPOS_PREGUNTAS,
    Escala,
    Sala,
    SalaOrigen,
)
from centrodeinfancia.models import (
    CentroDeInfancia,
    DepartamentoIpi,
    EncuestaSatisfaccionDescarga,
    EncuestaSatisfaccionRespuesta,
    EncuestaSatisfaccionToken,
)
from centrodeinfancia.services_encuesta_satisfaccion_descarga import COLUMNAS
from core.constants import UserGroups
from core.models import Provincia
from users.bootstrap.groups_seed import permission_codes_for_bootstrap_group
from users.models import Profile, ProfileTerritorialScope

pytestmark = pytest.mark.django_db

URL = "centrodeinfancia_reportes_encuesta_descargar"


def _grupo_sembrado(nombre):
    """El grupo con los permisos de users/bootstrap/groups_seed.py."""
    Permission.objects.get_or_create(
        content_type=ContentType.objects.get_for_model(Group),
        codename="role_reportes_cdi",
        defaults={"name": "Reportes CDI"},
    )
    grupo, _ = Group.objects.get_or_create(name=nombre)
    for code in permission_codes_for_bootstrap_group(nombre):
        app, codename = code.split(".", 1)
        permiso = Permission.objects.filter(
            content_type__app_label=app, codename=codename
        ).first()
        if permiso:
            grupo.permissions.add(permiso)
    return grupo


def _usuario(username, grupo, provincia=None):
    user = User.objects.create_user(username=username)
    user.groups.add(_grupo_sembrado(grupo))
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    if provincia is not None:
        profile.es_usuario_provincial = True
        profile.provincia = provincia
        ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    profile.save()
    return User.objects.get(pk=user.pk)


def _cliente(user):
    client = Client()
    client.force_login(user)
    return client


@pytest.fixture
def mapa():
    salta = Provincia.objects.create(nombre="Salta")
    jujuy = Provincia.objects.create(nombre="Jujuy")
    capital = DepartamentoIpi.objects.create(
        codigo_departamento="66028", provincia=salta, nombre="Capital"
    )
    oran = DepartamentoIpi.objects.create(
        codigo_departamento="66126", provincia=salta, nombre="Orán"
    )
    palpala = DepartamentoIpi.objects.create(
        codigo_departamento="38042", provincia=jujuy, nombre="Palpalá"
    )

    def centro(nombre, provincia, departamento):
        return CentroDeInfancia.objects.create(
            nombre=nombre, provincia=provincia, departamento=departamento
        )

    return {
        "salta": salta,
        "jujuy": jujuy,
        "horneritos": centro("CDI Los Horneritos", salta, capital),
        "pasitos": centro("CDI Pasitos", salta, oran),
        "jujeno": centro("CDI Nuevo Amanecer", jujuy, palpala),
    }


def _respuesta(centro, *, dias=0, sala=Sala.DOS_ANOS, canal=1, **cambios):
    ahora = timezone.now() - timedelta(days=dias)
    token = EncuestaSatisfaccionToken.objects.create(
        token_hash=uuid4().hex * 2,
        emitido_en=ahora - timedelta(minutes=5),
        expira_en=ahora + timedelta(minutes=55),
        usado_en=ahora,
        canal_ingreso=canal,
    )
    return EncuestaSatisfaccionRespuesta.objects.create(
        version_instrumento="1.0",
        canal_ingreso=canal,
        centro=centro,
        jurisdiccion=centro.provincia.nombre,
        departamento=centro.departamento.nombre,
        institucion=centro.nombre,
        codigo_institucion=centro.codigo_cdi,
        sala=sala,
        sala_origen=SalaOrigen.NOMINA,
        fecha_carga=ahora,
        ts_inicio=ahora - timedelta(minutes=5),
        ts_envio=ahora,
        duracion_seg=300,
        token=token,
        ip_hash="f" * 64,
        captcha_proveedor="turnstile",
        dispositivo_tipo=1,
        app_version="1.0.0",
        hash_integridad="0" * 64,
        **{**{campo: Escala.SIEMPRE for campo in CAMPOS_PREGUNTAS}, **cambios},
    )


def _xlsx(respuesta):
    libro = openpyxl.load_workbook(BytesIO(respuesta.content))
    return {
        hoja.title: [list(fila) for fila in hoja.iter_rows(values_only=True)]
        for hoja in libro.worksheets
    }


def _csv(respuesta):
    return b"".join(respuesta.streaming_content).decode("utf-8")


def _columna(filas, nombre):
    indice = filas[0].index(nombre)
    return [fila[indice] for fila in filas[1:]]


# --------------------------------------------------------------- permisos y alcance


@pytest.mark.parametrize(
    "grupo",
    [
        UserGroups.SIMEPI_ADMINISTRADOR,
        UserGroups.SIMEPI_ANALISTA_DATOS,
        UserGroups.SIMEPI_EQUIPO_NACIONAL,
        UserGroups.SIMEPI_AUDITORIA,
    ],
)
def test_los_perfiles_nacionales_descargan_todo_el_pais(mapa, grupo):
    _respuesta(mapa["horneritos"])
    _respuesta(mapa["jujeno"])
    user = _usuario("nacional", grupo)

    respuesta = _cliente(user).get(reverse(URL))

    assert respuesta.status_code == 200
    filas = _xlsx(respuesta)["210SatisfaccionCDI"]
    assert sorted(_columna(filas, "jurisdiccion")) == ["Jujuy", "Salta"]
    assert "210SatisfaccionCDI_nacional_" in respuesta["Content-Disposition"]


def test_egp_descarga_solo_su_jurisdiccion(mapa):
    _respuesta(mapa["horneritos"])
    _respuesta(mapa["jujeno"])
    user = _usuario("egp", UserGroups.SIMEPI_EGP, provincia=mapa["salta"])

    respuesta = _cliente(user).get(reverse(URL), {"provincia": mapa["jujuy"].pk})
    sin_filtro = _cliente(user).get(reverse(URL))

    assert _xlsx(respuesta)["210SatisfaccionCDI"][1:] == []
    filas = _xlsx(sin_filtro)["210SatisfaccionCDI"]
    assert _columna(filas, "jurisdiccion") == ["Salta"]
    assert "210SatisfaccionCDI_salta_" in sin_filtro["Content-Disposition"]


@pytest.mark.parametrize(
    "grupo", [UserGroups.CDI_REFERENTE_CENTRO, UserGroups.CDI_TRABAJADOR]
)
def test_referente_y_trabajador_no_descargan(mapa, grupo):
    _respuesta(mapa["horneritos"])
    user = _usuario("local", grupo)

    respuesta = _cliente(user).get(reverse(URL))

    assert respuesta.status_code == 403
    assert not EncuestaSatisfaccionDescarga.objects.exists()


def test_sin_sesion_pide_login():
    respuesta = Client().get(reverse(URL))

    assert respuesta.status_code in (302, 403)
    assert not EncuestaSatisfaccionDescarga.objects.exists()


# --------------------------------------------------------------- filtros


def test_los_filtros_acotan_las_filas(mapa):
    _respuesta(mapa["horneritos"], sala=Sala.MULTIEDAD, canal=1)
    _respuesta(mapa["horneritos"], sala=Sala.DOS_ANOS, canal=2)
    _respuesta(mapa["pasitos"], sala=Sala.MULTIEDAD, canal=1, dias=10)
    user = _usuario("nacional", UserGroups.SIMEPI_EQUIPO_NACIONAL)
    client = _cliente(user)
    hoy = timezone.localdate()

    def contar(**parametros):
        filas = _xlsx(client.get(reverse(URL), parametros))["210SatisfaccionCDI"]
        return len(filas) - 1

    assert contar() == 3
    assert contar(departamento=mapa["horneritos"].departamento_id) == 2
    assert contar(centro=mapa["pasitos"].pk) == 1
    assert contar(sala=int(Sala.MULTIEDAD)) == 2
    assert contar(canal=2) == 1
    assert contar(desde=(hoy - timedelta(days=1)).isoformat()) == 2
    assert contar(hasta=(hoy - timedelta(days=5)).isoformat()) == 1
    assert contar(sala="99", canal="x", desde="no-es-fecha") == 3


# --------------------------------------------------------------- formatos


def test_el_xlsx_trae_datos_metadatos_y_diccionario(mapa):
    _respuesta(
        mapa["horneritos"],
        p13_alimentacion=Escala.NO_BRINDA_ALIMENTACION,
        comentarios="Muy contentos.",
    )
    user = _usuario("nacional", UserGroups.SIMEPI_EQUIPO_NACIONAL)

    respuesta = _cliente(user).get(reverse(URL), {"sala": int(Sala.DOS_ANOS)})

    hojas = _xlsx(respuesta)
    assert list(hojas) == ["210SatisfaccionCDI", "Metadatos", "Diccionario"]
    datos = hojas["210SatisfaccionCDI"]
    assert tuple(datos[0]) == COLUMNAS
    assert not {"ip_hash", "token_id", "hash_integridad", "captcha_score"} & set(
        datos[0]
    )
    assert _columna(datos, "p13_alimentacion") == [9]
    assert _columna(datos, "p13_alimentacion_etiqueta") == ["No brinda alimentación"]
    assert _columna(datos, "sala_etiqueta") == ["2 años"]
    assert _columna(datos, "comentarios") == ["Muy contentos."]
    metadatos = dict(hojas["Metadatos"])
    assert metadatos["Usuario"] == "nacional"
    assert metadatos["Alcance"] == "nacional"
    assert metadatos["Filas"] == 1
    assert metadatos["Filtros"] == "sala: 3"
    diccionario = {fila[0]: fila for fila in hojas["Diccionario"][1:]}
    assert "9 = No brinda alimentación" in diccionario["p13_alimentacion"][2]
    assert "9 =" not in diccionario["p12_limpieza_orden"][2]
    assert respuesta["Cache-Control"] == "private, no-store"


def test_el_csv_es_utf8_con_bom_y_punto_y_coma(mapa):
    _respuesta(mapa["horneritos"], comentarios="Sería bueno; abrir más temprano")
    user = _usuario("nacional", UserGroups.SIMEPI_EQUIPO_NACIONAL)

    respuesta = _cliente(user).get(reverse(URL), {"formato": "csv"})

    contenido = _csv(respuesta)
    lineas = contenido.splitlines()
    assert respuesta["Content-Type"] == "text/csv; charset=utf-8"
    assert contenido.startswith("﻿id_respuesta;comprobante;")
    assert len(lineas) == 2
    assert '"Sería bueno; abrir más temprano"' in lineas[1]
    assert ";CDI Los Horneritos;" in lineas[1]
    assert respuesta["Content-Disposition"].endswith('.csv"')


def test_cada_descarga_queda_registrada(mapa):
    _respuesta(mapa["horneritos"])
    _respuesta(mapa["pasitos"])
    user = _usuario("egp", UserGroups.SIMEPI_EGP, provincia=mapa["salta"])

    _cliente(user).get(
        reverse(URL), {"formato": "csv", "centro": mapa["pasitos"].pk, "sala": "3"}
    )

    descarga = EncuestaSatisfaccionDescarga.objects.get()
    assert descarga.usuario == user
    assert descarga.formato == "csv"
    assert descarga.filas == 1
    assert descarga.alcance == "Salta"
    assert descarga.perfil == UserGroups.SIMEPI_EGP
    assert descarga.filtros == {"centro": mapa["pasitos"].pk, "sala": 3}
    assert descarga.version_instrumento == "1.0"


# --------------------------------------------------------------- pantalla


def test_la_pantalla_ofrece_departamentos_y_centros_de_la_provincia_elegida(mapa):
    user = _usuario("nacional", UserGroups.SIMEPI_EQUIPO_NACIONAL)
    client = _cliente(user)

    sin_provincia = client.get(reverse("centrodeinfancia_reportes"))
    con_provincia = client.get(
        reverse("centrodeinfancia_reportes"), {"provincia": mapa["salta"].pk}
    )

    assert sin_provincia.context["encuesta"]["departamentos"] == []
    encuesta = con_provincia.context["encuesta"]
    assert [d["nombre"] for d in encuesta["departamentos"]] == ["Capital", "Orán"]
    assert [c["nombre"] for c in encuesta["centros"]] == [
        "CDI Los Horneritos",
        "CDI Pasitos",
    ]
    html = con_provincia.content.decode()
    assert reverse(URL) in html
    assert "Descargar encuesta (CSV)" in html
    assert re.search(r'name="formato"\s+value="csv"', html)


def test_la_api_web_de_reportes_trae_la_encuesta(mapa):
    user = _usuario("nacional", UserGroups.SIMEPI_EQUIPO_NACIONAL)

    respuesta = _cliente(user).get(
        reverse("centrodeinfancia_web_reportes"), {"provincia": mapa["salta"].pk}
    )

    datos = respuesta.json()
    assert datos["urls"]["encuesta_descarga"] == reverse(URL)
    assert [c["nombre"] for c in datos["encuesta"]["centros"]] == [
        "CDI Los Horneritos",
        "CDI Pasitos",
    ]
    assert {"id": 6, "nombre": "Multiedad"} in datos["encuesta"]["salas"]


def test_un_xlsx_demasiado_grande_pide_el_csv(mapa, settings):
    settings.ENCUESTA_CDI_XLSX_MAX_FILAS = 1
    _respuesta(mapa["horneritos"])
    _respuesta(mapa["pasitos"])
    client = _cliente(_usuario("nacional", UserGroups.SIMEPI_EQUIPO_NACIONAL))

    xlsx = client.get(reverse(URL), follow=True)
    csv = client.get(reverse(URL), {"formato": "csv"})

    assert xlsx.redirect_chain[0][0] == reverse("centrodeinfancia_reportes")
    mensajes = [str(m) for m in xlsx.context["messages"]]
    assert mensajes == [
        "La descarga tiene 2 filas y en Excel se pueden bajar hasta 1. Descargue el "
        "CSV, que no tiene límite, o acote la descarga con los filtros."
    ]
    assert len(_csv(csv).splitlines()) == 3
    assert list(
        EncuestaSatisfaccionDescarga.objects.values_list("formato", "filas")
    ) == [("csv", 2)]


def test_un_comentario_con_formula_no_se_ejecuta_al_abrir_el_archivo(mapa):
    """Los comentarios vienen de una página pública: "=..." no es una fórmula."""
    _respuesta(mapa["horneritos"], comentarios='=HYPERLINK("http://x","clic")')
    client = _cliente(_usuario("nacional", UserGroups.SIMEPI_EQUIPO_NACIONAL))

    xlsx = _xlsx(client.get(reverse(URL)))["210SatisfaccionCDI"]
    csv = _csv(client.get(reverse(URL), {"formato": "csv"}))

    assert _columna(xlsx, "comentarios") == ['\'=HYPERLINK("http://x","clic")']
    assert ";\"'=HYPERLINK(" in csv
