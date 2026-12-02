"""Días de apertura del CDI (#3013): quién puede declararlo.

El permiso, la semilla de grupos y la regla de acceso. El dato por mes y su
servicio se prueban en ``test_dias_apertura_servicio.py``.
"""

import pytest
from django.contrib.auth.models import AnonymousUser, Group, Permission, User

from centrodeinfancia.access import (
    PERMISO_CAMBIAR_DIAS_APERTURA_CDI,
    PERMISO_CAMBIAR_ESTADO_CDI,
    puede_cambiar_dias_apertura_cdi,
)
from core.constants import UserGroups
from users.bootstrap.groups_seed import permission_codes_for_bootstrap_group

pytestmark = pytest.mark.django_db

EDITAN = (
    UserGroups.SIMEPI_ADMINISTRADOR,
    UserGroups.SIMEPI_EQUIPO_NACIONAL,
    UserGroups.SIMEPI_EGP,
)
NO_EDITAN = (
    UserGroups.SIMEPI_ANALISTA_DATOS,
    UserGroups.SIMEPI_AUDITORIA,
    "CDI - Referente centro",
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


def _usuario(username, *, grupo=None, superuser=False):
    user = User.objects.create_user(username=username, is_superuser=superuser)
    if grupo:
        user.groups.add(_grupo_sembrado(grupo))
    return User.objects.get(pk=user.pk)


def test_el_permiso_existe_en_la_base():
    app, codename = PERMISO_CAMBIAR_DIAS_APERTURA_CDI.split(".", 1)
    assert Permission.objects.filter(
        content_type__app_label=app, codename=codename
    ).exists()


def test_es_un_permiso_distinto_del_estado():
    assert PERMISO_CAMBIAR_DIAS_APERTURA_CDI != PERMISO_CAMBIAR_ESTADO_CDI


def test_la_semilla_da_el_permiso_solo_a_los_grupos_que_editan():
    for nombre in EDITAN:
        assert PERMISO_CAMBIAR_DIAS_APERTURA_CDI in (
            permission_codes_for_bootstrap_group(nombre)
        ), nombre
    for nombre in NO_EDITAN:
        assert PERMISO_CAMBIAR_DIAS_APERTURA_CDI not in (
            permission_codes_for_bootstrap_group(nombre)
        ), nombre


def test_superusuario_puede_declararlo():
    assert puede_cambiar_dias_apertura_cdi(_usuario("dias-super", superuser=True))


@pytest.mark.parametrize("grupo", EDITAN)
def test_los_grupos_que_editan_pueden_declararlo(grupo):
    assert puede_cambiar_dias_apertura_cdi(_usuario(f"dias-{grupo}", grupo=grupo))


@pytest.mark.parametrize("grupo", NO_EDITAN)
def test_el_resto_no_puede_declararlo(grupo):
    assert not puede_cambiar_dias_apertura_cdi(
        _usuario(f"dias-no-{grupo}", grupo=grupo)
    )


def test_quien_solo_tiene_el_permiso_del_estado_no_puede_declararlo():
    user = _usuario("dias-solo-estado")
    app, codename = PERMISO_CAMBIAR_ESTADO_CDI.split(".", 1)
    user.user_permissions.add(
        Permission.objects.get(content_type__app_label=app, codename=codename)
    )
    user = User.objects.get(pk=user.pk)

    assert user.has_perm(PERMISO_CAMBIAR_ESTADO_CDI)
    assert not puede_cambiar_dias_apertura_cdi(user)


@pytest.mark.parametrize("user", [None, AnonymousUser()])
def test_sin_usuario_autenticado_no_puede_declararlo(user):
    assert not puede_cambiar_dias_apertura_cdi(user)
