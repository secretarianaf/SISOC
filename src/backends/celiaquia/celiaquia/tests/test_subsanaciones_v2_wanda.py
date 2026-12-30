"""REST parity for independent technical and RENAPER subsanation responses."""

from datetime import date

import pytest
from django.contrib.auth.models import Permission, User
from django.contrib.contenttypes.models import ContentType
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from rest_framework.test import APIClient

from ciudadanos.models import Ciudadano
from core.models import Provincia
from users.models import Profile, ProfileTerritorialScope
from celiaquia.models import (
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    RevisionTecnico,
    Subsanacion,
)

pytestmark = pytest.mark.django_db


def _grant(user, codename, model=User, name=None):
    content_type = ContentType.objects.get_for_model(model)
    permission, _ = Permission.objects.get_or_create(
        codename=codename,
        content_type=content_type,
        defaults={"name": name or codename},
    )
    user.user_permissions.add(permission)


@pytest.fixture
def legajo_renaper():
    provincia = Provincia.objects.create(nombre="Provincia RENAPER")
    estado_exp = EstadoExpediente.objects.get_or_create(nombre="ASIGNADO")[0]
    estado_legajo = EstadoLegajo.objects.create(nombre="RENAPER_PENDIENTE")
    coordinador = User.objects.create_user(username="coord-renaper", password="pass")
    _grant(coordinador, "view_expediente", model=Expediente)
    _grant(coordinador, "role_coordinadorceliaquia", name="Coordinador Celiaquia")
    expediente = Expediente.objects.create(
        usuario_provincia=coordinador, estado=estado_exp
    )
    ciudadano = Ciudadano.objects.create(
        apellido="Acosta",
        nombre="Mariela",
        documento="77000222",
        fecha_nacimiento=date(1990, 1, 1),
        provincia=provincia,
    )
    legajo = ExpedienteCiudadano.objects.create(
        expediente=expediente,
        ciudadano=ciudadano,
        estado=estado_legajo,
        revision_tecnico=RevisionTecnico.SUBSANAR,
        estado_validacion_renaper=3,
        subsanacion_tipo="RENAPER",
        subsanacion_motivo="El documento requiere corrección.",
        subsanacion_renaper_motivo="El documento requiere corrección.",
    )
    Subsanacion.objects.create(
        legajo=legajo, motivo_general="Motivo técnico independiente."
    )
    provincial = User.objects.create_user(username="prov-renaper", password="pass")
    _grant(provincial, "view_expediente", model=Expediente)
    _grant(provincial, "role_provinciaceliaquia", name="Provincia Celiaquia")
    profile, _ = Profile.objects.get_or_create(user=provincial)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    return provincial, legajo


def _url_responder(legajo):
    return reverse("celiaquia-legajo-responder-renaper", args=[legajo.pk])


def _pdf(name="respuesta.pdf"):
    return SimpleUploadedFile(name, b"%PDF-1.4 test", content_type="application/pdf")


def test_api_responde_renaper_sin_cerrar_una_subsanacion_tecnica_activa(
    legajo_renaper,
):
    usuario, legajo = legajo_renaper
    client = APIClient()
    client.force_login(usuario)

    response = client.post(
        _url_responder(legajo),
        {"comentario": "Respuesta independiente RENAPER", "archivo": _pdf()},
        format="multipart",
    )

    assert response.status_code == 200
    assert response.json() == {
        "detalle": "Respuesta a la subsanación de RENAPER enviada correctamente."
    }
    legajo.refresh_from_db()
    assert legajo.subsanacion_renaper_comentario == "Respuesta independiente RENAPER"
    assert legajo.subsanacion_renaper_archivo.name.endswith("respuesta.pdf")
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANAR


def test_api_respuesta_renaper_rechaza_comentario_vacio_sin_mutar(legajo_renaper):
    usuario, legajo = legajo_renaper
    client = APIClient()
    client.force_login(usuario)

    response = client.post(
        _url_responder(legajo), {"comentario": "  "}, format="multipart"
    )

    assert response.status_code == 400
    legajo.refresh_from_db()
    assert legajo.subsanacion_renaper_comentario in (None, "")
    assert not legajo.subsanacion_renaper_archivo


def test_api_detalle_expone_motivo_renaper_atribuido_y_guard_de_respuesta(
    legajo_renaper,
):
    usuario, legajo = legajo_renaper
    # El texto técnico queda como fallback solo si el ciclo está atribuido a RENAPER.
    legajo.subsanacion_renaper_motivo = ""
    legajo.save(update_fields=["subsanacion_renaper_motivo"])
    client = APIClient()
    client.force_login(usuario)

    response = client.get(reverse("celiaquia-legajo-detail", args=[legajo.pk]))

    assert response.status_code == 200
    assert response.json()["subsanacion_renaper_motivo"] == (
        "El documento requiere corrección."
    )
    assert response.json()["subsanacion_tecnica_motivo"] == (
        "Motivo técnico independiente."
    )
    assert response.json()["puede_responder_subsanacion_renaper"] is True
    assert response.json()["tiene_subsanacion_tecnica_activa"] is True


def test_api_detalle_no_atribuye_motivo_tecnico_a_renaper(legajo_renaper):
    usuario, legajo = legajo_renaper
    legajo.subsanacion_tipo = "ANSES"
    legajo.subsanacion_renaper_motivo = ""
    legajo.save(update_fields=["subsanacion_tipo", "subsanacion_renaper_motivo"])
    client = APIClient()
    client.force_login(usuario)

    response = client.get(reverse("celiaquia-legajo-detail", args=[legajo.pk]))

    assert response.status_code == 200
    assert response.json()["subsanacion_renaper_motivo"] is None
    assert response.json()["puede_responder_subsanacion_renaper"] is True


def test_api_detalle_identifica_pedido_renaper_sin_pedido_tecnico(legajo_renaper):
    usuario, legajo = legajo_renaper
    legajo.subsanaciones.all().delete()
    client = APIClient()
    client.force_login(usuario)

    response = client.get(reverse("celiaquia-legajo-detail", args=[legajo.pk]))

    assert response.status_code == 200
    assert response.json()["tiene_subsanacion_tecnica_activa"] is False
