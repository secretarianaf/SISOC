"""Días de apertura del CDI (#3013): corrección, Excel de reportes y filtro.

Definiciones del área: solo SIMEPI Administrador corrige un mes cargado, con
motivo; el Excel trae el mes anterior en la hoja CDI y una hoja con una fila
por CDI y mes; el listado filtra por el estado del mes anterior o del actual.
"""

import json
from datetime import date
from io import BytesIO
from urllib.parse import urlencode

import openpyxl
import pytest
from auditlog.models import LogEntry
from django.contrib.auth.models import Group, Permission, User
from django.contrib.contenttypes.models import ContentType
from django.contrib.messages import get_messages
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import Client, RequestFactory
from django.urls import reverse
from django.utils import timezone

from centrodeinfancia.models import (
    AccesoCDI,
    CentroDeInfancia,
    DiasAperturaCDI,
    Trabajador,
)
from centrodeinfancia.services_dias_apertura import (
    NOMBRES_MESES,
    corregir_dias_apertura,
    estados_del_mes,
)
from centrodeinfancia.services_reportes import (
    COLUMNAS_DIAS_APERTURA,
    generar_reporte_cdi_xlsx,
)
from centrodeinfancia.views import CentroDeInfanciaListView
from core.constants import UserGroups
from core.models import Provincia
from users.bootstrap.groups_seed import permission_codes_for_bootstrap_group
from users.models import Profile

pytestmark = pytest.mark.django_db

TODOS_LOS_MESES = [clave for clave, _ in NOMBRES_MESES]


def _mes(desplazamiento=0):
    """Primer día del mes actual corrido ``desplazamiento`` meses."""
    hoy = timezone.localdate()
    total = hoy.year * 12 + (hoy.month - 1) + desplazamiento
    return date(total // 12, total % 12 + 1, 1)


def _nombre(periodo):
    return f"{NOMBRES_MESES[periodo.month - 1][1]} {periodo.year}"


def _grupo_sembrado(nombre):
    grupo, _ = Group.objects.get_or_create(name=nombre)
    for code in permission_codes_for_bootstrap_group(nombre):
        app, codename = code.split(".", 1)
        permiso = Permission.objects.filter(
            content_type__app_label=app, codename=codename
        ).first()
        if permiso:
            grupo.permissions.add(permiso)
    return grupo


def _usuario(username, *, grupo=None, superuser=False):
    user = User.objects.create_user(username=username, is_superuser=superuser)
    if grupo:
        user.groups.add(_grupo_sembrado(grupo))
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.save()
    return User.objects.get(pk=user.pk)


def _cliente(user):
    client = Client()
    client.force_login(user)
    return client


def _cargar(centro, periodo, abrio_90, user):
    return DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=periodo,
        abrio_90=abrio_90,
        registrado_por=user,
        actualizado_por=user,
    )


def _corregir_url(centro):
    return reverse("centrodeinfancia_dias_apertura_corregir", args=[centro.pk])


def _mensajes(respuesta):
    return [str(m) for m in get_messages(respuesta.wsgi_request)]


@pytest.fixture(name="provincia")
def provincia_fixture():
    return Provincia.objects.create(nombre="Salta")


@pytest.fixture(name="centro")
def centro_fixture(provincia):
    return CentroDeInfancia.objects.create(
        nombre="CDI Corrección",
        provincia=provincia,
        meses_funcionamiento=TODOS_LOS_MESES,
    )


@pytest.fixture(name="referente")
def referente_fixture():
    return _usuario("dias-carga", superuser=True)


@pytest.fixture(name="admin")
def admin_fixture():
    return _usuario("dias-admin", grupo=UserGroups.SIMEPI_ADMINISTRADOR)


# ── Corrección ──────────────────────────────────────────────────────────────


def test_el_administrador_corrige_con_motivo_y_queda_registrado(
    centro, referente, admin
):
    registro = _cargar(centro, _mes(-3), True, referente)

    corregido = corregir_dias_apertura(
        actor=admin,
        centro=centro,
        periodo=_mes(-3),
        abrio_90="no",
        motivo="  Error de carga  ",
    )

    assert corregido.pk == registro.pk
    corregido.refresh_from_db()
    assert corregido.abrio_90 is False
    assert corregido.registrado_por == referente
    assert corregido.actualizado_por == admin
    assert corregido.motivo_correccion == "Error de carga"
    assert corregido.fecha_correccion is not None
    cambio = LogEntry.objects.get_for_object(corregido).filter(
        action=LogEntry.Action.UPDATE
    )
    assert cambio.get().changes_dict["abrio_90"] == ["True", "False"]


@pytest.mark.parametrize("motivo", ["", "   ", None])
def test_sin_motivo_no_se_corrige(centro, referente, admin, motivo):
    _cargar(centro, _mes(), True, referente)

    with pytest.raises(ValidationError, match="motivo"):
        corregir_dias_apertura(
            actor=admin, centro=centro, periodo=_mes(), abrio_90="no", motivo=motivo
        )
    assert DiasAperturaCDI.objects.get(centro=centro).abrio_90 is True


def test_un_motivo_demasiado_largo_no_se_corrige(centro, referente, admin):
    _cargar(centro, _mes(), True, referente)

    with pytest.raises(ValidationError, match="500 caracteres"):
        corregir_dias_apertura(
            actor=admin, centro=centro, periodo=_mes(), abrio_90="no", motivo="x" * 501
        )


def test_no_se_corrige_un_mes_sin_cargar(centro, admin):
    with pytest.raises(ValidationError, match="no tiene respuesta cargada"):
        corregir_dias_apertura(
            actor=admin, centro=centro, periodo=_mes(), abrio_90="si", motivo="x"
        )
    assert not DiasAperturaCDI.objects.exists()


def test_corregir_al_mismo_valor_se_rechaza(centro, referente, admin):
    _cargar(centro, _mes(), True, referente)

    with pytest.raises(ValidationError, match="ya tiene la respuesta «Sí»"):
        corregir_dias_apertura(
            actor=admin, centro=centro, periodo=_mes(), abrio_90="si", motivo="x"
        )
    assert DiasAperturaCDI.objects.get(centro=centro).fecha_correccion is None


@pytest.mark.parametrize(
    "grupo",
    [
        UserGroups.SIMEPI_EQUIPO_NACIONAL,
        UserGroups.SIMEPI_EGP,
        UserGroups.CDI_REFERENTE_CENTRO,
    ],
)
def test_solo_el_administrador_corrige(centro, referente, grupo):
    _cargar(centro, _mes(), True, referente)
    user = _usuario(f"dias-no-corrige-{grupo}", grupo=grupo)

    with pytest.raises(PermissionDenied):
        corregir_dias_apertura(
            actor=user, centro=centro, periodo=_mes(), abrio_90="no", motivo="x"
        )
    respuesta = _cliente(user).post(
        _corregir_url(centro),
        {"periodo": f"{_mes():%Y-%m}", "abrio_90": "no", "motivo": "x"},
    )
    assert respuesta.status_code == 403
    assert DiasAperturaCDI.objects.get(centro=centro).abrio_90 is True


def test_la_vista_corrige_y_vuelve_al_legajo_con_el_mensaje(centro, referente, admin):
    _cargar(centro, _mes(-1), False, referente)

    respuesta = _cliente(admin).post(
        _corregir_url(centro),
        {"periodo": f"{_mes(-1):%Y-%m}", "abrio_90": "si", "motivo": "Mal cargado"},
    )

    assert respuesta.status_code == 302
    assert respuesta["Location"] == reverse(
        "centrodeinfancia_detalle", args=[centro.pk]
    )
    assert _mensajes(respuesta) == [
        f"Días de apertura de {_nombre(_mes(-1)).lower()} corregidos a «Sí»."
    ]
    assert DiasAperturaCDI.objects.get(centro=centro).abrio_90 is True


def test_la_api_web_corrige_y_el_legajo_muestra_la_correccion(centro, referente, admin):
    _cargar(centro, _mes(-1), False, referente)
    client = _cliente(admin)

    respuesta = client.post(
        f"/api/web/cdi/centros/{centro.pk}/dias-apertura/corregir/",
        urlencode({"periodo": f"{_mes(-1):%Y-%m}", "abrio_90": "si", "motivo": "Obra"}),
        content_type="application/x-www-form-urlencoded",
    )
    data = client.get(f"/api/web/cdi/centros/{centro.pk}/").json()

    assert respuesta.status_code == 200
    assert data["centro"]["dias_apertura"]["historial"][0]["correccion"] == {
        "por": "dias-admin",
        "fecha": timezone.localdate().strftime("%d/%m/%Y"),
        "motivo": "Obra",
    }
    # El Administrador corrige pero no carga.
    assert data["header"]["dias_apertura_url"] is None


# ── Estado del mes ──────────────────────────────────────────────────────────


def test_estados_del_mes_distingue_los_cuatro_valores(provincia, referente):
    def cdi(nombre, meses=TODOS_LOS_MESES):
        return CentroDeInfancia.objects.create(
            nombre=nombre, provincia=provincia, meses_funcionamiento=meses
        )

    si, no, pendiente = cdi("Sí"), cdi("No"), cdi("Pendiente")
    cerrado = cdi("Cerrado", [NOMBRES_MESES[(_mes(-1).month) % 12][0]])
    _cargar(si, _mes(-1), True, referente)
    _cargar(no, _mes(-1), False, referente)

    sin_calendario = cdi("Sin calendario", [])

    estados = estados_del_mes(CentroDeInfancia.objects.all(), _mes(-1))

    assert estados == {
        si.pk: "si",
        no.pk: "no",
        pendiente.pk: "pendiente",
        cerrado.pk: "sin_dato",
        sin_calendario.pk: "sin_dato",
    }
    # Fuera de la ventana de carga un mes sin respuesta ya no está pendiente.
    viejo = estados_del_mes(CentroDeInfancia.objects.all(), _mes(-6))
    assert viejo[pendiente.pk] == "sin_dato"


# ── Excel ───────────────────────────────────────────────────────────────────


def _hojas(contenido):
    libro = openpyxl.load_workbook(BytesIO(contenido), read_only=True)
    return {
        hoja.title: [list(fila) for fila in hoja.iter_rows(values_only=True)]
        for hoja in libro.worksheets
    }


def test_el_excel_trae_el_mes_anterior_y_la_hoja_por_mes(
    centro, provincia, referente, admin
):
    otro = CentroDeInfancia.objects.create(
        nombre="Otro CDI", provincia=provincia, meses_funcionamiento=TODOS_LOS_MESES
    )
    _cargar(centro, _mes(-2), True, referente)
    _cargar(centro, _mes(-1), True, referente)
    corregir_dias_apertura(
        actor=admin, centro=centro, periodo=_mes(-1), abrio_90="no", motivo="Obra"
    )

    hojas = _hojas(generar_reporte_cdi_xlsx(_usuario("dias-xlsx", superuser=True)))

    cdi = hojas["CDI"]
    columna = cdi[0].index("dias_apertura_mes_anterior")
    assert columna == len(cdi[0]) - 1
    valores = {fila[cdi[0].index("id")]: fila[columna] for fila in cdi[1:]}
    assert valores == {centro.pk: "no", otro.pk: "pendiente"}

    dias = hojas["Dias de apertura"]
    assert dias[0] == list(COLUMNAS_DIAS_APERTURA)
    # openpyxl recorta las celdas vacías del final de cada fila.
    ancho = len(dias[0])
    filas = [
        dict(zip(dias[0], fila + [None] * (ancho - len(fila)))) for fila in dias[1:]
    ]
    assert [(f["cdi_id"], f["periodo"], f["abrio_90"]) for f in filas] == [
        (centro.pk, f"{_mes(-2):%Y-%m}", "si"),
        (centro.pk, f"{_mes(-1):%Y-%m}", "no"),
    ]
    assert filas[0]["corregido_por"] is None
    assert filas[0]["motivo_correccion"] is None
    assert filas[1]["registrado_por"] == "dias-carga"
    assert filas[1]["corregido_por"] == "dias-admin"
    assert filas[1]["motivo_correccion"] == "Obra"
    assert filas[1]["provincia"] == "Salta"

    diccionario = {(f[0], f[1], f[2]) for f in hojas["Diccionario"][1:]}
    for codigo in ("si", "no", "pendiente", "sin_dato"):
        assert ("CDI", "dias_apertura_mes_anterior", codigo) in diccionario
    assert ("Dias de apertura", "abrio_90", "si") in diccionario
    metadatos = dict(hojas["Metadatos"][1:])
    assert metadatos["Filas hoja Dias de apertura"] == 2
    assert metadatos["Mes de la columna dias_apertura_mes_anterior"] == (
        f"{_mes(-1):%Y-%m}"
    )


def test_el_excel_conserva_el_motivo_de_correccion_como_texto(centro, referente, admin):
    _cargar(centro, _mes(-1), True, referente)
    motivo = "#N/A"
    corregir_dias_apertura(
        actor=admin, centro=centro, periodo=_mes(-1), abrio_90="no", motivo=motivo
    )

    contenido = generar_reporte_cdi_xlsx(_usuario("dias-xlsx-texto", superuser=True))
    libro = openpyxl.load_workbook(BytesIO(contenido), read_only=True)
    try:
        encabezados, fila = libro["Dias de apertura"].iter_rows()
        columna = [celda.value for celda in encabezados].index("motivo_correccion")
        motivo_exportado = fila[columna]
        assert motivo_exportado.value == motivo
        assert motivo_exportado.data_type == "s"
    finally:
        libro.close()


def test_la_hoja_por_mes_respeta_el_alcance_del_usuario(centro, referente):
    ajeno = CentroDeInfancia.objects.create(
        nombre="CDI ajeno", provincia=Provincia.objects.create(nombre="Jujuy")
    )
    _cargar(centro, _mes(), True, referente)
    _cargar(ajeno, _mes(), True, referente)

    hojas = _hojas(
        generar_reporte_cdi_xlsx(
            _usuario("dias-xlsx-todo", superuser=True), str(centro.provincia_id)
        )
    )

    dias = hojas["Dias de apertura"]
    assert [fila[0] for fila in dias[1:]] == [centro.pk]


def test_el_reporte_acota_solo_los_dias_de_apertura_segun_el_rol(centro, referente):
    otro = CentroDeInfancia.objects.create(
        nombre="CDI Cocina", provincia=centro.provincia
    )
    user = _usuario("dias-reporte-mixto", grupo=UserGroups.CDI_TRABAJADOR)
    user.groups.add(_grupo_sembrado(UserGroups.CDI_REFERENTE_CENTRO))
    AccesoCDI.objects.create(user=user, centro=centro)
    Trabajador.objects.create(
        centro=otro,
        usuario=user,
        nombre="Trabajador",
        apellido="Prueba",
        subcomponente="cdi",
        funcion_cdi="cocina",
    )
    permiso, _ = Permission.objects.get_or_create(
        content_type=ContentType.objects.get_for_model(Group),
        codename="role_reportes_cdi",
        defaults={"name": "Reportes CDI"},
    )
    user.user_permissions.add(permiso)
    _cargar(centro, _mes(-1), True, referente)
    _cargar(otro, _mes(-1), False, referente)

    respuesta = _cliente(user).get(reverse("centrodeinfancia_reportes_descargar"))
    assert respuesta.status_code == 200
    hojas = _hojas(respuesta.content)

    encabezados, *filas = hojas["CDI"]
    columna_id = encabezados.index("id")
    por_id = {fila[columna_id]: dict(zip(encabezados, fila)) for fila in filas}
    assert set(por_id) == {centro.pk, otro.pk}
    assert por_id[otro.pk]["nombre"] == "CDI Cocina"
    assert por_id[centro.pk]["dias_apertura_mes_anterior"] == "si"
    assert por_id[otro.pk].get("dias_apertura_mes_anterior") is None
    assert [fila[0] for fila in hojas["Dias de apertura"][1:]] == [centro.pk]


# ── Filtro del listado ──────────────────────────────────────────────────────


def _filtrar(user, campo, valor):
    filtros = json.dumps(
        {"logic": "AND", "items": [{"field": campo, "op": "eq", "value": valor}]}
    )
    request = RequestFactory().get(reverse("centrodeinfancia"), {"filters": filtros})
    request.user = user
    vista = CentroDeInfanciaListView()
    vista.setup(request)
    return sorted(vista.get_queryset().values_list("nombre", flat=True))


def test_el_listado_filtra_por_dias_de_apertura(provincia, referente):
    for nombre in ("A Sí", "B No", "C Pendiente"):
        CentroDeInfancia.objects.create(
            nombre=nombre, provincia=provincia, meses_funcionamiento=TODOS_LOS_MESES
        )
    _cargar(CentroDeInfancia.objects.get(nombre="A Sí"), _mes(-1), True, referente)
    _cargar(CentroDeInfancia.objects.get(nombre="B No"), _mes(-1), False, referente)
    _cargar(CentroDeInfancia.objects.get(nombre="B No"), _mes(), True, referente)
    user = _usuario("dias-filtro", superuser=True)

    assert _filtrar(user, "dias_apertura_mes_anterior", "si") == ["A Sí"]
    assert _filtrar(user, "dias_apertura_mes_anterior", "no") == ["B No"]
    assert _filtrar(user, "dias_apertura_mes_anterior", "pendiente") == ["C Pendiente"]
    assert _filtrar(user, "dias_apertura_mes_actual", "si") == ["B No"]
    assert _filtrar(user, "dias_apertura_mes_actual", "pendiente") == [
        "A Sí",
        "C Pendiente",
    ]
    assert _filtrar(user, "dias_apertura_mes_anterior", "sin_dato") == []


def test_el_filtro_aparece_en_la_configuracion_con_sus_opciones():
    from centrodeinfancia.filter_config import (  # noqa: PLC0415
        get_filters_ui_config,
    )

    campos = {campo["name"]: campo for campo in get_filters_ui_config()["fields"]}

    for nombre in ("dias_apertura_mes_anterior", "dias_apertura_mes_actual"):
        assert campos[nombre]["type"] == "choice"
        assert [c["value"] for c in campos[nombre]["choices"]] == [
            "si",
            "no",
            "pendiente",
            "sin_dato",
        ]
