"""Previsualización del PDF consolidado durante la revisión (issue #2728, punto 2)."""

from io import BytesIO

import pytest
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from pypdf import PdfReader, PdfWriter

from config import celery as celery_config
from rendicioncuentasmensual import services_pdf_descarga as servicio
from rendicioncuentasmensual.models import (
    DocumentacionAdjunta,
    RendicionCuentaMensual,
)
from rendicioncuentasmensual.services import (
    RendicionCuentaMensualService,
    RendicionProcesoService,
)

pytestmark = pytest.mark.django_db

TERRITORIAL = RendicionCuentaMensual.ETAPA_REVISION_DOCUMENTACION
PARA_CARGA = RendicionCuentaMensual.ETAPA_REVISION_AUDITORIA
PREVISUALIZACION = RendicionCuentaMensualService.PDF_MODO_PREVISUALIZACION
FINAL = RendicionCuentaMensualService.PDF_MODO_FINAL


def _pdf_bytes():
    writer = PdfWriter()
    writer.add_blank_page(width=72, height=72)
    buffer = BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


@pytest.fixture(name="media", autouse=True)
def media_fixture(settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    return tmp_path


@pytest.fixture(name="send_task")
def send_task_fixture(mocker):
    return mocker.patch.object(celery_config.app, "send_task")


def _rendicion(etapa=TERRITORIAL, subestado=RendicionCuentaMensual.SUBESTADO_EN_CURSO):
    return RendicionCuentaMensual.objects.create(
        mes=6,
        anio=2026,
        estado=RendicionCuentaMensual.ESTADO_REVISION,
        etapa_proceso=etapa,
        subestado_proceso=subestado,
    )


def _documento(rendicion, *, estado, seleccion=None, nombre="comprobante.pdf"):
    """Documento con su estado confirmado y, opcionalmente, la selección sin confirmar."""
    return DocumentacionAdjunta.objects.create(
        nombre=nombre,
        categoria=DocumentacionAdjunta.CATEGORIA_COMPROBANTES,
        estado=estado,
        revision_estado=seleccion,
        revision_etapa=rendicion.etapa_proceso if seleccion else None,
        rendicion_cuenta_mensual=rendicion,
        archivo=SimpleUploadedFile(
            nombre, _pdf_bytes(), content_type="application/pdf"
        ),
    )


def _rendicion_con_todo_validado_sin_finalizar(etapa=TERRITORIAL):
    rendicion = _rendicion(etapa=etapa)
    _documento(
        rendicion,
        estado=DocumentacionAdjunta.ESTADO_PRESENTADO,
        seleccion=DocumentacionAdjunta.ESTADO_VALIDADO,
    )
    return rendicion


def _generar(rendicion, capture):
    with capture(execute=True):
        solicitud = servicio.solicitar_pdf_descarga(rendicion, None)
    servicio.generar_pdf_descarga(solicitud.pk, solicitud.token)
    solicitud.refresh_from_db()
    return solicitud


def _texto_primera_pagina(archivo):
    with archivo.open("rb") as contenido:
        lector = PdfReader(BytesIO(contenido.read()))
    return len(lector.pages), lector.pages[0].extract_text()


@pytest.mark.parametrize("etapa", [TERRITORIAL, PARA_CARGA])
def test_revision_en_curso_con_todo_validado_ofrece_previsualizacion(etapa):
    rendicion = _rendicion_con_todo_validado_sin_finalizar(etapa)

    assert (
        RendicionCuentaMensualService.modo_descarga_pdf(rendicion) == PREVISUALIZACION
    )


def test_revision_en_curso_con_un_documento_sin_validar_no_ofrece_pdf():
    rendicion = _rendicion_con_todo_validado_sin_finalizar()
    _documento(
        rendicion, estado=DocumentacionAdjunta.ESTADO_PRESENTADO, nombre="otro.pdf"
    )

    assert RendicionCuentaMensualService.modo_descarga_pdf(rendicion) is None


def test_revision_en_curso_con_documento_marcado_a_subsanar_no_ofrece_pdf():
    # El documento estaba validado, pero la selección sin confirmar lo observa.
    rendicion = _rendicion()
    _documento(
        rendicion,
        estado=DocumentacionAdjunta.ESTADO_VALIDADO,
        seleccion=DocumentacionAdjunta.ESTADO_SUBSANAR,
    )

    assert RendicionCuentaMensualService.modo_descarga_pdf(rendicion) is None


def test_revision_en_curso_sin_documentos_no_ofrece_pdf():
    assert RendicionCuentaMensualService.modo_descarga_pdf(_rendicion()) is None


def test_seleccion_de_otra_etapa_no_cuenta_como_validado():
    rendicion = _rendicion(etapa=PARA_CARGA)
    documento = _documento(
        rendicion,
        estado=DocumentacionAdjunta.ESTADO_PRESENTADO,
        seleccion=DocumentacionAdjunta.ESTADO_VALIDADO,
    )
    documento.revision_etapa = TERRITORIAL
    documento.save(update_fields=["revision_etapa"])

    assert RendicionCuentaMensualService.modo_descarga_pdf(rendicion) is None


def test_etapa_finalizada_con_todo_validado_ofrece_version_final():
    rendicion = _rendicion(
        etapa=PARA_CARGA, subestado=RendicionCuentaMensual.SUBESTADO_PENDIENTE
    )
    _documento(rendicion, estado=DocumentacionAdjunta.ESTADO_VALIDADO)

    assert RendicionCuentaMensualService.modo_descarga_pdf(rendicion) == FINAL


def test_pdf_de_previsualizacion_lleva_portada_que_lo_identifica():
    rendicion = _rendicion_con_todo_validado_sin_finalizar()

    pdf = RendicionCuentaMensualService.generar_pdf_descarga_rendicion(rendicion)

    lector = PdfReader(pdf)
    assert len(lector.pages) == 2
    assert "PREVISUALIZACIÓN" in lector.pages[0].extract_text()


def test_pdf_final_no_lleva_portada():
    rendicion = _rendicion(
        etapa=PARA_CARGA, subestado=RendicionCuentaMensual.SUBESTADO_PENDIENTE
    )
    _documento(rendicion, estado=DocumentacionAdjunta.ESTADO_VALIDADO)

    pdf = RendicionCuentaMensualService.generar_pdf_descarga_rendicion(rendicion)

    assert len(PdfReader(pdf).pages) == 1


def test_generar_pdf_rechaza_revision_en_curso_con_documentos_sin_validar():
    rendicion = _rendicion()
    _documento(rendicion, estado=DocumentacionAdjunta.ESTADO_PRESENTADO)

    with pytest.raises(ValidationError):
        RendicionCuentaMensualService.generar_pdf_descarga_rendicion(rendicion)


def test_al_finalizar_la_etapa_la_version_final_reemplaza_a_la_previsualizacion(
    send_task, django_capture_on_commit_callbacks
):
    rendicion = _rendicion_con_todo_validado_sin_finalizar()
    previa = _generar(rendicion, django_capture_on_commit_callbacks)
    archivo_previo = previa.archivo.name
    assert previa.estado == previa.ESTADO_LISTO
    assert _texto_primera_pagina(previa.archivo)[0] == 2
    assert servicio.obtener_pdf_vigente(rendicion).pk == previa.pk

    RendicionProcesoService.ejecutar(
        rendicion=rendicion,
        accion=RendicionProcesoService.ACCION_FINALIZAR_TERRITORIAL,
        datos={},
    )
    rendicion.refresh_from_db()
    assert rendicion.etapa_proceso == PARA_CARGA
    assert RendicionCuentaMensualService.modo_descarga_pdf(rendicion) == FINAL
    # La previsualización ya no se entrega como si fuera el documento final.
    assert servicio.obtener_pdf_vigente(rendicion) is None

    final = _generar(rendicion, django_capture_on_commit_callbacks)

    assert final.pk == previa.pk
    assert send_task.call_count == 2
    assert final.estado == final.ESTADO_LISTO
    paginas, texto = _texto_primera_pagina(final.archivo)
    assert paginas == 1
    assert "PREVISUALIZACIÓN" not in texto
    assert not final.archivo.storage.exists(archivo_previo)


def test_generacion_no_guarda_pdf_si_la_version_cambio_desde_la_solicitud(
    send_task, django_capture_on_commit_callbacks
):
    rendicion = _rendicion_con_todo_validado_sin_finalizar()
    with django_capture_on_commit_callbacks(execute=True):
        solicitud = servicio.solicitar_pdf_descarga(rendicion, None)

    # La etapa se finaliza antes de que la tarea tome la solicitud.
    RendicionProcesoService.ejecutar(
        rendicion=rendicion,
        accion=RendicionProcesoService.ACCION_FINALIZAR_TERRITORIAL,
        datos={},
    )
    servicio.generar_pdf_descarga(solicitud.pk, solicitud.token)
    solicitud.refresh_from_db()

    assert solicitud.estado == solicitud.ESTADO_ERROR
    assert solicitud.error == servicio.MENSAJE_RENDICION_CAMBIO
    assert not solicitud.archivo
    rendicion.refresh_from_db()
    assert servicio.obtener_pdf_vigente(rendicion) is None


def test_solicitar_view_rechaza_revision_en_curso_sin_todo_validado(
    client, superuser, send_task
):
    rendicion = _rendicion()
    _documento(rendicion, estado=DocumentacionAdjunta.ESTADO_PRESENTADO)
    client.force_login(superuser)

    response = client.post(
        reverse(
            "rendicioncuentasmensual_download_pdf_solicitar",
            kwargs={"pk": rendicion.pk},
        )
    )

    assert response.status_code == 400
    send_task.assert_not_called()


def test_descarga_de_previsualizacion_se_identifica_en_el_nombre_del_archivo(
    client, superuser, send_task, django_capture_on_commit_callbacks
):
    rendicion = _rendicion_con_todo_validado_sin_finalizar()
    _generar(rendicion, django_capture_on_commit_callbacks)
    client.force_login(superuser)

    response = client.get(
        reverse("rendicioncuentasmensual_download_pdf", kwargs={"pk": rendicion.pk})
    )

    assert response.status_code == 200
    assert 'filename="PREVISUALIZACION-' in response["Content-Disposition"]


def test_detalle_muestra_boton_de_previsualizacion_con_aviso(client, superuser):
    rendicion = _rendicion_con_todo_validado_sin_finalizar()
    client.force_login(superuser)

    response = client.get(
        reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
    )

    contenido = response.content.decode()
    assert response.context["pdf_es_previsualizacion"] is True
    assert "Generar Previsualización de Documento" in contenido
    assert "versión no definitiva" in contenido
    assert "Generar Descarga de Documento" not in contenido


def test_detalle_muestra_descarga_final_despues_de_finalizar_la_etapa(
    client, superuser
):
    rendicion = _rendicion(
        etapa=PARA_CARGA, subestado=RendicionCuentaMensual.SUBESTADO_PENDIENTE
    )
    _documento(rendicion, estado=DocumentacionAdjunta.ESTADO_VALIDADO)
    client.force_login(superuser)

    response = client.get(
        reverse("rendicioncuentasmensual_detail", kwargs={"pk": rendicion.pk})
    )

    contenido = response.content.decode()
    assert response.context["pdf_es_previsualizacion"] is False
    assert "Generar Descarga de Documento" in contenido
    assert "Generar Previsualización de Documento" not in contenido
