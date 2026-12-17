"""Sesion de la API de Celiaquia: el rol que el front v2 usa para dibujar.

El front muestra solo las acciones que el servidor acepta (regla D1 del DS), asi
que el rol tiene que salir de la misma precedencia que `scope_expedientes`. Es
solo lectura y nunca expone mail, permisos crudos ni credenciales.
"""

import pytest
from django.contrib.auth.models import Permission, User
from django.contrib.contenttypes.models import ContentType
from django.urls import reverse

from celiaquia.models import Expediente
from core.models import Provincia
from users.models import Profile, ProfileTerritorialScope

pytestmark = pytest.mark.django_db

URL_NAME = "celiaquia-sesion"


def _grant(user, codename, model):
    content_type = ContentType.objects.get_for_model(model)
    perm, _ = Permission.objects.get_or_create(
        codename=codename, content_type=content_type, defaults={"name": codename}
    )
    user.user_permissions.add(perm)


def _user(username, *codenames, first_name="", last_name=""):
    user = User.objects.create_user(
        username=username,
        password="pass",
        first_name=first_name,
        last_name=last_name,
        email=f"{username}@example.org",
    )
    for codename in codenames:
        model = User if codename.startswith("role_") else Expediente
        _grant(user, codename, model)
    return user


def _get(client, user):
    client.force_login(user)
    return client.get(reverse(URL_NAME))


def test_coordinacion_ve_su_rol_y_accesos(client):
    user = _user(
        "coord_sesion",
        "view_expediente",
        "view_cupo_dashboard",
        "view_reporte_provincias",
        "role_coordinadorceliaquia",
        first_name="Ana",
        last_name="Paz",
    )

    response = _get(client, user)

    assert response.status_code == 200
    assert response.json() == {
        "id": user.pk,
        "nombre": "Ana Paz",
        "rol": "coordinacion",
        "provincia": None,
        "accesos": {"expedientes": True, "cupos": True, "reporte": True},
    }


def test_tecnico_sin_cupos_ni_reporte(client):
    user = _user("tec_sesion", "view_expediente", "role_tecnicoceliaquia")

    data = _get(client, user).json()

    assert data["rol"] == "tecnico"
    assert data["nombre"] == "tec_sesion"
    assert data["accesos"] == {"expedientes": True, "cupos": False, "reporte": False}


def test_provincia_trae_su_provincia(client):
    provincia = Provincia.objects.create(nombre="Corrientes")
    user = _user("prov_sesion", "view_expediente", "role_provinciaceliaquia")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)

    data = _get(client, user).json()

    assert data["rol"] == "provincia"
    assert data["provincia"] == {"id": provincia.pk, "nombre": "Corrientes"}


def test_precedencia_igual_al_alcance_provincia_antes_que_coordinacion(client):
    """`scope_expedientes` evalua provincial antes que coordinador."""
    user = _user(
        "mixto_sesion",
        "view_expediente",
        "role_coordinadorceliaquia",
        "role_provinciaceliaquia",
    )

    assert _get(client, user).json()["rol"] == "provincia"


def test_superuser_es_coordinacion(client):
    user = User.objects.create_superuser("admin_sesion", "a@example.org", "pass")

    data = _get(client, user).json()

    assert data["rol"] == "coordinacion"
    assert data["accesos"] == {"expedientes": True, "cupos": True, "reporte": True}


def test_sin_rol_de_celiaquia_responde_rol_nulo(client):
    user = _user("ajeno_sesion")

    data = _get(client, user).json()

    assert data["rol"] is None
    assert data["accesos"] == {"expedientes": False, "cupos": False, "reporte": False}


def test_no_expone_mail_ni_permisos(client):
    user = _user("priv_sesion", "view_expediente", "role_tecnicoceliaquia")

    data = _get(client, user).json()

    assert set(data) == {"id", "nombre", "rol", "provincia", "accesos"}
    assert "priv_sesion@example.org" not in str(data)


def test_sin_sesion_rechaza(client):
    response = client.get(reverse(URL_NAME))

    assert response.status_code in (401, 403)


def test_es_solo_lectura(client):
    user = _user("post_sesion", "view_expediente", "role_tecnicoceliaquia")
    client.force_login(user)

    response = client.post(reverse(URL_NAME))

    assert response.status_code == 405


def test_territorial_de_otro_programa_no_tiene_accesos(client):
    """Cuenta como provincial (`is_provincial`), pero sin permiso del modulo:
    el front tiene que mirar `accesos`, y la API lo rechaza igual."""
    user = _user("cdi_sesion")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(
        profile=profile, provincia=Provincia.objects.create(nombre="Chaco")
    )

    data = _get(client, user).json()

    assert data["rol"] == "provincia"
    assert data["accesos"] == {"expedientes": False, "cupos": False, "reporte": False}
    assert client.get(reverse("celiaquia-expediente-list")).status_code == 403


def test_provincia_con_varias_provincias_no_informa_provincia(client):
    user = _user("multi_sesion", "view_expediente", "role_provinciaceliaquia")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    for nombre in ("Salta", "Jujuy"):
        ProfileTerritorialScope.objects.create(
            profile=profile, provincia=Provincia.objects.create(nombre=nombre)
        )

    data = _get(client, user).json()

    assert data["rol"] == "provincia"
    assert data["provincia"] is None


def test_coordinacion_antes_que_tecnico(client):
    user = _user(
        "ct_sesion",
        "view_expediente",
        "role_coordinadorceliaquia",
        "role_tecnicoceliaquia",
    )

    assert _get(client, user).json()["rol"] == "coordinacion"


def test_los_enums_fijados_en_settings_coinciden_con_su_fuente():
    """settings no puede importar el vertical: este test evita que diverjan."""
    from django.conf import settings

    from celiaquia.models import ExpedienteCiudadano
    from celiaquia.scope import ROL_SESION_CHOICES

    overrides = settings.SPECTACULAR_SETTINGS["ENUM_NAME_OVERRIDES"]
    assert [tuple(c) for c in overrides["SesionRolEnum"]] == list(ROL_SESION_CHOICES)
    assert [tuple(c) for c in overrides["RolEnum"]] == list(
        ExpedienteCiudadano.ROLE_CHOICES
    )
