"""Alta con vista previa en la API y compatibilidad de borradores."""

import pytest
from django.urls import reverse

from celiaquia.models import EstadoLegajo, Expediente, RegistroErroneo
from celiaquia.tests.test_api_escrituras import _coordinador
from celiaquia.tests.test_canonical_expediente_form import _nomina, _upload

pytestmark = pytest.mark.django_db


def test_api_alta_excel_requiere_vista_previa_y_devuelve_expediente_procesado(
    client, settings, tmp_path
):
    settings.MEDIA_ROOT = tmp_path
    EstadoLegajo.objects.create(nombre="DOCUMENTO_PENDIENTE")
    actor = _coordinador("api_alta")
    client.force_login(actor)
    url = "/api/celiaquia/expedientes/alta-excel/"
    contenido = _nomina()

    assert (
        client.post(url, {"excel_masivo": _upload(content=contenido)}).status_code
        == 400
    )
    preview = client.post(
        reverse("celiaquia-expediente-preview-excel"),
        {"excel_masivo": _upload(content=contenido), "limit": 10},
    )
    assert preview.status_code == 200
    assert preview.json()["shown_rows"] == 1
    assert not Expediente.objects.exists()
    assert not any(path.is_file() for path in tmp_path.rglob("*"))

    respuesta = client.post(
        url,
        {
            "excel_masivo": _upload(content=contenido),
            "preview_token": preview.json()["preview_token"],
            "numero_expediente": "EX-ALTA",
        },
    )
    assert respuesta.status_code == 201
    data = respuesta.json()
    assert data["resultado"] == {
        "creados": 0,
        "errores": 1,
        "excluidos": 0,
        "excluidos_detalle": [],
    }
    expediente = Expediente.objects.get(pk=data["expediente"]["id"])
    assert expediente.estado.nombre == "EN_ESPERA"
    assert expediente.excel_masivo_cargado_por == actor
    assert expediente.excel_masivo_procesado_por == actor
    assert expediente.excel_masivo_cargado_en <= expediente.excel_masivo_procesado_en
    assert RegistroErroneo.objects.filter(expediente=expediente).count() == 1


def test_api_clientes_existentes_conservan_alta_y_reintento_de_borradores(
    client, settings, tmp_path
):
    settings.MEDIA_ROOT = tmp_path
    EstadoLegajo.objects.create(nombre="DOCUMENTO_PENDIENTE")
    actor = _coordinador("api_borrador")
    client.force_login(actor)
    url = reverse("celiaquia-expediente-list")
    metadata = client.post(url, {"numero_expediente": "EX-METADATOS"})
    assert metadata.status_code == 201
    borrador_sin_excel = Expediente.objects.get(pk=metadata.json()["id"])
    assert borrador_sin_excel.estado.nombre == "CREADO"
    assert not borrador_sin_excel.excel_masivo

    carga = client.post(url, {"excel_masivo": _upload(content=_nomina())})
    assert carga.status_code == 201
    borrador_con_excel = Expediente.objects.get(pk=carga.json()["id"])
    assert borrador_con_excel.estado.nombre == "CREADO"
    assert borrador_con_excel.excel_masivo_procesado_en is None

    retry = client.post(
        reverse("celiaquia-expediente-procesar", args=[borrador_con_excel.pk])
    )
    assert retry.status_code == 200
    borrador_con_excel.refresh_from_db()
    borrador_sin_excel.refresh_from_db()
    assert borrador_con_excel.estado.nombre == "EN_ESPERA"
    assert borrador_con_excel.excel_masivo_procesado_por == actor
    assert borrador_sin_excel.estado.nombre == "CREADO"
