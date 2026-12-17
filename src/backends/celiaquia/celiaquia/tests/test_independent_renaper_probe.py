"""S6 independent HTTP boundary probes; S1/S3 territorial/finalized invariants."""

from datetime import date
from io import BytesIO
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
    Subsanacion,
    SubsanacionArchivo,
)

pytestmark = pytest.mark.django_db


def grant(user, code, model=User):
    p, _ = Permission.objects.get_or_create(
        codename=code,
        content_type=ContentType.objects.get_for_model(model),
        defaults={"name": code},
    )
    user.user_permissions.add(p)


@pytest.fixture
def env(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path / "media"
    prov = Provincia.objects.create(nombre="Scoped")
    other = Provincia.objects.create(nombre="Outside")
    user = User.objects.create_user(username="independent-prov")
    grant(user, "view_expediente", Expediente)
    grant(user, "role_provinciaceliaquia")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(profile=profile, provincia=prov)
    exp = Expediente.objects.create(
        usuario_provincia=user,
        estado=EstadoExpediente.objects.get_or_create(nombre="ASIGNADO")[0],
    )
    person = Ciudadano.objects.create(
        nombre="A",
        apellido="B",
        documento="99384933",
        fecha_nacimiento=date(1990, 1, 1),
        provincia=prov,
    )
    leg = ExpedienteCiudadano.objects.create(
        expediente=exp,
        ciudadano=person,
        estado=EstadoLegajo.objects.create(nombre="Probe"),
        revision_tecnico="SUBSANAR",
        estado_validacion_renaper=3,
        subsanacion_tipo="ANSES",
        subsanacion_motivo="Technical fallback",
        subsanacion_renaper_motivo="RENAPER request",
    )
    sub = Subsanacion.objects.create(legajo=leg, motivo_general="Technical request")
    SubsanacionArchivo.objects.create(
        subsanacion=sub, archivo="prior-evidence.pdf", origen="NACION"
    )
    client = APIClient()
    client.force_login(user)
    return client, user, leg, sub, other


def url(leg, route):
    if route == "v2":
        return reverse("celiaquia-legajo-responder-renaper", args=[leg.pk])
    return reverse("respuesta_subsanacion_renaper", args=[leg.expediente_id, leg.pk])


def snap(leg):
    return (
        ExpedienteCiudadano.objects.filter(pk=leg.pk).values().get(),
        list(leg.subsanaciones.values()),
        list(SubsanacionArchivo.objects.filter(subsanacion__legajo=leg).values()),
    )


def real_pdf():
    from pypdf import PdfWriter

    out = BytesIO()
    pdf = PdfWriter()
    pdf.add_blank_page(width=200, height=200)
    pdf.write(out)
    return SimpleUploadedFile(
        "evidence.pdf", out.getvalue(), content_type="application/pdf"
    )


@pytest.mark.parametrize("route", ["v1", "v2"])
@pytest.mark.parametrize(
    "mode",
    ["no-role", "cross-province", "mixed-cross", "finalized", "empty", "invalid-file"],
)
def test_rejection_no_mutation(env, route, mode):
    client, user, leg, sub, other = env
    if mode == "no-role":
        user.user_permissions.clear()
        grant(user, "view_expediente", Expediente)
        grant(user, "role_coordinadorceliaquia")
    if mode in ("cross-province", "mixed-cross"):
        ProfileTerritorialScope.objects.filter(profile__user=user).update(
            provincia=other
        )
        if mode == "mixed-cross":
            grant(user, "role_coordinadorceliaquia")
            grant(user, "role_tecnicoceliaquia")
    if mode == "finalized":
        exp = leg.expediente
        exp.estado = EstadoExpediente.objects.get_or_create(nombre="FINALIZADO")[0]
        exp.save()
    before = snap(leg)
    body = {"comentario": "Scoped response"}
    if mode == "empty":
        body["comentario"] = "   "
    if mode == "invalid-file":
        body["archivo"] = SimpleUploadedFile(
            "evil.exe", b"bad", content_type="application/octet-stream"
        )
    resp = client.post(url(leg, route), body, format="multipart")
    assert resp.status_code in (400, 403, 404), (
        mode,
        route,
        resp.status_code,
        resp.content,
    )
    assert snap(leg) == before


@pytest.mark.parametrize("route", ["v1", "v2"])
@pytest.mark.parametrize("attachment", [False, True])
def test_accepted_preserves_technical_evidence_and_history(env, route, attachment):
    client, user, leg, sub, _ = env
    before = snap(leg)
    body = {"comentario": "  Independent answer  "}
    if attachment:
        body["archivo"] = real_pdf()
    resp = client.post(url(leg, route), body, format="multipart")
    assert resp.status_code == 200, resp.content
    leg.refresh_from_db()
    assert leg.subsanacion_renaper_comentario == "Independent answer"
    assert leg.revision_tecnico == "SUBSANAR"
    assert leg.estado_validacion_renaper == 3
    after = snap(leg)
    assert after[1:] == before[1:]
    for field in (
        "archivo1",
        "archivo2",
        "archivo3",
        "subsanacion_tipo",
        "subsanacion_motivo",
        "subsanacion_renaper_motivo",
        "subsanacion_enviada_en",
    ):
        assert after[0][field] == before[0][field]
    if attachment:
        from pypdf import PdfReader

        assert len(PdfReader(leg.subsanacion_renaper_archivo.open()).pages) == 1
    else:
        assert not leg.subsanacion_renaper_archivo


@pytest.mark.parametrize("route", ["v1", "v2"])
def test_renaper_only_completes_review(env, route):
    client, _, leg, sub, _ = env
    sub.delete()
    resp = client.post(
        url(leg, route), {"comentario": "Only RENAPER"}, format="multipart"
    )
    assert resp.status_code == 200, resp.content
    leg.refresh_from_db()
    assert leg.revision_tecnico == "SUBSANADO"


def test_private_detail_not_list(env):
    client, _, leg, _, _ = env
    detail = client.get(reverse("celiaquia-legajo-detail", args=[leg.pk]))
    assert detail.status_code == 200
    data = detail.json()
    assert data["subsanacion_tecnica_motivo"] == "Technical request"
    assert data["subsanacion_renaper_motivo"] == "RENAPER request"
    assert data["puede_responder_subsanacion_renaper"] is True
    listing = client.get(reverse("celiaquia-legajo-list"))
    assert listing.status_code == 200
    rows = listing.json()
    rows = rows.get("results", rows) if isinstance(rows, dict) else rows
    row = next(row for row in rows if row["id"] == leg.pk)
    for field in (
        "subsanacion_tecnica_motivo",
        "subsanacion_renaper_motivo",
        "subsanacion_renaper_comentario",
        "subsanacion_renaper_archivo",
        "puede_responder_subsanacion_renaper",
        "tiene_subsanacion_tecnica_activa",
    ):
        assert field not in row


def test_finalized_detail_does_not_offer_renaper_write(env):
    client, _, leg, _, _ = env
    exp = leg.expediente
    exp.estado = EstadoExpediente.objects.get_or_create(nombre="FINALIZADO")[0]
    exp.save()
    resp = client.get(reverse("celiaquia-legajo-detail", args=[leg.pk]))
    assert resp.status_code == 200
    assert resp.json()["puede_responder_subsanacion_renaper"] is False
