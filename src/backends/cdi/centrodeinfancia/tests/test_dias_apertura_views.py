"""Días de apertura del CDI (#3013): vista nativa, API web y datos del legajo.

Se prueba como el Estado (``test_estado_centro.py``): permisos por grupo según
la semilla, alcance territorial de EGP, validaciones y el JSON del legajo React.
"""

import re
from datetime import date
from urllib.parse import urlencode

import pytest
from django.contrib.auth.models import Group, Permission, User
from django.contrib.messages import get_messages
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from centrodeinfancia.models import CentroDeInfancia, DiasAperturaCDI
from core.constants import UserGroups
from core.models import Provincia
from users.bootstrap.groups_seed import permission_codes_for_bootstrap_group
from users.models import Profile, ProfileTerritorialScope

pytestmark = pytest.mark.django_db

EDITAN = (
    UserGroups.SIMEPI_ADMINISTRADOR,
    UserGroups.SIMEPI_EQUIPO_NACIONAL,
    UserGroups.SIMEPI_EGP,
)
SOLO_VEN = (
    UserGroups.SIMEPI_ANALISTA_DATOS,
    UserGroups.SIMEPI_AUDITORIA,
    "CDI - Referente centro",
)


def _mes(desplazamiento=0):
    """Primer día del mes actual corrido ``desplazamiento`` meses."""
    hoy = timezone.localdate()
    total = hoy.year * 12 + (hoy.month - 1) + desplazamiento
    return date(total // 12, total % 12 + 1, 1)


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


def _cliente(user):
    client = Client()
    client.force_login(user)
    return client


def _nativo(centro):
    return reverse("centrodeinfancia_dias_apertura", args=[centro.pk])


def _web(centro):
    return f"/api/web/cdi/centros/{centro.pk}/dias-apertura/"


def _datos(periodo, valor):
    return {"periodo": f"{periodo:%Y-%m}", "abrio_90": valor}


def _post_web(client, centro, periodo, valor):
    return client.post(
        _web(centro),
        urlencode(_datos(periodo, valor)),
        content_type="application/x-www-form-urlencoded",
    )


MESES = [
    {"valor": f"{numero:02d}", "nombre": nombre}
    for numero, nombre in enumerate(
        (
            "Enero",
            "Febrero",
            "Marzo",
            "Abril",
            "Mayo",
            "Junio",
            "Julio",
            "Agosto",
            "Septiembre",
            "Octubre",
            "Noviembre",
            "Diciembre",
        ),
        start=1,
    )
]


def _anios_desde(desde):
    return list(range(_mes().year, desde - 1, -1))


def _mensajes(respuesta):
    return [str(m) for m in get_messages(respuesta.wsgi_request)]


@pytest.fixture(name="centro")
def centro_fixture():
    return CentroDeInfancia.objects.create(
        nombre="CDI Días de apertura",
        provincia=Provincia.objects.create(nombre="Salta"),
    )


def test_superusuario_declara_un_mes_y_vuelve_al_legajo(centro):
    client = _cliente(_usuario("dias-super", superuser=True))

    respuesta = client.post(_nativo(centro), _datos(_mes(-1), "si"))

    assert respuesta.status_code == 302
    assert respuesta["Location"] == reverse(
        "centrodeinfancia_detalle", args=[centro.pk]
    )
    registro = DiasAperturaCDI.objects.get(centro=centro)
    assert (registro.periodo, registro.abrio_90) == (_mes(-1), True)
    assert registro.registrado_por.username == "dias-super"
    assert _mensajes(respuesta) == [f"Días de apertura de {_mes(-1):%m/%Y}: «Sí»."]


def test_redeclarar_el_mismo_valor_no_muestra_mensaje(centro):
    user = _usuario("dias-repite", superuser=True)
    DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=_mes(),
        abrio_90=False,
        registrado_por=user,
        actualizado_por=user,
    )
    client = _cliente(user)

    respuesta = client.post(_nativo(centro), _datos(_mes(), "no"))

    assert respuesta.status_code == 302
    assert not _mensajes(respuesta)
    assert DiasAperturaCDI.objects.filter(centro=centro).count() == 1


@pytest.mark.parametrize("grupo", EDITAN)
def test_los_grupos_del_pedido_pueden_declararlo(centro, grupo):
    provincia = centro.provincia if grupo == UserGroups.SIMEPI_EGP else None
    client = _cliente(_usuario(f"dias-{grupo}", grupo=grupo, provincia=provincia))

    assert client.post(_nativo(centro), _datos(_mes(), "no")).status_code == 302
    assert DiasAperturaCDI.objects.get(centro=centro).abrio_90 is False


@pytest.mark.parametrize("grupo", SOLO_VEN)
def test_el_resto_recibe_403_y_no_se_guarda_nada(centro, grupo):
    client = _cliente(_usuario(f"dias-no-{grupo}", grupo=grupo))

    assert client.post(_nativo(centro), _datos(_mes(), "si")).status_code == 403
    assert _post_web(client, centro, _mes(), "si").status_code == 403
    assert not DiasAperturaCDI.objects.exists()


def test_egp_no_declara_un_cdi_fuera_de_su_alcance(centro):
    otra = Provincia.objects.create(nombre="Jujuy")
    client = _cliente(
        _usuario("dias-egp-ajeno", grupo=UserGroups.SIMEPI_EGP, provincia=otra)
    )

    assert client.post(_nativo(centro), _datos(_mes(), "si")).status_code == 404
    assert _post_web(client, centro, _mes(), "si").status_code == 404
    assert not DiasAperturaCDI.objects.exists()


@pytest.mark.parametrize(
    "datos, error",
    [
        ({"periodo": "", "abrio_90": "si"}, "El mes elegido no es válido."),
        ({"periodo": "2026-13", "abrio_90": "si"}, "El mes elegido no es válido."),
        (_datos(_mes(1), "si"), "No se pueden declarar meses futuros."),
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


def test_el_modal_nativo_manda_anio_y_mes_por_separado(centro):
    client = _cliente(_usuario("dias-desplegables", superuser=True))
    periodo = _mes(-1)

    respuesta = client.post(
        _nativo(centro),
        {"anio": str(periodo.year), "mes": f"{periodo:%m}", "abrio_90": "no"},
    )

    assert respuesta.status_code == 302
    registro = DiasAperturaCDI.objects.get(centro=centro)
    assert (registro.periodo, registro.abrio_90) == (periodo, False)


def test_sin_mes_elegido_en_el_desplegable_no_se_guarda(centro):
    client = _cliente(_usuario("dias-sin-mes", superuser=True))

    respuesta = client.post(
        _nativo(centro), {"anio": str(_mes().year), "mes": "", "abrio_90": "si"}
    )

    assert _mensajes(respuesta) == ["El mes elegido no es válido."]
    assert not DiasAperturaCDI.objects.exists()


def test_sin_fecha_de_inicio_los_anios_incluyen_los_ya_declarados(centro):
    user = _usuario("dias-anios", superuser=True)
    viejo = date(_mes().year - 8, 3, 1)
    DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=viejo,
        abrio_90=True,
        registrado_por=user,
        actualizado_por=user,
    )

    data = _cliente(user).get(f"/api/web/cdi/centros/{centro.pk}/").json()

    assert data["centro"]["dias_apertura"]["anios"] == _anios_desde(viejo.year)


def test_solo_acepta_post(centro):
    client = _cliente(_usuario("dias-get", superuser=True))

    assert client.get(_nativo(centro)).status_code == 405
    assert client.get(_web(centro)).status_code == 405


def test_la_api_web_guarda_y_devuelve_la_redireccion_nativa(centro):
    client = _cliente(_usuario("dias-web", superuser=True))

    respuesta = _post_web(client, centro, _mes(-2), "si")

    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "ok": True,
        "redirect": f"/centrodeinfancia/detalle/{centro.pk}",
    }
    assert DiasAperturaCDI.objects.get(centro=centro).periodo == _mes(-2)


def test_la_api_del_legajo_sin_meses_informa_sin_dato(centro):
    data = (
        _cliente(_usuario("dias-api-vacio", superuser=True))
        .get(f"/api/web/cdi/centros/{centro.pk}/")
        .json()
    )

    assert data["centro"]["dias_apertura"] == {
        "ultimo": None,
        "historial": [],
        "anios": _anios_desde(_mes().year - 4),
        "meses": MESES,
        "mes_minimo": None,
        "mes_maximo": f"{_mes():%Y-%m}",
    }


def test_la_api_del_legajo_informa_ultimo_historial_y_url_segun_permiso(centro):
    centro.fecha_inicio = _mes(-6)
    centro.save(update_fields=["fecha_inicio"])
    editor_user = _usuario("dias-api-editor", superuser=True)
    editor = _cliente(editor_user)
    editor.post(_nativo(centro), _datos(_mes(-1), "si"))
    editor.post(_nativo(centro), _datos(_mes(), "no"))
    url = f"/api/web/cdi/centros/{centro.pk}/"

    data_editor = editor.get(url).json()
    data_lector = (
        _cliente(_usuario("dias-api-lector", grupo=UserGroups.SIMEPI_ANALISTA_DATOS))
        .get(url)
        .json()
    )

    hoy = timezone.localdate().strftime("%d/%m/%Y")
    esperado = {
        "ultimo": {
            "periodo": f"{_mes():%Y-%m}",
            "periodo_display": f"{_mes():%m/%Y}",
            "valor": "no",
            "valor_display": "No",
            "actualizado_por": "dias-api-editor",
            "fecha_actualizacion": hoy,
        },
        "historial": [
            {
                "periodo": f"{_mes():%Y-%m}",
                "periodo_display": f"{_mes():%m/%Y}",
                "valor": "no",
                "valor_display": "No",
                "actualizado_por": "dias-api-editor",
                "fecha_actualizacion": hoy,
            },
            {
                "periodo": f"{_mes(-1):%Y-%m}",
                "periodo_display": f"{_mes(-1):%m/%Y}",
                "valor": "si",
                "valor_display": "Sí",
                "actualizado_por": "dias-api-editor",
                "fecha_actualizacion": hoy,
            },
        ],
        "anios": _anios_desde(_mes(-6).year),
        "meses": MESES,
        "mes_minimo": f"{_mes(-6):%Y-%m}",
        "mes_maximo": f"{_mes():%Y-%m}",
    }
    assert data_editor["centro"]["dias_apertura"] == esperado
    assert data_lector["centro"]["dias_apertura"] == esperado
    assert data_editor["header"]["dias_apertura_url"] == _web(centro)
    assert data_lector["header"]["dias_apertura_url"] is None


def test_el_legajo_muestra_el_ultimo_mes_y_el_boton_solo_a_quien_declara(centro):
    url = reverse("centrodeinfancia_detalle", args=[centro.pk])
    editor_user = _usuario("dias-ve-editor", superuser=True)
    lector_user = _usuario("dias-ve-lector", grupo=UserGroups.SIMEPI_ANALISTA_DATOS)

    sin_dato = _cliente(lector_user).get(url).content.decode()
    assert re.search(
        r'class="cdf-pill cdf-pill--muted"\s+id="cdiDiasAperturaPill"', sin_dato
    )
    assert "Días de apertura: Sin dato" in sin_dato

    DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=_mes(-1),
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
        assert f"Días de apertura {_mes(-1):%m/%Y}: No" in html
    assert 'data-bs-target="#modalDiasApertura"' in editor
    assert 'id="modalDiasApertura"' in editor
    assert 'id="diasAperturaMes"' in editor
    assert f'<option value="{_mes().year}">{_mes().year}</option>' in editor
    assert 'id="diasAperturaDatos"' in editor
    assert 'data-bs-target="#modalDiasApertura"' not in lector
    assert 'id="modalDiasApertura"' not in lector
