from datetime import timedelta
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.utils import timezone
from celiaquia.models import (
    Subsanacion,
    SubsanacionObservacion,
    SubsanacionArchivo,
    RevisionTecnico,
)
from celiaquia.tests.test_api_escrituras import (
    _provincial,
    _expediente_con_legajo,
    territorio,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def case(client, territorio, settings):
    settings.REACT_VERTICALES_ACTIVAS = ()
    user = _provincial("probe_s6", territorio[0])
    exp, legajo = _expediente_con_legajo(
        user, territorio, "30444444", "PROBE", estado="ASIGNADO"
    )
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.estado_validacion_renaper = 3
    legajo.archivo2 = "existing/dni.pdf"
    legajo.archivo3 = "existing/salud.pdf"
    legajo.subsanacion_motivo = "Motivo técnico independiente"
    if hasattr(legajo, "subsanacion_renaper_motivo"):
        legajo.subsanacion_renaper_motivo = "Motivo RENAPER independiente"
    legajo.save()
    request = Subsanacion.objects.create(
        legajo=legajo, motivo_general="Motivo técnico independiente"
    )
    client.force_login(user)
    return exp, legajo, request


def snapshot(legajo):
    return (
        type(legajo).objects.filter(pk=legajo.pk).values().get(),
        list(Subsanacion.objects.filter(legajo=legajo).values()),
        list(SubsanacionArchivo.objects.filter(subsanacion__legajo=legajo).values()),
    )


def renaper_url(exp, legajo):
    return reverse("respuesta_subsanacion_renaper", args=[exp.pk, legajo.pk])


def technical_url(exp, legajo, api):
    return (
        reverse("celiaquia-legajo-responder-subsanacion", args=[legajo.pk])
        if api
        else reverse("subsanacion_responder", args=[exp.pk, legajo.pk])
    )


@pytest.mark.parametrize("api", [False, True])
@pytest.mark.parametrize("first", ["renaper", "technical"])
def test_independent_roundtrip(client, case, api, first):
    exp, legajo, request = case

    def renaper():
        result = client.post(
            renaper_url(exp, legajo), {"comentario": "Respuesta de identidad"}
        )
        assert result.status_code == 200 and result.json()["success"] is True

    def technical():
        result = client.post(
            technical_url(exp, legajo, api),
            {
                "archivos": [
                    SimpleUploadedFile(
                        "resp.pdf", b"new", content_type="application/pdf"
                    )
                ]
            },
        )
        assert result.status_code == 200, result.content
        assert (
            client.post(
                reverse("celiaquia-legajo-confirmar-subsanacion", args=[legajo.pk])
            ).status_code
            == 200
        )

    (renaper if first == "renaper" else technical)()
    legajo.refresh_from_db()
    request.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANAR
    if first == "renaper":
        assert request.estado == "PENDIENTE" and request.archivos.count() == 0
    else:
        assert not legajo.subsanacion_renaper_comentario
    (technical if first == "renaper" else renaper)()
    legajo.refresh_from_db()
    request.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANADO
    assert legajo.subsanacion_renaper_comentario == "Respuesta de identidad"
    assert request.estado == "RESPONDIDA" and request.archivos.count() == 1
    assert request.motivo_general == "Motivo técnico independiente"
    assert legajo.archivo2.name == "existing/dni.pdf"


@pytest.mark.parametrize("api", [False, True])
def test_historic_request_cannot_be_answered_as_current(client, case, api):
    exp, legajo, request = case
    request.estado = "RESPONDIDA"
    request.save()
    legajo.subsanacion_enviada_en = timezone.now() + timedelta(seconds=1)
    legajo.save()
    before = snapshot(legajo)
    response = client.post(
        technical_url(exp, legajo, api),
        {
            "archivos": [
                SimpleUploadedFile("resp.pdf", b"new", content_type="application/pdf")
            ]
        },
    )
    assert response.status_code == 400, response.content
    assert snapshot(legajo) == before
    response = client.post(renaper_url(exp, legajo), {"comentario": "Solo identidad"})
    assert response.status_code == 200 and response.json()["success"]
    legajo.refresh_from_db()
    request.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANADO
    assert request.archivos.count() == 0 and request.estado == "RESPONDIDA"


@pytest.mark.parametrize(
    "invalid",
    [
        "empty_renaper",
        "bad_renaper_file",
        "foreign_observation_native",
        "foreign_observation_api",
    ],
)
def test_invalid_response_preserves_all_evidence(client, case, invalid):
    exp, legajo, request = case
    other = Subsanacion.objects.create(legajo=legajo, motivo_general="Old request")
    # Keep foreign observation attached to older request, not the latest one.
    Subsanacion.objects.filter(pk=other.pk).update(
        solicitada_en=request.solicitada_en - timedelta(days=1)
    )
    observation = SubsanacionObservacion.objects.create(
        subsanacion=other, tipo="DOCUMENTACION", detalle="No es el pedido vigente"
    )
    before = snapshot(legajo)
    if invalid == "empty_renaper":
        response = client.post(renaper_url(exp, legajo), {"comentario": "   "})
    elif invalid == "bad_renaper_file":
        response = client.post(
            renaper_url(exp, legajo),
            {
                "comentario": "No guardar",
                "archivo": SimpleUploadedFile("mal.exe", b"bad"),
            },
        )
    else:
        response = client.post(
            technical_url(exp, legajo, invalid.endswith("api")),
            {
                "observacion_id": observation.pk,
                "archivos": [
                    SimpleUploadedFile(
                        "resp.pdf", b"new", content_type="application/pdf"
                    )
                ],
            },
        )
    assert response.status_code == 400, response.content
    assert snapshot(legajo) == before
    detail = client.get(reverse("expediente_detail", args=[exp.pk]))
    assert detail.status_code == 200
    assert "Motivo técnico independiente" in detail.content.decode()
    assert "Motivo RENAPER independiente" in detail.content.decode()
