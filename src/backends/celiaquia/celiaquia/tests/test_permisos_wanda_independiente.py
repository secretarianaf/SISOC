from io import BytesIO
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from openpyxl import Workbook
from celiaquia.models import (
    AsignacionTecnico,
    CupoMovimiento,
    Expediente,
    ExpedienteCiudadano,
    ExpedienteEstadoHistorial,
    ProvinciaCupo,
    RevisionTecnico,
)
from ciudadanos.models import Ciudadano
from core.models import Provincia, Municipio, Localidad
from celiaquia.tests.test_api_escrituras import (
    _coordinador,
    _tecnico,
    _provincial,
    _expediente_con_legajo,
    territorio,
)

pytestmark = pytest.mark.django_db


def _estado_persistido():
    return tuple(
        list(getattr(model, "all_objects", model.objects).order_by("pk").values())
        for model in (
            Expediente,
            ExpedienteEstadoHistorial,
            ExpedienteCiudadano,
            Ciudadano,
            AsignacionTecnico,
            ProvinciaCupo,
            CupoMovimiento,
        )
    )


@pytest.mark.parametrize("membership", ["inactive", "deleted", "none"])
@pytest.mark.parametrize("verb", ["get", "post"])
def test_own_assignment_required_native(client, territorio, membership, verb):
    owner = _provincial("owner", territorio[0])
    tech = _tecnico("tech")
    other = _tecnico("other")
    exp, leg = _expediente_con_legajo(
        owner, territorio, "20111111112", "ASSIGN", estado="ASIGNADO"
    )
    AsignacionTecnico.objects.create(expediente=exp, tecnico=other)
    if membership != "none":
        assignment = AsignacionTecnico.objects.create(
            expediente=exp, tecnico=tech, activa=membership != "inactive"
        )
        if membership == "deleted":
            assignment.delete(user=owner, cascade=False)
    client.force_login(tech)
    before = _estado_persistido()
    result = getattr(client, verb)(
        reverse("legajo_editar", args=[exp.pk, leg.pk]), {"apellido": "CHANGED"}
    )
    assert result.status_code in [403, 404], result.content
    assert _estado_persistido() == before


@pytest.mark.parametrize("verb", ["get", "post"])
def test_province_cannot_edit_other_territory_even_own_exp(client, territorio, verb):
    owner = _provincial("owner", territorio[0])
    p = Provincia.objects.create(nombre="Otro")
    m = Municipio.objects.create(nombre="Otro", provincia=p)
    l = Localidad.objects.create(nombre="Otra", municipio=m)
    exp, leg = _expediente_con_legajo(
        owner, (p, m, l), "20111111112", "CROSS", estado="EN_ESPERA"
    )
    client.force_login(owner)
    before = _estado_persistido()
    result = getattr(client, verb)(
        reverse("legajo_editar", args=[exp.pk, leg.pk]), {"apellido": "CHANGED"}
    )
    assert result.status_code in [403, 404], result.content
    assert _estado_persistido() == before


@pytest.mark.parametrize("surface", ["native", "api"])
@pytest.mark.parametrize(
    "role,estado,allowed",
    [
        ("coordinacion", "ASIGNADO", True),
        ("tecnico", "ASIGNADO", True),
        ("unassigned", "ASIGNADO", False),
        ("inactive", "ASIGNADO", False),
        ("deleted", "ASIGNADO", False),
        ("provincia", "ASIGNADO", False),
        ("coordinacion", "FINALIZADO", False),
        ("coordinacion", "CREADO", False),
    ],
)
def test_real_excel_permissions(client, territorio, surface, role, estado, allowed):
    owner = _provincial("owner", territorio[0])
    coord = _coordinador("coord")
    tech = _tecnico("tech")
    other = _tecnico("other")
    exp, leg = _expediente_con_legajo(
        owner, territorio, "20111111112", "CROSSING", estado=estado
    )
    leg.revision_tecnico = RevisionTecnico.APROBADO
    leg.save()
    ProvinciaCupo.objects.create(provincia=territorio[0], total_asignado=10)
    AsignacionTecnico.objects.create(expediente=exp, tecnico=other)
    if role in ["tecnico", "inactive", "deleted"]:
        assignment = AsignacionTecnico.objects.create(
            expediente=exp, tecnico=tech, activa=role != "inactive"
        )
        if role == "deleted":
            assignment.delete(user=coord, cascade=False)
    user = coord if role == "coordinacion" else owner if role == "provincia" else tech
    book = Workbook()
    book.active.append(["numero_cuil"])
    book.active.append(["20111111112"])
    buffer = BytesIO()
    book.save(buffer)
    client.force_login(user)
    before = _estado_persistido()
    url = reverse(
        (
            "expediente_subir_cruce"
            if surface == "native"
            else "celiaquia-expediente-cruce"
        ),
        args=[exp.pk],
    )
    result = client.post(
        url,
        {
            "archivo": SimpleUploadedFile(
                "cruce.xlsx",
                buffer.getvalue(),
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    if allowed:
        assert result.status_code == 200, result.content
        exp.refresh_from_db()
        assert exp.estado.nombre == "CRUCE_FINALIZADO"
        assert exp.cruce_excel
        leg.refresh_from_db()
        assert leg.resultado_sintys == "MATCH"
    else:
        assert result.status_code in [400, 403, 404], result.content
        assert _estado_persistido() == before
