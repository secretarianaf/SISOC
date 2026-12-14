"""Días de apertura del CDI (#3013): vista nativa, API web y datos del legajo.

Se prueba como el Estado (``test_estado_centro.py``): permisos por grupo según
la semilla, alcance por CDI, validaciones y el JSON del legajo React.
"""

import csv
import json
import re
from datetime import date
from urllib.parse import urlencode

import pytest
from django.contrib.auth.models import Group, Permission, User
from django.contrib.contenttypes.models import ContentType
from django.contrib.messages import get_messages
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from centrodeinfancia.models import (
    AccesoCDI,
    CentroDeInfancia,
    DiasAperturaCDI,
    Trabajador,
)
from centrodeinfancia.services_dias_apertura import NOMBRES_MESES
from core.constants import UserGroups
from core.models import Provincia
from users.bootstrap.groups_seed import permission_codes_for_bootstrap_group
from users.models import Profile, ProfileTerritorialScope

pytestmark = pytest.mark.django_db

TODOS_LOS_MESES = [clave for clave, _ in NOMBRES_MESES]
NO_CARGAN = (
    UserGroups.SIMEPI_ADMINISTRADOR,
    UserGroups.SIMEPI_EQUIPO_NACIONAL,
    UserGroups.SIMEPI_ANALISTA_DATOS,
    UserGroups.SIMEPI_AUDITORIA,
)


def _mes(desplazamiento=0):
    """Primer día del mes actual corrido ``desplazamiento`` meses."""
    hoy = timezone.localdate()
    total = hoy.year * 12 + (hoy.month - 1) + desplazamiento
    return date(total // 12, total % 12 + 1, 1)


def _nombre(periodo):
    return f"{NOMBRES_MESES[periodo.month - 1][1]} {periodo.year}"


def _grupo_sembrado(nombre):
    """El grupo con los permisos de users/bootstrap/groups_seed.py."""
    grupo, _ = Group.objects.get_or_create(name=nombre)
    for code in permission_codes_for_bootstrap_group(nombre):
        app, codename = code.split(".", 1)
        permiso = Permission.objects.filter(
            content_type__app_label=app, codename=codename
        ).first()
        if permiso:
            grupo.permissions.add(permiso)
    return grupo


def _usuario(username, *, grupo=None, superuser=False, provincia=None):
    user = User.objects.create_user(username=username, is_superuser=superuser)
    if grupo:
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


def _trabajador(username, centro, funcion):
    user = _usuario(username, grupo=UserGroups.CDI_TRABAJADOR)
    Trabajador.objects.create(
        centro=centro,
        usuario=user,
        nombre=username,
        apellido="Prueba",
        subcomponente="cdi",
        funcion_cdi=funcion,
    )
    return user


def _referente(username, centro):
    user = _usuario(username, grupo=UserGroups.CDI_REFERENTE_CENTRO)
    AccesoCDI.objects.create(user=user, centro=centro)
    return user


def _cliente(user):
    client = Client()
    client.force_login(user)
    return client


def _nativo(centro):
    return reverse("centrodeinfancia_dias_apertura", args=[centro.pk])


def _web(centro):
    return f"/api/web/cdi/centros/{centro.pk}/dias-apertura/"


def _legajo_api(centro):
    return f"/api/web/cdi/centros/{centro.pk}/"


def _datos(periodo, valor):
    return {"periodo": f"{periodo:%Y-%m}", "abrio_90": valor}


def _post_web(client, centro, periodo, valor):
    return client.post(
        _web(centro),
        urlencode(_datos(periodo, valor)),
        content_type="application/x-www-form-urlencoded",
    )


def _mensajes(respuesta):
    return [str(m) for m in get_messages(respuesta.wsgi_request)]


@pytest.fixture(name="centro")
def centro_fixture():
    return CentroDeInfancia.objects.create(
        nombre="CDI Días de apertura",
        provincia=Provincia.objects.create(nombre="Salta"),
        meses_funcionamiento=TODOS_LOS_MESES,
    )


def test_superusuario_carga_un_mes_y_vuelve_al_legajo(centro):
    client = _cliente(_usuario("dias-super", superuser=True))

    respuesta = client.post(_nativo(centro), _datos(_mes(-1), "si"))

    assert respuesta.status_code == 302
    assert respuesta["Location"] == reverse(
        "centrodeinfancia_detalle", args=[centro.pk]
    )
    registro = DiasAperturaCDI.objects.get(centro=centro)
    assert (registro.periodo, registro.abrio_90) == (_mes(-1), True)
    assert registro.registrado_por.username == "dias-super"
    assert _mensajes(respuesta) == [
        f"Días de apertura de {_nombre(_mes(-1)).lower()}: «Sí»."
    ]


def test_un_mes_cargado_no_se_vuelve_a_cargar(centro):
    user = _usuario("dias-repite", superuser=True)
    DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=_mes(),
        abrio_90=False,
        registrado_por=user,
        actualizado_por=user,
    )

    respuesta = _cliente(user).post(_nativo(centro), _datos(_mes(), "si"))

    assert respuesta.status_code == 302
    assert _mensajes(respuesta) == [
        f"Los días de apertura de {_nombre(_mes()).lower()} ya fueron cargados "
        "y no se pueden modificar."
    ]
    assert DiasAperturaCDI.objects.get(centro=centro).abrio_90 is False


def test_egp_de_la_provincia_carga(centro):
    client = _cliente(
        _usuario("dias-egp", grupo=UserGroups.SIMEPI_EGP, provincia=centro.provincia)
    )

    assert client.post(_nativo(centro), _datos(_mes(), "no")).status_code == 302
    assert DiasAperturaCDI.objects.get(centro=centro).abrio_90 is False


def test_el_referente_del_cdi_carga(centro):
    client = _cliente(_referente("dias-ref", centro))

    assert _post_web(client, centro, _mes(), "si").status_code == 200
    assert DiasAperturaCDI.objects.get(centro=centro).abrio_90 is True


@pytest.mark.parametrize("funcion", ["director_coordinador", "administrativo"])
def test_el_coordinador_y_el_administrativo_cargan(centro, funcion):
    client = _cliente(_trabajador(f"dias-{funcion}", centro, funcion))

    assert client.post(_nativo(centro), _datos(_mes(), "si")).status_code == 302
    assert DiasAperturaCDI.objects.filter(centro=centro).exists()


def test_un_trabajador_con_otra_funcion_recibe_403(centro):
    client = _cliente(_trabajador("dias-cocina", centro, "cocina"))

    assert client.post(_nativo(centro), _datos(_mes(), "si")).status_code == 403
    assert _post_web(client, centro, _mes(), "si").status_code == 403
    assert not DiasAperturaCDI.objects.exists()


@pytest.mark.parametrize("grupo", NO_CARGAN)
def test_los_simepi_que_no_cargan_reciben_403(centro, grupo):
    client = _cliente(_usuario(f"dias-no-{grupo}", grupo=grupo))

    assert client.post(_nativo(centro), _datos(_mes(), "si")).status_code == 403
    assert _post_web(client, centro, _mes(), "si").status_code == 403
    assert not DiasAperturaCDI.objects.exists()


def test_egp_no_carga_un_cdi_fuera_de_su_alcance(centro):
    otra = Provincia.objects.create(nombre="Jujuy")
    client = _cliente(
        _usuario("dias-egp-ajeno", grupo=UserGroups.SIMEPI_EGP, provincia=otra)
    )

    assert client.post(_nativo(centro), _datos(_mes(), "si")).status_code == 404
    assert _post_web(client, centro, _mes(), "si").status_code == 404
    assert not DiasAperturaCDI.objects.exists()


def test_el_referente_no_carga_otro_cdi(centro):
    otro = CentroDeInfancia.objects.create(
        nombre="Otro CDI", provincia=centro.provincia
    )
    client = _cliente(_referente("dias-ref-ajeno", otro))

    assert client.post(_nativo(centro), _datos(_mes(), "si")).status_code == 404
    assert not DiasAperturaCDI.objects.exists()


@pytest.mark.parametrize(
    "datos, error",
    [
        ({"periodo": "", "abrio_90": "si"}, "El mes elegido no es válido."),
        ({"periodo": "2026-13", "abrio_90": "si"}, "El mes elegido no es válido."),
        (
            _datos(_mes(1), "si"),
            "Solo se puede cargar el mes anterior o el mes en curso.",
        ),
        (
            _datos(_mes(-2), "si"),
            "Solo se puede cargar el mes anterior o el mes en curso.",
        ),
        (_datos(_mes(), ""), "Elegí «Sí» o «No»."),
        (_datos(_mes(), "tal vez"), "Elegí «Sí» o «No»."),
    ],
)
def test_un_dato_invalido_vuelve_al_legajo_con_el_error(centro, datos, error):
    client = _cliente(_usuario("dias-invalido", superuser=True))

    respuesta = client.post(_nativo(centro), datos)

    assert respuesta.status_code == 302
    assert _mensajes(respuesta) == [error]
    assert not DiasAperturaCDI.objects.exists()


def test_un_mes_en_que_el_cdi_no_funciona_vuelve_con_el_error(centro):
    centro.meses_funcionamiento = [
        clave
        for clave, _ in NOMBRES_MESES
        if clave != NOMBRES_MESES[_mes().month - 1][0]
    ]
    centro.save(update_fields=["meses_funcionamiento"])
    client = _cliente(_usuario("dias-cerrado", superuser=True))

    respuesta = client.post(_nativo(centro), _datos(_mes(), "si"))

    mes = NOMBRES_MESES[_mes().month - 1][1].lower()
    assert _mensajes(respuesta) == [
        f"El CDI no funciona en {mes} según sus meses de funcionamiento."
    ]
    assert not DiasAperturaCDI.objects.exists()


def test_solo_acepta_post(centro):
    client = _cliente(_usuario("dias-get", superuser=True))

    assert client.get(_nativo(centro)).status_code == 405
    assert client.get(_web(centro)).status_code == 405


def test_la_api_web_guarda_y_devuelve_la_redireccion_nativa(centro):
    client = _cliente(_usuario("dias-web", superuser=True))

    respuesta = _post_web(client, centro, _mes(-1), "si")

    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "ok": True,
        "redirect": f"/centrodeinfancia/detalle/{centro.pk}",
    }
    assert DiasAperturaCDI.objects.get(centro=centro).periodo == _mes(-1)


def test_la_api_del_legajo_sin_meses_cargados_informa_sin_dato_y_pendientes(centro):
    data = _cliente(_usuario("dias-api-vacio", superuser=True)).get(_legajo_api(centro))

    assert data.json()["centro"]["dias_apertura"] == {
        "ultimo": None,
        "historial": [],
        "pendientes": [
            {"periodo": f"{_mes(-1):%Y-%m}", "nombre": _nombre(_mes(-1))},
            {"periodo": f"{_mes():%Y-%m}", "nombre": _nombre(_mes())},
        ],
        "sin_meses_funcionamiento": False,
    }


def test_la_api_del_legajo_informa_ultimo_historial_y_url_segun_permiso(centro):
    editor = _cliente(_usuario("dias-api-editor", superuser=True))
    editor.post(_nativo(centro), _datos(_mes(-1), "si"))
    editor.post(_nativo(centro), _datos(_mes(), "no"))

    data_editor = editor.get(_legajo_api(centro)).json()
    data_lector = (
        _cliente(_usuario("dias-api-lector", grupo=UserGroups.SIMEPI_ANALISTA_DATOS))
        .get(_legajo_api(centro))
        .json()
    )

    hoy = timezone.localdate().strftime("%d/%m/%Y")

    def mes(periodo, valor):
        return {
            "periodo": f"{periodo:%Y-%m}",
            "periodo_display": f"{periodo:%m/%Y}",
            "valor": valor,
            "valor_display": "Sí" if valor == "si" else "No",
            "registrado_por": "dias-api-editor",
            "fecha_registro": hoy,
            "correccion": None,
        }

    esperado = {
        "ultimo": mes(_mes(), "no"),
        "historial": [mes(_mes(), "no"), mes(_mes(-1), "si")],
        "pendientes": [],
        "sin_meses_funcionamiento": False,
    }
    assert data_editor["centro"]["dias_apertura"] == esperado
    assert data_lector["centro"]["dias_apertura"] == esperado
    assert data_editor["header"]["dias_apertura_url"] == _web(centro)
    assert data_lector["header"]["dias_apertura_url"] is None
    assert data_editor["header"]["dias_apertura_corregir_url"] == (
        f"{_web(centro)}corregir/"
    )
    assert data_lector["header"]["dias_apertura_corregir_url"] is None


def test_la_api_del_legajo_oculta_el_dato_a_un_trabajador_con_otra_funcion(centro):
    cocina = _cliente(_trabajador("dias-api-cocina", centro, "cocina"))
    coordinador = _cliente(
        _trabajador("dias-api-coord", centro, "director_coordinador")
    )

    data_cocina = cocina.get(_legajo_api(centro)).json()
    data_coordinador = coordinador.get(_legajo_api(centro)).json()

    assert data_cocina["centro"]["dias_apertura"] is None
    assert data_cocina["header"]["dias_apertura_url"] is None
    assert data_coordinador["centro"]["dias_apertura"]["ultimo"] is None
    assert data_coordinador["header"]["dias_apertura_url"] == _web(centro)


def test_la_api_del_legajo_avisa_si_faltan_los_meses_de_funcionamiento(centro):
    centro.meses_funcionamiento = []
    centro.save(update_fields=["meses_funcionamiento"])

    data = (
        _cliente(_usuario("dias-api-sin-meses", superuser=True))
        .get(_legajo_api(centro))
        .json()
    )

    assert data["centro"]["dias_apertura"]["sin_meses_funcionamiento"] is True
    assert data["centro"]["dias_apertura"]["pendientes"] == []


def test_el_legajo_muestra_el_ultimo_mes_pendiente_y_el_boton_solo_a_quien_carga(
    centro,
):
    url = reverse("centrodeinfancia_detalle", args=[centro.pk])
    editor_user = _usuario("dias-ve-editor", superuser=True)
    lector_user = _usuario("dias-ve-lector", grupo=UserGroups.SIMEPI_ANALISTA_DATOS)

    sin_dato = _cliente(lector_user).get(url).content.decode()
    assert re.search(
        r'class="cdf-pill cdf-pill--muted"\s+id="cdiDiasAperturaPill"', sin_dato
    )
    assert "Días de apertura: Sin dato" in sin_dato
    assert 'id="cdiDiasAperturaPendiente"' in sin_dato

    for periodo in (_mes(-1), _mes()):
        DiasAperturaCDI.objects.create(
            centro=centro,
            periodo=periodo,
            abrio_90=False,
            registrado_por=editor_user,
            actualizado_por=editor_user,
        )
    editor = _cliente(editor_user).get(url).content.decode()
    lector = _cliente(lector_user).get(url).content.decode()

    for html in (editor, lector):
        assert re.search(
            r'class="cdf-pill cdf-pill--danger"\s+id="cdiDiasAperturaPill"', html
        )
        assert f"Días de apertura {_mes():%m/%Y}: No" in html
        assert 'id="cdiDiasAperturaPendiente"' not in html
    assert 'data-bs-target="#modalDiasApertura"' in editor
    assert 'id="modalDiasApertura"' in editor
    assert 'id="diasAperturaSinPendientes"' in editor
    assert 'id="diasAperturaPeriodo"' not in editor
    assert 'data-bs-target="#modalDiasApertura"' not in lector
    assert 'id="modalDiasApertura"' not in lector


def test_el_modal_nativo_ofrece_solo_los_meses_pendientes(centro):
    user = _usuario("dias-modal", superuser=True)
    DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=_mes(-1),
        abrio_90=True,
        registrado_por=user,
        actualizado_por=user,
    )

    html = (
        _cliente(user)
        .get(reverse("centrodeinfancia_detalle", args=[centro.pk]))
        .content.decode()
    )

    select = html.split('id="diasAperturaPeriodo"')[1].split("</select>")[0]
    opciones = re.findall(r'<option value="(\d{4}-\d{2})">', select)
    assert opciones == [f"{_mes():%Y-%m}"]
    assert "Una vez confirmada, la respuesta no se puede modificar." in html


def _filtros_apertura(campo, *, operador="eq", valor="si", logica="AND", extra=()):
    return {
        "filters": json.dumps(
            {
                "logic": logica,
                "items": [{"field": campo, "op": operador, "value": valor}, *extra],
            }
        )
    }


def _nombres_listados(cliente, filtros=None):
    respuesta = cliente.get(reverse("centrodeinfancia"), filtros or {})
    assert respuesta.status_code == 200
    return {centro.nombre for centro in respuesta.context["centros"]}


def _nombres_exportados(cliente, filtros):
    respuesta = cliente.get(reverse("centrodeinfancia_exportar"), filtros)
    assert respuesta.status_code == 200
    datos = b"".join(respuesta.streaming_content).decode("utf-8-sig")
    return {
        fila["Nombre"] for fila in csv.DictReader(datos.splitlines(), delimiter=";")
    }


def _cargar_apertura(centro, usuario, mes):
    DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=mes,
        abrio_90=True,
        registrado_por=usuario,
        actualizado_por=usuario,
    )


@pytest.mark.parametrize("operador,valor", [("eq", "si"), ("ne", "no")])
def test_listado_cdi_no_filtra_apertura_sin_visibilidad(centro, operador, valor):
    usuario = _trabajador("dias-lista-cocina", centro, "cocina")
    _cargar_apertura(centro, usuario, _mes())
    cliente = _cliente(usuario)

    assert _nombres_listados(cliente) == {centro.nombre}
    filtros = _filtros_apertura(
        "dias_apertura_mes_actual", operador=operador, valor=valor
    )
    assert _nombres_listados(cliente, filtros) == set()


def test_listado_cdi_filtra_apertura_para_un_trabajador_autorizado(centro):
    usuario = _trabajador("dias-lista-coord", centro, "director_coordinador")
    _cargar_apertura(centro, usuario, _mes(-1))
    cliente = _cliente(usuario)

    assert _nombres_listados(
        cliente, _filtros_apertura("dias_apertura_mes_anterior")
    ) == {centro.nombre}


@pytest.mark.parametrize("destino", [_nombres_listados, _nombres_exportados])
def test_filtro_apertura_respeta_roles_mixtos_y_la_logica_de_la_lista(centro, destino):
    visible = CentroDeInfancia.objects.create(
        nombre="Centro como referente",
        provincia=centro.provincia,
        meses_funcionamiento=TODOS_LOS_MESES,
    )
    usuario = _trabajador("dias-lista-mixto", centro, "cocina")
    usuario.groups.add(_grupo_sembrado(UserGroups.CDI_REFERENTE_CENTRO))
    AccesoCDI.objects.create(user=usuario, centro=visible)
    permiso, _ = Permission.objects.get_or_create(
        content_type=ContentType.objects.get_for_model(Group),
        codename="role_exportar_a_csv",
        defaults={"name": "Exportar a CSV"},
    )
    usuario.user_permissions.add(permiso)
    for centro_de_prueba in (centro, visible):
        _cargar_apertura(centro_de_prueba, usuario, _mes())
    cliente = _cliente(usuario)
    campo = "dias_apertura_mes_actual"
    adicional = ({"field": "nombre", "op": "eq", "value": centro.nombre},)

    assert destino(cliente, _filtros_apertura(campo)) == {visible.nombre}
    assert destino(cliente, _filtros_apertura(campo, logica="OR", extra=adicional)) == {
        centro.nombre,
        visible.nombre,
    }
    assert (
        destino(cliente, _filtros_apertura(campo, logica="AND", extra=adicional))
        == set()
    )
    # El motor combina con OR dos valores del mismo campo, incluso bajo AND.
    mismos_campos = _filtros_apertura(
        "nombre", valor=visible.nombre, logica="AND", extra=adicional
    )
    assert destino(cliente, mismos_campos) == {centro.nombre, visible.nombre}
