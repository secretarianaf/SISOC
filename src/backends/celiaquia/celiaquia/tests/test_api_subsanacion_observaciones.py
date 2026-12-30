"""v2 API: each observation of the active technical subsanacion is exposed.

The Provincia needs the individual observations (organism + detail) to read
them as a list and to pick which one an uploaded file answers.
"""

from datetime import date

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from rest_framework.test import APIClient

from celiaquia.models import (
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    RevisionTecnico,
    Subsanacion,
    SubsanacionArchivo,
    SubsanacionEstado,
    SubsanacionObservacion,
)
from celiaquia.tests.test_api import _provincial
from ciudadanos.models import Ciudadano
from core.models import Provincia

pytestmark = pytest.mark.django_db


@pytest.fixture
def escenario():
    provincia = Provincia.objects.create(nombre="Salta Obs API")
    owner = _provincial("prov-obs-api", provincia)
    estado_exp = EstadoExpediente.objects.get_or_create(nombre="ASIGNADO")[0]
    estado_legajo = EstadoLegajo.objects.get_or_create(nombre="DOCUMENTO_PENDIENTE")[0]
    expediente = Expediente.objects.create(usuario_provincia=owner, estado=estado_exp)

    def legajo(documento):
        ciudadano = Ciudadano.objects.create(
            apellido="Obs",
            nombre="Api",
            documento=documento,
            fecha_nacimiento=date(1990, 1, 1),
            provincia=provincia,
        )
        return ExpedienteCiudadano.objects.create(
            expediente=expediente,
            ciudadano=ciudadano,
            estado=estado_legajo,
            revision_tecnico=RevisionTecnico.SUBSANAR,
        )

    propio = legajo(91001)
    subsanacion = Subsanacion.objects.create(
        legajo=propio,
        estado=SubsanacionEstado.PENDIENTE,
        motivo_general="RENAPER: Documento ilegible | ANSES: Falta constancia",
        solicitada_por=owner,
    )
    renaper = SubsanacionObservacion.objects.create(
        subsanacion=subsanacion, tipo="RENAPER", detalle="Documento ilegible"
    )
    anses = SubsanacionObservacion.objects.create(
        subsanacion=subsanacion, tipo="ANSES", detalle="Falta constancia"
    )
    ajeno = legajo(91002)
    otra = Subsanacion.objects.create(
        legajo=ajeno, estado=SubsanacionEstado.PENDIENTE, solicitada_por=owner
    )
    obs_ajena = SubsanacionObservacion.objects.create(
        subsanacion=otra, tipo="ANSES", detalle="Otra"
    )
    client = APIClient()
    client.force_login(owner)
    return {
        "client": client,
        "legajo": propio,
        "subsanacion": subsanacion,
        "renaper": renaper,
        "anses": anses,
        "obs_ajena": obs_ajena,
    }


def test_el_detalle_expone_cada_observacion_activa_en_orden(escenario):
    response = escenario["client"].get(
        reverse("celiaquia-legajo-detail", args=[escenario["legajo"].pk])
    )

    assert response.status_code == 200
    assert response.json()["subsanacion_tecnica_observaciones"] == [
        {
            "id": escenario["renaper"].pk,
            "tipo": "RENAPER",
            "tipo_display": "RENAPER",
            "detalle": "Documento ilegible",
        },
        {
            "id": escenario["anses"].pk,
            "tipo": "ANSES",
            "tipo_display": "ANSES",
            "detalle": "Falta constancia",
        },
    ]


def test_el_detalle_sin_subsanacion_activa_devuelve_lista_vacia(escenario):
    Subsanacion.objects.filter(pk=escenario["subsanacion"].pk).delete()

    response = escenario["client"].get(
        reverse("celiaquia-legajo-detail", args=[escenario["legajo"].pk])
    )

    assert response.status_code == 200
    assert response.json()["subsanacion_tecnica_observaciones"] == []


def test_el_historial_incluye_las_observaciones(escenario):
    response = escenario["client"].get(
        reverse("celiaquia-legajo-subsanaciones", args=[escenario["legajo"].pk])
    )

    assert response.status_code == 200
    [item] = response.json()
    assert [
        (o["id"], o["tipo"], o["tipo_display"], o["detalle"])
        for o in item["observaciones"]
    ] == [
        (escenario["renaper"].pk, "RENAPER", "RENAPER", "Documento ilegible"),
        (escenario["anses"].pk, "ANSES", "ANSES", "Falta constancia"),
    ]


def _subir(escenario, observacion_id):
    return escenario["client"].post(
        reverse(
            "celiaquia-legajo-responder-subsanacion", args=[escenario["legajo"].pk]
        ),
        data={
            "archivos": SimpleUploadedFile(
                "resp.pdf", b"%PDF-1.4 x", content_type="application/pdf"
            ),
            "observacion_id": observacion_id,
        },
        format="multipart",
    )


def test_provincia_responde_a_una_observacion_del_detalle(escenario):
    response = _subir(escenario, escenario["anses"].pk)

    assert response.status_code == 200
    archivo = SubsanacionArchivo.objects.get(subsanacion=escenario["subsanacion"])
    assert archivo.observacion_id == escenario["anses"].pk


def test_una_observacion_de_otra_subsanacion_se_rechaza(escenario):
    response = _subir(escenario, escenario["obs_ajena"].pk)

    assert response.status_code == 400
    assert not SubsanacionArchivo.objects.exists()


def test_provincia_sigue_sin_acceso_a_motivo_preview(escenario):
    response = escenario["client"].get(
        reverse("celiaquia-legajo-motivo-preview", args=[escenario["legajo"].pk])
    )

    assert response.status_code == 403
