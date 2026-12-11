"""N2.1: la revision de Nacion empieza cuando el expediente tiene un tecnico asignado.

Antes de ASIGNADO (EN_ESPERA, CONFIRMACION_DE_ENVIO, RECEPCIONADO) el servidor
rechaza aprobar, rechazar, pedir subsanacion, validar RENAPER y comentar. Desde
ASIGNADO en adelante se sigue pudiendo, igual que antes.
"""

from unittest.mock import patch

import pytest
from django.urls import reverse

from celiaquia.models import RevisionTecnico
from celiaquia.tests.test_api_escrituras import (
    _coordinador,
    _expediente_con_legajo,
    _provincial,
    territorio,  # noqa: F401  # pylint: disable=unused-import
)

pytestmark = pytest.mark.django_db

MENSAJE = "La revisión empieza cuando el expediente tiene un técnico asignado."
ANTES_DE_ASIGNADO = ["EN_ESPERA", "CONFIRMACION_DE_ENVIO", "RECEPCIONADO"]


def _legajo(territorio, estado, sufijo):  # pylint: disable=redefined-outer-name
    owner = _provincial(f"prov_{sufijo}", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, f"30{abs(hash(sufijo)) % 10**6:06d}", sufijo, estado=estado
    )
    return legajo


def _detalle(response):
    return str(response.json())


@pytest.mark.parametrize("estado", ANTES_DE_ASIGNADO)
@pytest.mark.parametrize("accion", ["APROBAR", "RECHAZAR", "SUBSANAR"])
def test_no_se_revisa_antes_de_asignado(
    client, territorio, estado, accion
):  # pylint: disable=redefined-outer-name
    legajo = _legajo(territorio, estado, f"R{estado[:3]}{accion[:3]}")
    client.force_login(_coordinador(f"coord_{estado}_{accion}"))

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": accion, "motivo": "Falta el dorso del DNI"},
        content_type="application/json",
    )

    legajo.refresh_from_db()
    assert response.status_code == 400
    assert MENSAJE in _detalle(response)
    assert legajo.revision_tecnico == RevisionTecnico.PENDIENTE


@pytest.mark.parametrize("estado", ["ASIGNADO", "PROCESO_DE_CRUCE", "CRUCE_FINALIZADO"])
def test_se_revisa_desde_asignado(
    client, territorio, estado
):  # pylint: disable=redefined-outer-name
    legajo = _legajo(territorio, estado, f"OK{estado[:5]}")
    client.force_login(_coordinador(f"coord_ok_{estado}"))

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "APROBAR"},
        content_type="application/json",
    )

    legajo.refresh_from_db()
    assert response.status_code == 200
    assert legajo.revision_tecnico == RevisionTecnico.APROBADO


def test_no_se_pide_subsanacion_antes_de_asignado(
    client, territorio
):  # pylint: disable=redefined-outer-name
    legajo = _legajo(territorio, "RECEPCIONADO", "SUBREC")
    client.force_login(_coordinador("coord_sub_rec"))

    response = client.post(
        reverse("celiaquia-legajo-solicitar-subsanacion", kwargs={"pk": legajo.pk}),
        {"motivo": "Falta el dorso del DNI"},
        content_type="application/json",
    )

    legajo.refresh_from_db()
    assert response.status_code == 400
    assert MENSAJE in _detalle(response)
    assert legajo.revision_tecnico == RevisionTecnico.PENDIENTE


def test_no_se_valida_renaper_antes_de_asignado(
    client, territorio
):  # pylint: disable=redefined-outer-name
    legajo = _legajo(territorio, "EN_ESPERA", "RENESP")
    client.force_login(_coordinador("coord_ren_esp"))

    with patch(
        "celiaquia.services.validacion_renaper_service.impl.consultar_datos_renaper"
    ) as renaper:
        consulta = client.post(
            reverse("celiaquia-legajo-validar-renaper", kwargs={"pk": legajo.pk})
        )
    guardado = client.post(
        reverse(
            "celiaquia-legajo-guardar-validacion-renaper", kwargs={"pk": legajo.pk}
        ),
        {"estado": "1"},
    )

    legajo.refresh_from_db()
    assert not renaper.called
    assert consulta.status_code == 400
    assert MENSAJE in _detalle(consulta)
    assert guardado.status_code == 400
    assert MENSAJE in _detalle(guardado)
    assert legajo.estado_validacion_renaper != 1


def test_no_se_comenta_antes_de_asignado(
    client, territorio
):  # pylint: disable=redefined-outer-name
    legajo = _legajo(territorio, "CONFIRMACION_DE_ENVIO", "COMCON")
    client.force_login(_coordinador("coord_com_con"))

    response = client.post(
        reverse("celiaquia-legajo-crear-comentario-tecnico", kwargs={"pk": legajo.pk}),
        {"tipo_documento": "DNI", "tiene_observaciones": "NO"},
    )

    assert response.status_code == 400
    assert MENSAJE in _detalle(response)
    assert not legajo.historial_comentarios.exists()


@pytest.mark.parametrize("estado", ANTES_DE_ASIGNADO)
def test_la_ruta_vieja_de_subsanar_respeta_el_estado(
    client, territorio, estado
):  # pylint: disable=redefined-outer-name
    legajo = _legajo(territorio, estado, f"LSUB{estado[:4]}")
    client.force_login(_coordinador(f"coord_lsub_{estado}"))

    response = client.post(
        reverse("legajo_subsanar", args=[legajo.expediente_id, legajo.pk]),
        {"comentario": "Falta el dorso del DNI"},
    )

    legajo.refresh_from_db()
    assert response.status_code == 400
    assert response.json()["message"] == MENSAJE
    assert legajo.revision_tecnico == RevisionTecnico.PENDIENTE


def test_la_ruta_vieja_de_subsanar_funciona_desde_asignado(
    client, territorio
):  # pylint: disable=redefined-outer-name
    legajo = _legajo(territorio, "ASIGNADO", "LSUBASIG")
    client.force_login(_coordinador("coord_lsub_asig"))

    response = client.post(
        reverse("legajo_subsanar", args=[legajo.expediente_id, legajo.pk]),
        {"comentario": "Falta el dorso del DNI"},
    )

    legajo.refresh_from_db()
    assert response.status_code == 200
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANAR
