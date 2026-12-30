"""Días de apertura del CDI (#3013): quién lo carga y quién lo ve.

Respuestas del área (P7 y P8): cargan EGP, el Responsable del CDI (grupo
"CDI - Referente centro") y los trabajadores Coordinador/a o Administrativo/a;
lo ven todos menos los trabajadores con otra función. El dato por mes y su
servicio se prueban en ``test_dias_apertura_servicio.py``.
"""

import pytest
from django.contrib.auth.models import AnonymousUser, Group, Permission, User

from centrodeinfancia.access import (
    PERMISO_CAMBIAR_DIAS_APERTURA_CDI,
    PERMISO_CAMBIAR_ESTADO_CDI,
    puede_cambiar_dias_apertura_cdi,
    puede_ver_dias_apertura_cdi,
)
from centrodeinfancia.models import AccesoCDI, CentroDeInfancia, Trabajador
from core.constants import UserGroups
from core.models import Provincia
from users.bootstrap.groups_seed import permission_codes_for_bootstrap_group

pytestmark = pytest.mark.django_db

CON_PERMISO = (
    UserGroups.SIMEPI_EGP,
    UserGroups.CDI_REFERENTE_CENTRO,
    UserGroups.CDI_TRABAJADOR,
)
SIN_PERMISO = (
    UserGroups.SIMEPI_ADMINISTRADOR,
    UserGroups.SIMEPI_EQUIPO_NACIONAL,
    UserGroups.SIMEPI_ANALISTA_DATOS,
    UserGroups.SIMEPI_AUDITORIA,
)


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


def _usuario(username, *grupos, superuser=False):
    user = User.objects.create_user(username=username, is_superuser=superuser)
    for grupo in grupos:
        user.groups.add(_grupo_sembrado(grupo))
    return User.objects.get(pk=user.pk)


def _trabajador(user, centro, funcion):
    return Trabajador.objects.create(
        centro=centro,
        usuario=user,
        nombre=user.username,
        apellido="Prueba",
        subcomponente="cdi",
        funcion_cdi=funcion,
    )


@pytest.fixture(name="centros")
def centros_fixture():
    provincia = Provincia.objects.create(nombre="Salta")
    return (
        CentroDeInfancia.objects.create(nombre="CDI A", provincia=provincia),
        CentroDeInfancia.objects.create(nombre="CDI B", provincia=provincia),
    )


def test_el_permiso_existe_y_es_distinto_del_estado():
    app, codename = PERMISO_CAMBIAR_DIAS_APERTURA_CDI.split(".", 1)
    assert Permission.objects.filter(
        content_type__app_label=app, codename=codename
    ).exists()
    assert PERMISO_CAMBIAR_DIAS_APERTURA_CDI != PERMISO_CAMBIAR_ESTADO_CDI


def test_la_semilla_da_el_permiso_solo_a_los_grupos_que_cargan():
    for nombre in CON_PERMISO:
        assert PERMISO_CAMBIAR_DIAS_APERTURA_CDI in (
            permission_codes_for_bootstrap_group(nombre)
        ), nombre
    for nombre in SIN_PERMISO:
        assert PERMISO_CAMBIAR_DIAS_APERTURA_CDI not in (
            permission_codes_for_bootstrap_group(nombre)
        ), nombre


def test_solo_administrador_tiene_el_permiso_de_corregir():
    codigo = "centrodeinfancia.corregir_dias_apertura_centrodeinfancia"
    assert codigo in permission_codes_for_bootstrap_group(
        UserGroups.SIMEPI_ADMINISTRADOR
    )
    for nombre in CON_PERMISO + SIN_PERMISO[1:]:
        assert codigo not in permission_codes_for_bootstrap_group(nombre), nombre


def test_superusuario_y_egp_cargan(centros):
    centro, _ = centros
    assert puede_cambiar_dias_apertura_cdi(_usuario("su", superuser=True), centro)
    assert puede_cambiar_dias_apertura_cdi(
        _usuario("egp", UserGroups.SIMEPI_EGP), centro
    )


@pytest.mark.parametrize("grupo", SIN_PERMISO)
def test_los_simepi_sin_permiso_no_cargan(centros, grupo):
    centro, _ = centros
    assert not puede_cambiar_dias_apertura_cdi(_usuario(f"no-{grupo}", grupo), centro)


def test_el_referente_carga_solo_en_su_cdi_con_acceso_activo(centros):
    centro, otro = centros
    activo = _usuario("ref-activo", UserGroups.CDI_REFERENTE_CENTRO)
    AccesoCDI.objects.create(user=activo, centro=centro)
    suspendido = _usuario("ref-suspendido", UserGroups.CDI_REFERENTE_CENTRO)
    AccesoCDI.objects.create(
        user=suspendido, centro=centro, estado=AccesoCDI.Estado.SUSPENDIDO
    )

    assert puede_cambiar_dias_apertura_cdi(activo, centro)
    assert not puede_cambiar_dias_apertura_cdi(activo, otro)
    assert not puede_cambiar_dias_apertura_cdi(suspendido, centro)


@pytest.mark.parametrize("funcion", ["director_coordinador", "administrativo"])
def test_el_coordinador_y_el_administrativo_cargan_en_su_cdi(centros, funcion):
    centro, otro = centros
    user = _usuario(f"trab-{funcion}", UserGroups.CDI_TRABAJADOR)
    _trabajador(user, centro, funcion)

    assert puede_cambiar_dias_apertura_cdi(user, centro)
    assert not puede_cambiar_dias_apertura_cdi(user, otro)


@pytest.mark.parametrize("funcion", ["educador_docente_sala", "cocina", "otro"])
def test_un_trabajador_con_otra_funcion_no_carga_ni_ve(centros, funcion):
    centro, _ = centros
    user = _usuario(f"trab-{funcion}", UserGroups.CDI_TRABAJADOR)
    _trabajador(user, centro, funcion)

    assert not puede_cambiar_dias_apertura_cdi(user, centro)
    assert not puede_ver_dias_apertura_cdi(user, centro)


def test_quien_solo_tiene_el_permiso_del_estado_no_carga(centros):
    centro, _ = centros
    user = _usuario("solo-estado")
    app, codename = PERMISO_CAMBIAR_ESTADO_CDI.split(".", 1)
    user.user_permissions.add(
        Permission.objects.get(content_type__app_label=app, codename=codename)
    )
    user = User.objects.get(pk=user.pk)

    assert user.has_perm(PERMISO_CAMBIAR_ESTADO_CDI)
    assert not puede_cambiar_dias_apertura_cdi(user, centro)


@pytest.mark.parametrize("user", [None, AnonymousUser()])
def test_sin_usuario_autenticado_no_carga_ni_ve(centros, user):
    centro, _ = centros
    assert not puede_cambiar_dias_apertura_cdi(user, centro)
    assert not puede_ver_dias_apertura_cdi(user, centro)


@pytest.mark.parametrize(
    "grupo",
    SIN_PERMISO + (UserGroups.SIMEPI_EGP, UserGroups.CDI_REFERENTE_CENTRO),
)
def test_los_perfiles_que_no_son_trabajadores_lo_ven(centros, grupo):
    centro, _ = centros
    assert puede_ver_dias_apertura_cdi(_usuario(f"ve-{grupo}", grupo), centro)


@pytest.mark.parametrize("funcion", ["director_coordinador", "administrativo"])
def test_el_coordinador_y_el_administrativo_lo_ven(centros, funcion):
    centro, _ = centros
    user = _usuario(f"ve-trab-{funcion}", UserGroups.CDI_TRABAJADOR)
    _trabajador(user, centro, funcion)

    assert puede_ver_dias_apertura_cdi(user, centro)


def test_un_trabajador_que_ademas_es_referente_del_cdi_lo_ve_y_carga(centros):
    centro, _ = centros
    user = _usuario(
        "trab-ref", UserGroups.CDI_TRABAJADOR, UserGroups.CDI_REFERENTE_CENTRO
    )
    _trabajador(user, centro, "cocina")
    AccesoCDI.objects.create(user=user, centro=centro)

    assert puede_ver_dias_apertura_cdi(user, centro)
    assert puede_cambiar_dias_apertura_cdi(user, centro)
