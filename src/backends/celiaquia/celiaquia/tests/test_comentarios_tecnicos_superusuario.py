"""Comentarios técnicos con la misma precedencia de rol que la sesión (#3004, S3).

La sesión (`scope.rol_celiaquia`) pone al superusuario antes que al perfil
territorial: lo muestra como Coordinación. La guarda de comentarios tiene que
coincidir; si no, el front ofrece la acción y el servidor responde
"Permiso denegado.". Un usuario no superusuario con perfil territorial sigue
siendo Provincia y no accede a los comentarios internos.
"""

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse

from celiaquia.models import HistorialComentarios
from celiaquia.tests.test_api import (  # noqa: F401  (fixtures y helpers compartidos)
    _coordinador,
    _expediente_con_legajo,
    _provincial,
    territorio,
)
from users.models import Profile

pytestmark = pytest.mark.django_db

User = get_user_model()


def _superusuario_con_perfil_provincial(username):
    user = User.objects.create_superuser(username, f"{username}@example.org", "pass")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    return user


def _legajo_asignado(territorio, sufijo):  # noqa: F811
    owner = _provincial(f"prov_su_{sufijo}", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, f"4000020{sufijo}", f"SU{sufijo}", estado="ASIGNADO"
    )
    return legajo


def _crear(client, legajo):
    return client.post(
        reverse("celiaquia-legajo-crear-comentario-tecnico", kwargs={"pk": legajo.pk}),
        {
            "tipo_documento": "ANSES",
            "tiene_observaciones": "SI",
            "observacion_codigo": "ANSES_REGISTRA_OBRA_SOCIAL",
        },
        content_type="application/json",
    )


def test_superusuario_con_perfil_provincial_comenta_como_coordinacion(
    client, territorio  # noqa: F811
):
    legajo = _legajo_asignado(territorio, "1")
    admin = _superusuario_con_perfil_provincial("admin_prov_ct")
    client.force_login(admin)

    sesion = client.get(reverse("celiaquia-sesion"))
    catalogo = client.get(reverse("celiaquia-legajo-catalogo-comentarios-tecnicos"))
    alta = _crear(client, legajo)

    assert sesion.json()["rol"] == "coordinacion"
    assert catalogo.status_code == 200
    assert {fila["tipo"] for fila in catalogo.json()} == {
        "RENAPER",
        "ANSES",
        "CONDICION_DIAGNOSTICA",
    }
    assert alta.status_code == 201
    comentario = HistorialComentarios.objects.get(legajo=legajo)
    assert comentario.observacion_codigo == "ANSES_REGISTRA_OBRA_SOCIAL"
    assert comentario.es_interno is True


def test_coordinador_comenta_y_ve_el_catalogo(client, territorio):  # noqa: F811
    legajo = _legajo_asignado(territorio, "2")
    client.force_login(_coordinador("coord_su_ct"))

    catalogo = client.get(reverse("celiaquia-legajo-catalogo-comentarios-tecnicos"))

    assert catalogo.status_code == 200
    assert _crear(client, legajo).status_code == 201


def test_coordinador_con_perfil_provincial_sigue_sin_comentarios(
    client, territorio  # noqa: F811
):
    legajo = _legajo_asignado(territorio, "3")
    user = _coordinador("coord_prov_ct")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    client.force_login(user)

    assert client.get(reverse("celiaquia-sesion")).json()["rol"] == "provincia"
    assert (
        client.get(
            reverse("celiaquia-legajo-catalogo-comentarios-tecnicos")
        ).status_code
        == 403
    )
    # The territorial scope hides the legajo (404) before the comment guard (403).
    assert _crear(client, legajo).status_code in (403, 404)
    assert not HistorialComentarios.objects.filter(legajo=legajo).exists()
