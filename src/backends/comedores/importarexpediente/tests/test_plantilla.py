"""Planilla de ejemplo para importar expedientes de pago."""

from io import BytesIO

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from openpyxl import load_workbook

from comedores.models import Comedor
from expedientespagos.models import ExpedientePago
from importarexpediente.models import ArchivosImportados
from importarexpediente.plantilla import COLUMNAS, NOMBRE_ARCHIVO, generar_plantilla
from importarexpediente.services import parse_import_file

pytestmark = pytest.mark.django_db
URL = "/importarexpedientes/plantilla/"


@pytest.fixture
def usuario():
    return get_user_model().objects.create_user(username="plantilla", password="x")


@pytest.fixture
def lector(client, usuario, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path / "media"
    settings.MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
    usuario.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="importarexpediente",
            codename="view_archivosimportados",
        )
    )
    client.force_login(usuario)
    return client


def test_ruta_de_la_plantilla():
    assert reverse("descargar_plantilla_expedientes") == URL


def test_todas_las_columnas_las_reconoce_el_importador():
    parsed = parse_import_file(generar_plantilla(), NOMBRE_ARCHIVO, ",", True)

    assert None not in parsed.mapped_headers
    assert len(parsed.mapped_headers) == len(COLUMNAS)
    assert "duracion_convenio" in parsed.mapped_headers
    assert len(parsed.rows) == 1


def test_trae_una_hoja_de_instrucciones():
    libro = load_workbook(BytesIO(generar_plantilla()))

    assert libro.sheetnames == ["Expedientes", "Instrucciones"]
    instrucciones = libro["Instrucciones"]
    assert [c.value for c in instrucciones[1]] == ["Columna", "Obligatoria", "Qué va"]
    assert instrucciones.cell(row=2, column=1).value == "ID"
    assert instrucciones.cell(row=2, column=2).value == "Sí"


def test_descarga_con_permiso_de_ver_lotes(lector):
    respuesta = lector.get(URL)

    assert respuesta.status_code == 200
    assert respuesta["Content-Disposition"] == (
        f'attachment; filename="{NOMBRE_ARCHIVO}"'
    )
    libro = load_workbook(BytesIO(respuesta.content))
    assert libro["Expedientes"].cell(row=1, column=1).value == "ID"


def test_sin_permiso_no_descarga(client, usuario):
    client.force_login(usuario)

    assert client.get(URL).status_code in (302, 403)


def test_el_listado_ofrece_la_planilla(lector):
    contenido = lector.get(reverse("importarexpedientes_list")).content.decode()

    assert f'href="{URL}"' in contenido
    assert "Descargar planilla de ejemplo" in contenido


def test_la_planilla_de_ejemplo_se_importa_tal_cual(lector):
    """Si cambian las reglas del archivo, este test avisa que hay que actualizarla."""
    comedor = Comedor.objects.create(nombre="Comedor ejemplo")
    libro = load_workbook(BytesIO(generar_plantilla()))
    libro["Expedientes"].cell(row=2, column=1).value = comedor.pk
    salida = BytesIO()
    libro.save(salida)

    lector.post(
        reverse("upload"),
        {
            "file": SimpleUploadedFile(NOMBRE_ARCHIVO, salida.getvalue()),
            "delimiter": ",",
            "has_header": True,
        },
    )
    lote = ArchivosImportados.objects.get()
    assert (lote.count_exitos, lote.count_errores) == (1, 0)
    lector.post(reverse("importar_datos", kwargs={"id_archivo": lote.pk}))

    expediente = ExpedientePago.objects.get()
    assert expediente.comedor_id == comedor.pk
    assert (expediente.mes_convenio, expediente.duracion_convenio) == (4, 6)
    assert str(lote.periodo) == "05/2026"
