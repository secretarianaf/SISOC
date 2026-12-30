import pytest
from django.urls import reverse
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.serializers import serialize
from celiaquia.tests.test_api_escrituras import (
    territorio,
    _provincial,
    _tecnico,
    _coordinador,
    _expediente_con_legajo,
)
from celiaquia.models import (
    AsignacionTecnico,
    EstadoExpediente,
    Expediente,
    ExpedienteCiudadano,
    ExpedienteEstadoHistorial,
    HistorialComentarios,
    RegistroErroneo,
    Subsanacion,
    SubsanacionArchivo,
    SubsanacionRespuesta,
)
from ciudadanos.models import Ciudadano

pytestmark = pytest.mark.django_db


def fingerprint():
    return tuple(
        serialize("json", getattr(model, "all_objects", model.objects).order_by("pk"))
        for model in (
            Expediente,
            ExpedienteCiudadano,
            ExpedienteEstadoHistorial,
            Ciudadano,
            HistorialComentarios,
            RegistroErroneo,
            Subsanacion,
            SubsanacionArchivo,
            SubsanacionRespuesta,
        )
    )


@pytest.mark.parametrize("role", ["provincia", "tecnico"])
@pytest.mark.parametrize(
    "route, legajo_route",
    [
        ("legajo_revisar", True),
        ("legajo_subsanar", True),
        ("legajo_validar_renaper", True),
        ("legajo_editar", True),
        ("legajo_comentario_create", True),
        ("expediente_import", False),
        ("expediente_confirm", False),
        ("expediente_cruce_cuit", False),
        ("registros_erroneos_reprocesar", False),
    ],
)
def test_finalized_native_mutations_are_inert(
    client, territorio, role, route, legajo_route
):
    owner = _provincial("probe-owner", territorio[0])
    tec = _tecnico("probe-tec")
    exp, leg = _expediente_con_legajo(
        owner, territorio, "32000101", "probe", estado="FINALIZADO"
    )
    AsignacionTecnico.objects.create(expediente=exp, tecnico=tec)
    client.force_login(owner if role == "provincia" else tec)
    url = reverse(route, args=[exp.pk, leg.pk] if legajo_route else [exp.pk])
    # Prime session before measuring all persisted business data.
    client.get(reverse("celiaquia-expediente-detail", args=[exp.pk]))
    before = fingerprint()
    response = client.post(
        url, {"comentario": "Cambio prohibido", "estado": "1", "nombre": "Cambio"}
    )
    assert response.status_code == 403, (
        route,
        response.status_code,
        response.content[:300],
    )
    assert fingerprint() == before


@pytest.mark.parametrize("route", ["celiaquia-expediente-detail", "expediente_detail"])
def test_nonassigned_tecnico_cannot_read_finalized(client, territorio, route):
    owner = _provincial("probe-owner", territorio[0])
    tec = _tecnico("probe-nonscope")
    exp, _ = _expediente_con_legajo(
        owner, territorio, "32000104", "probe", estado="FINALIZADO"
    )
    client.force_login(tec)
    response = client.get(reverse(route, args=[exp.pk]))
    assert response.status_code == 404


@pytest.mark.parametrize("state", ["CRUCE_FINALIZADO", "FINALIZADO"])
@pytest.mark.parametrize("route", ["celiaquia-expediente-nomina-sintys"])
def test_preserve_read_endpoints(client, territorio, state, route):
    owner = _provincial("probe-owner", territorio[0])
    tec = _tecnico("probe-tec")
    exp, _ = _expediente_con_legajo(
        owner, territorio, "32000105", "probe", estado=state
    )
    AsignacionTecnico.objects.create(expediente=exp, tecnico=tec)
    client.force_login(tec)
    response = client.get(reverse(route, args=[exp.pk]))
    assert response.status_code == 200, (
        response.status_code,
        getattr(response, "content", b"")[:200],
    )


@pytest.mark.parametrize("stale", [False, True])
def test_service_coordinator_cruce_guard_uses_fresh_state(territorio, stale):
    from django.core.exceptions import ValidationError
    from celiaquia.services.cruce_service import CruceService

    owner = _provincial("probe-owner", territorio[0])
    coord = _coordinador("probe-coord")
    exp, _ = _expediente_con_legajo(
        owner,
        territorio,
        "32000106",
        "probe",
        estado="CRUCE_FINALIZADO" if stale else "FINALIZADO",
    )
    final, _ = EstadoExpediente.objects.get_or_create(nombre="FINALIZADO")
    if stale:
        Expediente.objects.filter(pk=exp.pk).update(estado=final)
    before = fingerprint()
    with pytest.raises(ValidationError) as error:
        CruceService.procesar_cruce_por_cuit(
            exp, SimpleUploadedFile("cruce.xlsx", b"not read"), coord
        )
    assert error.value.messages == [
        "Reabrí el expediente antes de reprocesar el cruce."
    ]
    assert fingerprint() == before
