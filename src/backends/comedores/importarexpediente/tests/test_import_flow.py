"""Tests for test import flow."""

from io import BytesIO
from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from openpyxl import Workbook

from comedores.models import (
    Comedor,
    EstadoActividad,
    EstadoDetalle,
    EstadoProceso,
    Programas,
)
from comedores.services.estado_manager import registrar_cambio_estado
from expedientespagos.models import ExpedientePago
from importarexpediente.services import normalize_header, parse_import_file
from importarexpediente.models import (
    ArchivosImportados,
    CambioEstadoImportacion,
    ErroresImportacion,
    ExitoImportacion,
    PeriodoPago,
    RegistroImportado,
)

User = get_user_model()
ACTIVO = "Activo"
INACTIVO = "Inactivo"
EN_EJECUCION = "En ejecuci\u00f3n"
EN_PROCESO_RENOVACION = "En proceso - Renovaci\u00f3n"
BAJA = "Baja"
EN_PLAZO_RENOVACION = "En plazo de renovaci\u00f3n"
NO_RENOVACION_COMEDOR = "No renovaci\u00f3n (Comedor)"
# Campos de domicilio que el issue #2926 (RF-5) saca de la plantilla.
COLUMNAS_DOMICILIO = (
    "Provincia",
    "PARTIDO / DEPARTAMENTO",
    "Municipio",
    "LOCALIDAD",
    "BARRIO",
    "CALLE",
    "ALTURA",
    "ENTRE CALLE 1",
    "ENTRE CALLE 2",
    "MZ",
    "LOTE",
)
DOMICILIO_PRIMERA_COLUMNA = 19

# Enable DB access for all tests in this module
pytestmark = pytest.mark.django_db


@pytest.fixture
def user(db):
    return User.objects.create_user(username="tester", password="pass1234")


@pytest.fixture
def client_logged(client, user):
    user.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="importarexpediente",
            codename="view_archivosimportados",
        )
    )
    client.login(username="tester", password="pass1234")
    return client


@pytest.fixture
def client_gestion(client_logged, user):
    user.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="importarexpediente",
            codename="change_archivosimportados",
        )
    )
    return client_logged


@pytest.fixture
def tmp_media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path / "media"
    settings.MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
    return settings.MEDIA_ROOT


def _make_csv(
    comedor_pk,
    mes_convenio=None,
    expediente_pago="EX-2025-BBB",
    duracion_convenio=6,
    mes_pago="septiembre",
):
    """``duracion_convenio=None`` omite la columna (archivo sin "Duracion convenio")."""
    headers = (
        "ID;COMEDOR;ORGANIZACION;EXPEDIENTE del CONVENIO;Expediente de Pago;"
        "Prestaciones Mensuales Desayuno;Prestaciones Mensuales Almuerzo;"
        "Prestaciones Mensuales Merienda;Prestaciones Mensuales Cena;"
        "Monto Mensuales Desayuno;Monto Mensuales Almuerzo;"
        "Monto Mensuales Merienda;Monto Mensuales Cena;Total Prestaciones;"
        "Gastos Accesorios 6%;TOTAL;Mes de Pago;A\u00f1o"
    )
    con_duracion = mes_convenio is not None and duracion_convenio is not None
    if mes_convenio is not None:
        headers += ";Mes de Convenio"
    if con_duracion:
        headers += ";Duración convenio"
    headers += "\n"
    row = (
        f"{comedor_pk};Comedor Prueba;Org X;EX-2024-AAA;{expediente_pago};150;0;0;750;"
        "$ 57.450,00;$ 0,00;$ 0,00;$ 572.250,00;$ 594.000,00;$ 35.700,00;"
        f"$ 629.700,00;{mes_pago};2025"
    )
    if mes_convenio is not None:
        row += f";{mes_convenio}"
    if con_duracion:
        row += f";{duracion_convenio}"
    row += "\n"
    return headers + row


def _make_xlsx(
    comedor_pk,
    mes_convenio=4,
    total_prestaciones=594000,
    gastos_accesorios=35700,
    con_domicilio=True,
):
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "4quefuncionan"
    sheet.append(
        [
            "ID",
            "COMEDOR",
            "ORGANIZACION",
            "EXPEDIENTE del CONVENIO",
            "Expediente de Pago",
            "Prestaciones Mensuales Desayuno",
            "Prestaciones Mensuales Almuerzo",
            "Prestaciones Mensuales Merienda",
            "Prestaciones Mensuales Cena",
            "Monto Mensuales Desayuno",
            "Monto Mensuales Almuerzo",
            "Monto Mensuales Merienda",
            "Monto Mensuales Cena",
            "Total Prestaciones",
            "Gastos Accesorios 6%",
            "TOTAL",
            "Mes de Pago",
            "A\u00f1o",
            "Provincia",
            "PARTIDO / DEPARTAMENTO",
            "Municipio",
            "LOCALIDAD",
            "BARRIO",
            "CALLE",
            "ALTURA",
            "ENTRE CALLE 1",
            "ENTRE CALLE 2",
            "MZ",
            "LOTE",
            "Mes de Convenio",
            "Duración convenio",
        ]
    )
    sheet.append(
        [
            comedor_pk,
            "Comedor Prueba",
            "Org X",
            "EX-2024-AAA",
            "EX-2025-XLSX",
            150,
            0,
            0,
            750,
            57450,
            0,
            0,
            572250,
            total_prestaciones,
            gastos_accesorios,
            629700,
            "septiembre",
            "2025",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            mes_convenio,
            6,
        ]
    )
    if not con_domicilio:
        # Plantilla sin los campos de domicilio (#2926, RF-5): Provincia a LOTE.
        sheet.delete_cols(DOMICILIO_PRIMERA_COLUMNA, len(COLUMNAS_DOMICILIO))
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def _make_acreditacion_xlsx(rows):
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Acreditaciones"
    sheet.append(["ID", "Fecha de Acreditaci\u00f3n"])
    for row in rows:
        sheet.append(row)
    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


def _estado_catalog():
    activo, _ = EstadoActividad.objects.get_or_create(estado=ACTIVO)
    inactivo, _ = EstadoActividad.objects.get_or_create(estado=INACTIVO)
    en_ejecucion, _ = EstadoProceso.objects.get_or_create(
        estado=EN_EJECUCION, estado_actividad=activo
    )
    en_proceso_renovacion, _ = EstadoProceso.objects.get_or_create(
        estado=EN_PROCESO_RENOVACION, estado_actividad=activo
    )
    baja, _ = EstadoProceso.objects.get_or_create(
        estado=BAJA, estado_actividad=inactivo
    )
    en_plazo, _ = EstadoDetalle.objects.get_or_create(
        estado=EN_PLAZO_RENOVACION, estado_proceso=en_ejecucion
    )
    no_renovacion, _ = EstadoDetalle.objects.get_or_create(
        estado=NO_RENOVACION_COMEDOR, estado_proceso=baja
    )
    return {
        "activo": activo,
        "inactivo": inactivo,
        "en_ejecucion": en_ejecucion,
        "en_proceso_renovacion": en_proceso_renovacion,
        "baja": baja,
        "en_plazo": en_plazo,
        "no_renovacion": no_renovacion,
    }


def _programa_alimentar():
    programa, _ = Programas.objects.get_or_create(
        id=2, defaults={"nombre": "Alimentar comunidad"}
    )
    return programa


def _programa_no_alimentar():
    programa, _ = Programas.objects.get_or_create(
        id=3, defaults={"nombre": "Otro programa"}
    )
    return programa


def _set_estado(comedor, actividad, proceso, detalle=None):
    registrar_cambio_estado(
        comedor=comedor,
        actividad=actividad,
        proceso=proceso,
        detalle=detalle,
    )


def _estado_tuple(comedor):
    comedor.refresh_from_db()
    estado_general = comedor.ultimo_estado.estado_general
    detalle = estado_general.estado_detalle
    return (
        estado_general.estado_actividad.estado,
        estado_general.estado_proceso.estado,
        detalle.estado if detalle else None,
    )


def _upload_csv_and_import(
    client_logged,
    comedor,
    mes_convenio,
    expediente_pago,
    duracion_convenio=6,
    mes_pago="septiembre",
):
    uploaded = SimpleUploadedFile(
        f"{expediente_pago}.csv",
        _make_csv(
            comedor.pk, mes_convenio, expediente_pago, duracion_convenio, mes_pago
        ).encode("utf-8"),
        content_type="text/csv",
    )
    client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    client_logged.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    return batch


def test_upload_validation_success_creates_batch_and_logs_success(
    client_logged, tmp_media, db
):
    comedor = Comedor.objects.create(nombre="Comedor Uno")

    csv_bytes = _make_csv(comedor.pk).encode("utf-8")
    uploaded = SimpleUploadedFile("expedientes.csv", csv_bytes, content_type="text/csv")

    url = reverse("upload")
    resp = client_logged.post(
        url,
        {
            "file": uploaded,
            "delimiter": ";",
            "has_header": True,
        },
        follow=True,
    )

    assert resp.status_code in (302, 200)

    # One master record is created
    assert ArchivosImportados.objects.count() == 1
    batch = ArchivosImportados.objects.first()

    # Success logged, no errors
    assert ExitoImportacion.objects.filter(archivo_importado=batch).count() == 1
    assert ErroresImportacion.objects.filter(archivo_importado=batch).count() == 0
    # Captured expediente de pago number in batch
    assert batch.numero_expediente_pago == "EX-2025-BBB"

    # Counters persisted in master
    batch.refresh_from_db()
    assert batch.count_exitos == 1
    assert batch.count_errores == 0


def test_upload_stores_periodo_pago_on_batch(client_logged, tmp_media, db):
    comedor = Comedor.objects.create(nombre="Comedor Periodo")

    uploaded = SimpleUploadedFile(
        "expedientes.csv",
        _make_csv(comedor.pk).encode("utf-8"),
        content_type="text/csv",
    )

    resp = client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )

    assert resp.status_code in (302, 200)
    batch = ArchivosImportados.objects.latest("id")
    assert batch.mes_pago == "septiembre"
    assert batch.ano_pago == "2025"
    assert batch.periodo_pago == "09/2025"


def test_upload_rejects_duplicate_expediente_pago_from_imported_file(
    client_logged, tmp_media, db
):
    comedor = Comedor.objects.create(nombre="Comedor Duplicado Archivo")
    ArchivosImportados.objects.create(
        archivo="importados/anterior.csv",
        usuario=User.objects.get(username="tester"),
        numero_expediente_pago="EX-2025-DUP",
    )
    uploaded = SimpleUploadedFile(
        "duplicado.csv",
        _make_csv(comedor.pk, expediente_pago="EX-2025-DUP").encode("utf-8"),
        content_type="text/csv",
    )

    resp = client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
        follow=True,
    )

    assert resp.status_code == 200
    assert resp.request["PATH_INFO"] == reverse("upload")
    assert ArchivosImportados.objects.count() == 1
    messages = [str(message) for message in resp.context["messages"]]
    assert (
        "No se puede adjuntar el archivo ya que el expediente de pago se encuentra cargado anteriormente"
        in messages
    )


def test_upload_rejects_duplicate_expediente_pago_from_saved_expediente(
    client_logged, tmp_media, db
):
    comedor = Comedor.objects.create(nombre="Comedor Duplicado Expediente")
    ExpedientePago.objects.create(
        expediente_convenio="EX-2024-AAA",
        expediente_pago="EX-2025-SAVED",
        prestaciones_mensuales_desayuno=0,
        prestaciones_mensuales_almuerzo=0,
        prestaciones_mensuales_merienda=0,
        prestaciones_mensuales_cena=0,
        monto_mensual_desayuno=0,
        monto_mensual_almuerzo=0,
        monto_mensual_merienda=0,
        monto_mensual_cena=0,
    )
    uploaded = SimpleUploadedFile(
        "duplicado-expediente.csv",
        _make_csv(comedor.pk, expediente_pago="EX-2025-SAVED").encode("utf-8"),
        content_type="text/csv",
    )

    resp = client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
        follow=True,
    )

    assert resp.status_code == 200
    assert resp.request["PATH_INFO"] == reverse("upload")
    assert ArchivosImportados.objects.count() == 0
    messages = [str(message) for message in resp.context["messages"]]
    assert (
        "No se puede adjuntar el archivo ya que el expediente de pago se encuentra cargado anteriormente"
        in messages
    )


def test_upload_validation_xlsx_creates_batch_and_logs_mes_convenio_success(
    client_logged, tmp_media, db
):
    comedor = Comedor.objects.create(nombre="Comedor XLSX")
    uploaded = SimpleUploadedFile(
        "expedientes.xlsx",
        _make_xlsx(comedor.pk, mes_convenio=4),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )

    resp = client_logged.post(
        reverse("upload"),
        {
            "file": uploaded,
            "delimiter": ";",
            "has_header": True,
        },
    )

    assert resp.status_code in (302, 200)
    batch = ArchivosImportados.objects.latest("id")
    assert batch.numero_expediente_pago == "EX-2025-XLSX"
    assert batch.count_exitos == 1
    assert batch.count_errores == 0
    assert ExitoImportacion.objects.filter(archivo_importado=batch).count() == 1


def test_upload_validation_rejects_invalid_mes_convenio(client_logged, tmp_media, db):
    comedor = Comedor.objects.create(nombre="Comedor Mes Invalido")
    uploaded = SimpleUploadedFile(
        "expedientes.csv",
        _make_csv(comedor.pk, mes_convenio=7).encode("utf-8"),
        content_type="text/csv",
    )

    resp = client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )

    assert resp.status_code in (302, 200)
    batch = ArchivosImportados.objects.latest("id")
    assert batch.count_exitos == 0
    assert batch.count_errores == 1
    assert ErroresImportacion.objects.filter(
        archivo_importado=batch, mensaje__icontains="Mes de convenio"
    ).exists()


def test_upload_validation_empty_csv_logs_error_and_counters(
    client_logged, tmp_media, db
):
    uploaded = SimpleUploadedFile("vacio.csv", b"", content_type="text/csv")
    url = reverse("upload")
    resp = client_logged.post(
        url,
        {
            "file": uploaded,
            "delimiter": ",",
            "has_header": True,
        },
        follow=True,
    )
    assert resp.status_code == 200
    assert resp.request["PATH_INFO"] == reverse("upload")
    assert ArchivosImportados.objects.count() == 0
    assert b"alert-danger" in resp.content


def test_import_persists_expedientepago_and_marks_completed(
    client_logged, tmp_media, db
):
    comedor = Comedor.objects.create(nombre="Comedor Dos")

    # Step 1: upload to create batch and success log
    csv_bytes = _make_csv(comedor.pk).encode("utf-8")
    uploaded = SimpleUploadedFile("expedientes.csv", csv_bytes, content_type="text/csv")
    upload_url = reverse("upload")
    client_logged.post(
        upload_url,
        {
            "file": uploaded,
            "delimiter": ";",
            "has_header": True,
        },
    )

    batch = ArchivosImportados.objects.latest("id")

    # Step 2: import
    import_url = reverse("importar_datos", kwargs={"id_archivo": batch.id})
    resp = client_logged.post(import_url)
    assert resp.status_code in (302, 200)

    # One ExpedientePago created
    assert ExpedientePago.objects.count() == 1
    exp = ExpedientePago.objects.first()
    assert exp is not None
    # Check key fields parsed according to new headers
    assert exp.comedor_id == comedor.id
    assert exp.expediente_pago == "EX-2025-BBB"
    assert exp.expediente_convenio == "EX-2024-AAA"
    assert exp.prestaciones_mensuales_desayuno == 150
    assert exp.prestaciones_mensuales_cena == 750
    assert exp.monto_mensual_desayuno == Decimal("57450")
    assert exp.monto_mensual_cena == Decimal("572250")
    assert exp.total_prestaciones == Decimal("594000")
    assert exp.gastos_accesorios == Decimal("35700")
    assert exp.total == Decimal("629700")
    assert str(exp.mes_pago).lower() == "septiembre"
    assert str(exp.ano) == "2025"

    # RegistroImportado linking success entry with expediente
    assert RegistroImportado.objects.count() == 1

    # Batch marked completed
    batch.refresh_from_db()
    assert batch.importacion_completada is True


def test_upload_import_accepts_fecha_acreditacion_column(client_logged, tmp_media, db):
    comedor = Comedor.objects.create(nombre="Comedor Acreditado")
    content = (
        "ID;COMEDOR;EXPEDIENTE del CONVENIO;Expediente de Pago;TOTAL;Mes de Pago;A\u00f1o;Fecha de Acreditaci\u00f3n\n"
        f"{comedor.pk};Comedor;EX-2024-ACR;EX-2025-ACR;$ 1.000,00;enero;2025;15/02/2025\n"
    )
    uploaded = SimpleUploadedFile(
        "expedientes-acreditacion.csv",
        content.encode("utf-8"),
        content_type="text/csv",
    )

    client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    client_logged.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))

    expediente = ExpedientePago.objects.get()
    assert expediente.fecha_acreditacion == date(2025, 2, 15)


def test_update_fecha_acreditacion_for_completed_batch(client, tmp_media, db):
    user = User.objects.create_superuser(
        username="admin-acreditacion",
        email="admin@example.com",
        password="pass1234",
    )
    client.force_login(user)
    comedor = Comedor.objects.create(nombre="Comedor Fecha Masiva")

    uploaded = SimpleUploadedFile(
        "expedientes.csv",
        _make_csv(comedor.pk).encode("utf-8"),
        content_type="text/csv",
    )
    client.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    client.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    expediente = ExpedientePago.objects.get()
    assert expediente.fecha_acreditacion is None

    acreditacion = SimpleUploadedFile(
        "acreditaciones.xlsx",
        _make_acreditacion_xlsx([[comedor.pk, "20/02/2025"]]),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response = client.post(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id}),
        {"file": acreditacion},
        follow=True,
    )

    assert response.status_code == 200
    expediente.refresh_from_db()
    assert expediente.fecha_acreditacion == date(2025, 2, 20)


def test_update_fecha_acreditacion_accepts_csv(client, tmp_media, db):
    user = User.objects.create_superuser(
        username="admin-acreditacion-csv",
        email="admin-csv@example.com",
        password="pass1234",
    )
    client.force_login(user)
    comedor = Comedor.objects.create(nombre="Comedor Fecha CSV")

    uploaded = SimpleUploadedFile(
        "expedientes.csv",
        _make_csv(comedor.pk, expediente_pago="EX-2025-ACR-CSV").encode("utf-8"),
        content_type="text/csv",
    )
    client.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    client.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    expediente = ExpedientePago.objects.get(
        registros_importados__exito_importacion__archivo_importado=batch
    )

    acreditacion = SimpleUploadedFile(
        "acreditaciones.csv",
        f"ID;Fecha de Acreditaci\u00f3n\n{comedor.pk};23/02/2025\n".encode("utf-8"),
        content_type="text/csv",
    )
    response = client.post(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id}),
        {"file": acreditacion},
        follow=True,
    )

    assert response.status_code == 200
    expediente.refresh_from_db()
    assert expediente.fecha_acreditacion == date(2025, 2, 23)


def test_update_fecha_acreditacion_rejects_ids_outside_batch(client, tmp_media, db):
    user = User.objects.create_superuser(
        username="admin-acreditacion-scope",
        email="admin-scope@example.com",
        password="pass1234",
    )
    client.force_login(user)
    comedor_lote = Comedor.objects.create(nombre="Comedor Lote")
    comedor_otro = Comedor.objects.create(nombre="Comedor Otro Lote")

    batch = _upload_csv_and_import(client, comedor_lote, None, "EX-2025-SCOPE-1")
    other_batch = _upload_csv_and_import(client, comedor_otro, None, "EX-2025-SCOPE-2")
    other_exp = ExpedientePago.objects.get(
        registros_importados__exito_importacion__archivo_importado=other_batch
    )

    acreditacion = SimpleUploadedFile(
        "acreditaciones.xlsx",
        _make_acreditacion_xlsx([[comedor_otro.pk, "21/02/2025"]]),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response = client.post(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id}),
        {"file": acreditacion},
        follow=True,
    )

    assert response.status_code == 200
    assert (
        "no corresponden a expedientes importados en este lote"
        in response.content.decode()
    )
    other_exp.refresh_from_db()
    assert other_exp.fecha_acreditacion is None


def test_update_fecha_acreditacion_requires_completed_batch(client, tmp_media, db):
    user = User.objects.create_superuser(
        username="admin-acreditacion-pending",
        email="admin-pending@example.com",
        password="pass1234",
    )
    client.force_login(user)
    comedor = Comedor.objects.create(nombre="Comedor Pendiente")
    uploaded = SimpleUploadedFile(
        "expedientes.csv",
        _make_csv(comedor.pk).encode("utf-8"),
        content_type="text/csv",
    )
    client.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")

    acreditacion = SimpleUploadedFile(
        "acreditaciones.xlsx",
        _make_acreditacion_xlsx([[comedor.pk, "22/02/2025"]]),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response = client.post(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id}),
        {"file": acreditacion},
        follow=True,
    )

    assert response.status_code == 200
    assert "Primero se debe completar la importaci" in response.content.decode()
    assert ExpedientePago.objects.count() == 0


def test_update_fecha_acreditacion_requires_permission(client_logged, tmp_media, db):
    comedor = Comedor.objects.create(nombre="Comedor Sin Permiso")
    batch = _upload_csv_and_import(
        client_logged,
        comedor,
        None,
        "EX-2025-NO-PERM",
    )

    response = client_logged.get(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id})
    )

    assert response.status_code == 403


def test_update_fecha_acreditacion_allows_authorized_user_for_another_users_batch(
    client, tmp_media, db
):
    owner = User.objects.create_superuser(
        username="admin-owner", email="owner@example.com", password="pass1234"
    )
    authorized_user = User.objects.create_superuser(
        username="admin-authorized",
        email="authorized@example.com",
        password="pass1234",
    )
    comedor = Comedor.objects.create(nombre="Comedor Lote Compartido")

    client.force_login(owner)
    batch = _upload_csv_and_import(client, comedor, None, "EX-2025-SHARED")

    client.force_login(authorized_user)
    response = client.get(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id})
    )

    assert response.status_code == 200


def test_update_fecha_acreditacion_only_updates_comedores_in_upload(
    client, tmp_media, db
):
    user = User.objects.create_superuser(
        username="admin-acreditacion-global",
        email="global@example.com",
        password="pass1234",
    )
    client.force_login(user)
    comedor_1 = Comedor.objects.create(nombre="Comedor Fecha Global 1")
    comedor_2 = Comedor.objects.create(nombre="Comedor Fecha Global 2")
    comedor_3 = Comedor.objects.create(nombre="Comedor Fecha Global 3")
    header, row = _make_csv(comedor_1.pk, expediente_pago="EX-2025-GLOBAL").split(
        "\n", 1
    )
    second_row = row.replace(f"{comedor_1.pk};", f"{comedor_2.pk};", 1)
    third_row = row.replace(f"{comedor_1.pk};", f"{comedor_3.pk};", 1)
    uploaded = SimpleUploadedFile(
        "expedientes.csv",
        f"{header}\n{row}{second_row}{third_row}".encode("utf-8"),
        content_type="text/csv",
    )
    client.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    client.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    fecha_manual = date(2025, 1, 10)
    ExpedientePago.objects.filter(comedor=comedor_2).update(
        fecha_acreditacion=fecha_manual
    )

    acreditacion = SimpleUploadedFile(
        "acreditaciones.xlsx",
        _make_acreditacion_xlsx([[comedor_1.pk, "24/02/2025"]]),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response = client.post(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id}),
        {"file": acreditacion},
        follow=True,
    )

    assert response.status_code == 200
    assert list(
        ExpedientePago.objects.filter(
            registros_importados__exito_importacion__archivo_importado=batch
        )
        .order_by("comedor_id")
        .values_list("fecha_acreditacion", flat=True)
    ) == [date(2025, 2, 24), fecha_manual, None]


def test_update_fecha_acreditacion_rejects_different_dates_in_same_upload(
    client, tmp_media, db
):
    user = User.objects.create_superuser(
        username="admin-acreditacion-conflict",
        email="conflict@example.com",
        password="pass1234",
    )
    client.force_login(user)
    comedor_1 = Comedor.objects.create(nombre="Comedor Fecha Conflicto 1")
    comedor_2 = Comedor.objects.create(nombre="Comedor Fecha Conflicto 2")
    header, row = _make_csv(comedor_1.pk, expediente_pago="EX-2025-CONFLICT").split(
        "\n", 1
    )
    second_row = row.replace(f"{comedor_1.pk};", f"{comedor_2.pk};", 1)
    uploaded = SimpleUploadedFile(
        "expedientes.csv",
        f"{header}\n{row}{second_row}".encode("utf-8"),
        content_type="text/csv",
    )
    client.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    client.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))

    acreditacion = SimpleUploadedFile(
        "acreditaciones.xlsx",
        _make_acreditacion_xlsx(
            [[comedor_1.pk, "24/02/2025"], [comedor_2.pk, "25/02/2025"]]
        ),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    response = client.post(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id}),
        {"file": acreditacion},
        follow=True,
    )

    assert "fecha de acreditaci" in response.content.decode()


def test_update_fecha_acreditacion_hides_unexpected_error(
    client, tmp_media, db, monkeypatch
):
    user = User.objects.create_superuser(
        username="admin-acreditacion-error",
        email="error@example.com",
        password="pass1234",
    )
    client.force_login(user)
    comedor = Comedor.objects.create(nombre="Comedor Error Interno")
    batch = _upload_csv_and_import(client, comedor, None, "EX-2025-ERROR")

    def raise_unexpected_error(*_args, **_kwargs):
        raise RuntimeError("detalle interno")

    monkeypatch.setattr(
        "importarexpediente.views.actualizar_fechas_acreditacion_por_lote",
        raise_unexpected_error,
    )
    acreditacion = SimpleUploadedFile(
        "acreditaciones.xlsx",
        _make_acreditacion_xlsx([[comedor.pk, "24/02/2025"]]),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )

    response = client.post(
        reverse("importar_fechas_acreditacion", kwargs={"id_archivo": batch.id}),
        {"file": acreditacion},
        follow=True,
    )

    response_body = response.content.decode()
    assert "No se pudieron actualizar las fechas" in response_body
    assert "detalle interno" not in response_body


def test_campos_de_domicilio_no_se_leen_de_la_plantilla():
    """RF-5: los campos de domicilio no se mapean a ningún dato del expediente."""
    parsed = parse_import_file(_make_xlsx(1), "expedientes.xlsx", ";", True)

    por_cabecera = dict(zip(parsed.headers, parsed.mapped_headers))
    assert [por_cabecera[normalize_header(c)] for c in COLUMNAS_DOMICILIO] == [
        None
    ] * len(COLUMNAS_DOMICILIO)
    assert not {
        "provincia",
        "partido",
        "municipio",
        "localidad",
        "barrio",
        "calle",
        "altura",
        "entre_calle_1",
        "entre_calle_2",
        "manzana",
        "lote",
    } & {campo.name for campo in ExpedientePago._meta.get_fields()}


@pytest.mark.parametrize("con_domicilio", [False, True])
def test_import_xlsx_con_y_sin_campos_de_domicilio(
    client_logged, tmp_media, con_domicilio
):
    """RF-5: la plantilla nueva (sin domicilio) y la anterior importan igual."""
    _estado_catalog()
    comedor = Comedor.objects.create(
        nombre="Comedor Plantilla", programa=_programa_alimentar()
    )
    contenido = _make_xlsx(comedor.pk, con_domicilio=con_domicilio)
    parsed = parse_import_file(contenido, "expedientes.xlsx", ";", True)
    assert ("provincia" in parsed.headers) is con_domicilio
    uploaded = SimpleUploadedFile(
        "expedientes.xlsx",
        contenido,
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )

    client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    assert (batch.count_exitos, batch.count_errores) == (1, 0)
    client_logged.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))

    expediente = ExpedientePago.objects.get()
    assert expediente.comedor_id == comedor.pk
    assert (expediente.mes_convenio, expediente.duracion_convenio) == (4, 6)
    assert expediente.total_prestaciones == Decimal("594000")
    comedor.refresh_from_db()
    assert comedor.mes_ejecucion == 4


def test_import_xlsx_preserves_decimal_new_totals(client_logged, tmp_media, db):
    comedor = Comedor.objects.create(nombre="Comedor Totales Decimales")
    uploaded = SimpleUploadedFile(
        "expedientes.xlsx",
        _make_xlsx(
            comedor.pk,
            total_prestaciones=594000.5,
            gastos_accesorios=35700.25,
        ),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")
    client_logged.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))

    expediente = ExpedientePago.objects.get()
    assert expediente.total_prestaciones == Decimal("594000.5")
    assert expediente.gastos_accesorios == Decimal("35700.25")


def test_import_xlsx_persists_mes_convenio_and_updates_present_state(
    client_logged, tmp_media, db
):
    estados = _estado_catalog()
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor Mes 4", programa=programa)
    uploaded = SimpleUploadedFile(
        "expedientes.xlsx",
        _make_xlsx(comedor.pk, mes_convenio=4),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")

    resp = client_logged.post(
        reverse("importar_datos", kwargs={"id_archivo": batch.id})
    )

    assert resp.status_code in (302, 200)
    batch.refresh_from_db()
    exp = ExpedientePago.objects.get()
    assert exp.mes_convenio == 4
    assert batch.importacion_completada is True
    assert _estado_tuple(comedor) == (
        ACTIVO,
        EN_EJECUCION,
        estados["en_plazo"].estado,
    )
    comedor.refresh_from_db()
    assert comedor.mes_ejecucion == 4


def test_import_detail_displays_mes_convenio_and_totales(client_logged, tmp_media, db):
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor Detail", programa=programa)
    _estado_catalog()
    batch = _upload_csv_and_import(client_logged, comedor, 1, "EX-2025-DETAIL")
    exp = ExpedientePago.objects.get(
        registros_importados__exito_importacion__archivo_importado=batch
    )

    resp = client_logged.get(reverse("expedientespagos_detail", kwargs={"pk": exp.pk}))

    assert resp.status_code == 200
    assert b"Mes de Convenio" in resp.content
    assert b"1" in resp.content
    assert b"Total Prestaciones" in resp.content
    assert b"Gastos Accesorios 6%" in resp.content
    assert b"$594.000" in resp.content
    assert b"$35.700" in resp.content


def test_import_updates_present_mes_1_to_active_execution(client_logged, tmp_media, db):
    estados = _estado_catalog()
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor Mes 1", programa=programa)

    _upload_csv_and_import(client_logged, comedor, 1, "EX-2025-MES1")

    assert _estado_tuple(comedor) == (ACTIVO, EN_EJECUCION, None)
    comedor.refresh_from_db()
    assert comedor.mes_ejecucion == 1
    assert comedor.historial_estados.count() == 1
    assert estados["en_ejecucion"].estado == EN_EJECUCION


def test_import_estado_update_does_not_sync_comedor_payload(
    client_logged, tmp_media, db, mocker
):
    _estado_catalog()
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(
        nombre="Comedor Estado Sin Sync", programa=programa
    )
    build_comedor_payload = mocker.patch("comedores.signals.build_comedor_payload")

    _upload_csv_and_import(client_logged, comedor, 1, "EX-2025-ESTADO-SIN-SYNC")

    build_comedor_payload.assert_not_called()


def test_import_updates_present_mes_6_to_active_execution_en_plazo(
    client_logged, tmp_media, db
):
    estados = _estado_catalog()
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor Mes 6", programa=programa)

    _upload_csv_and_import(client_logged, comedor, 6, "EX-2025-MES6")

    assert _estado_tuple(comedor) == (
        ACTIVO,
        EN_EJECUCION,
        estados["en_plazo"].estado,
    )
    assert comedor.historial_estados.count() == 1


def _upload(client, contenido, nombre="expedientes.csv"):
    uploaded = SimpleUploadedFile(
        nombre, contenido.encode("utf-8"), content_type="text/csv"
    )
    return client.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
        follow=True,
    )


def test_upload_rejects_mes_convenio_without_duracion_column(client_logged, tmp_media):
    """CA-1: sin la columna "Duracion convenio" el archivo se rechaza."""
    comedor = Comedor.objects.create(nombre="Comedor sin duracion")

    resp = _upload(
        client_logged, _make_csv(comedor.pk, mes_convenio=1, duracion_convenio=None)
    )

    assert not ArchivosImportados.objects.exists()
    assert "Duración convenio" in resp.content.decode()


def test_upload_without_mes_convenio_keeps_legacy_format(client_logged, tmp_media):
    """Los archivos sin "Mes de convenio" siguen sin pedir la duracion."""
    comedor = Comedor.objects.create(nombre="Comedor formato viejo")

    _upload(client_logged, _make_csv(comedor.pk))

    assert ArchivosImportados.objects.get().count_exitos == 1


@pytest.mark.parametrize(
    "mes,duracion,error",
    [
        (8, 6, "Debe ser un número entre 1 y 6"),  # CA-2
        (13, 12, "Debe ser un número entre 1 y 12"),
        (1, 9, "Debe ser 6 o 12"),
        (1, "", "Debe ser 6 o 12"),
    ],
)
def test_upload_validates_mes_against_duracion(
    client_logged, tmp_media, mes, duracion, error
):
    comedor = Comedor.objects.create(nombre="Comedor duracion invalida")

    _upload(
        client_logged,
        _make_csv(comedor.pk, mes_convenio=mes, duracion_convenio=duracion),
    )

    batch = ArchivosImportados.objects.get()
    assert batch.count_exitos == 0
    assert ErroresImportacion.objects.filter(
        archivo_importado=batch, mensaje__icontains=error
    ).exists()


def test_import_rejects_pending_batch_without_duracion_column(client_logged, tmp_media):
    """Un lote subido antes del cambio, sin la columna, no se importa."""
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor lote viejo", programa=programa)
    batch = ArchivosImportados.objects.create(
        archivo=SimpleUploadedFile(
            "viejo.csv",
            _make_csv(comedor.pk, mes_convenio=1, duracion_convenio=None).encode(),
        ),
        usuario=User.objects.get(username="tester"),
        delimiter=";",
    )

    client_logged.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))

    batch.refresh_from_db()
    assert batch.importacion_completada is False
    assert not ExpedientePago.objects.exists()


@pytest.mark.parametrize(
    "mes,duracion,en_plazo",
    [
        (3, 6, False),
        (4, 6, True),
        (7, 12, False),  # CA-4
        (9, 12, False),
        (10, 12, True),  # CA-3
        (12, 12, True),
    ],
)
def test_import_estado_por_mes_y_duracion(
    client_logged, tmp_media, mes, duracion, en_plazo
):
    estados = _estado_catalog()
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor duracion", programa=programa)

    _upload_csv_and_import(
        client_logged, comedor, mes, f"EX-2025-D{duracion}-M{mes}", duracion
    )

    detalle = estados["en_plazo"].estado if en_plazo else None
    assert _estado_tuple(comedor) == (ACTIVO, EN_EJECUCION, detalle)
    comedor.refresh_from_db()
    assert comedor.mes_ejecucion == mes
    assert comedor.duracion_convenio == duracion
    assert comedor.mes_ejecucion_display == f"{mes}/{duracion}"
    assert ExpedientePago.objects.get().duracion_convenio == duracion


def test_import_inactive_present_with_12_months_returns_to_execution(
    client_logged, tmp_media
):
    """CA-18 con un convenio de 12 meses."""
    estados = _estado_catalog()
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor dado de baja", programa=programa)
    _set_estado(comedor, estados["inactivo"], estados["baja"], estados["no_renovacion"])

    _upload_csv_and_import(client_logged, comedor, 2, "EX-2025-BAJA-12", 12)

    assert _estado_tuple(comedor) == (ACTIVO, EN_EJECUCION, None)


def test_mes_ejecucion_display_keeps_absences_and_legacy_as_6():
    """CA-20: los comedores con datos previos son de 6 meses."""
    comedor = Comedor(nombre="Comedor previo", mes_ejecucion=5)
    assert comedor.mes_ejecucion_display == "5/6"
    comedor.mes_ejecucion = -1
    assert comedor.mes_ejecucion_display == -1
    comedor.mes_ejecucion = None
    assert comedor.mes_ejecucion_display is None


def test_import_does_not_update_estado_for_other_program(client_logged, tmp_media, db):
    estados = _estado_catalog()
    programa = _programa_no_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor Otro Programa", programa=programa)
    _set_estado(comedor, estados["activo"], estados["en_ejecucion"])

    _upload_csv_and_import(client_logged, comedor, 6, "EX-2025-OTRO")

    assert _estado_tuple(comedor) == (ACTIVO, EN_EJECUCION, None)
    assert comedor.historial_estados.count() == 1


def test_import_updates_absent_active_program2_by_consecutive_periods(
    client_logged, tmp_media, db
):
    """Las ausencias se cuentan por período, al cerrarlo con la principal siguiente."""
    estados = _estado_catalog()
    programa = _programa_alimentar()
    present = Comedor.objects.create(nombre="Comedor Presente", programa=programa)
    absent = Comedor.objects.create(nombre="Comedor Ausente", programa=programa)
    _set_estado(absent, estados["activo"], estados["en_ejecucion"])

    _upload_csv_and_import(client_logged, present, 1, "EX-2025-AUS-1", mes_pago="6")
    # El período 06 sigue abierto: todavía no hay ausencias.
    assert _estado_tuple(absent) == (ACTIVO, EN_EJECUCION, None)

    _upload_csv_and_import(client_logged, present, 1, "EX-2025-AUS-2", mes_pago="7")
    assert _estado_tuple(absent) == (ACTIVO, EN_PROCESO_RENOVACION, None)
    absent.refresh_from_db()
    assert absent.mes_ejecucion == -1

    _upload_csv_and_import(client_logged, present, 1, "EX-2025-AUS-3", mes_pago="8")
    assert _estado_tuple(absent) == (ACTIVO, EN_PROCESO_RENOVACION, None)
    absent.refresh_from_db()
    assert absent.mes_ejecucion == -2

    _upload_csv_and_import(client_logged, present, 1, "EX-2025-AUS-4", mes_pago="9")
    assert _estado_tuple(absent) == (INACTIVO, BAJA, NO_RENOVACION_COMEDOR)
    absent.refresh_from_db()
    assert absent.mes_ejecucion is None


def test_import_absent_reactivated_active_starts_first_absence(
    client_logged, tmp_media, db
):
    estados = _estado_catalog()
    programa = _programa_alimentar()
    present = Comedor.objects.create(nombre="Comedor Presente", programa=programa)
    reactivated = Comedor.objects.create(nombre="Comedor Reactivado", programa=programa)
    _set_estado(
        reactivated,
        estados["inactivo"],
        estados["baja"],
        estados["no_renovacion"],
    )

    _upload_csv_and_import(client_logged, present, 1, "EX-2025-PREV-1", mes_pago="5")
    _upload_csv_and_import(client_logged, present, 1, "EX-2025-PREV-2", mes_pago="6")
    _upload_csv_and_import(client_logged, present, 1, "EX-2025-PREV-3", mes_pago="7")
    _set_estado(reactivated, estados["activo"], estados["en_ejecucion"])

    # Cierra el período 07, cargado antes de reactivarlo: no cuenta.
    _upload_csv_and_import(client_logged, present, 1, "EX-2025-PREV-4", mes_pago="8")
    assert _estado_tuple(reactivated) == (ACTIVO, EN_EJECUCION, None)

    # Cierra el período 08, el primero en el que falta después de reactivarlo.
    _upload_csv_and_import(client_logged, present, 1, "EX-2025-FIRST", mes_pago="9")
    assert _estado_tuple(reactivated) == (ACTIVO, EN_PROCESO_RENOVACION, None)
    reactivated.refresh_from_db()
    assert reactivated.mes_ejecucion == -1


def test_import_keeps_inactive_absent_program2_as_no_renovacion(
    client_logged, tmp_media, db
):
    estados = _estado_catalog()
    programa = _programa_alimentar()
    present = Comedor.objects.create(
        nombre="Comedor Presente Inactivo", programa=programa
    )
    inactive_absent = Comedor.objects.create(
        nombre="Comedor Inactivo Ausente", programa=programa
    )
    _set_estado(
        inactive_absent,
        estados["inactivo"],
        estados["baja"],
        estados["no_renovacion"],
    )

    _upload_csv_and_import(client_logged, present, 1, "EX-2025-INACT-1", mes_pago="8")
    _upload_csv_and_import(client_logged, present, 1, "EX-2025-INACT-2", mes_pago="9")

    assert _estado_tuple(inactive_absent) == (
        INACTIVO,
        BAJA,
        NO_RENOVACION_COMEDOR,
    )
    assert inactive_absent.historial_estados.count() == 1


def test_import_is_idempotent_when_completed(client_logged, tmp_media, db):
    _estado_catalog()
    programa = _programa_alimentar()
    comedor = Comedor.objects.create(nombre="Comedor Tres", programa=programa)

    csv_bytes = _make_csv(comedor.pk, mes_convenio=1).encode("utf-8")
    uploaded = SimpleUploadedFile("expedientes.csv", csv_bytes, content_type="text/csv")
    client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")

    # First import
    client_logged.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    assert ExpedientePago.objects.count() == 1
    assert comedor.historial_estados.count() == 1

    # Second import should not create more
    resp = client_logged.post(
        reverse("importar_datos", kwargs={"id_archivo": batch.id}), follow=True
    )
    assert resp.status_code == 200
    assert ExpedientePago.objects.count() == 1
    assert comedor.historial_estados.count() == 1


def test_delete_resets_flag_and_removes_records(client_gestion, tmp_media, db):
    client_logged = client_gestion
    comedor = Comedor.objects.create(nombre="Comedor Cuatro")

    csv_bytes = _make_csv(comedor.pk).encode("utf-8")
    uploaded = SimpleUploadedFile("expedientes.csv", csv_bytes, content_type="text/csv")
    client_logged.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ",", "has_header": True},
    )
    batch = ArchivosImportados.objects.latest("id")

    # Import to create records
    client_logged.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    assert ExpedientePago.objects.count() == 1
    batch.refresh_from_db()
    assert batch.importacion_completada is True

    # Delete imported data
    resp = client_logged.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": batch.id})
    )
    assert resp.status_code in (302, 200)

    # All imported records removed and flag reset
    assert ExpedientePago.objects.count() == 0
    assert RegistroImportado.objects.count() == 0
    batch.refresh_from_db()
    assert batch.importacion_completada is False


def _upload_csv(
    client,
    comedor,
    mes_convenio=None,
    expediente_pago="EX-2025-DEL",
    mes_pago="septiembre",
):
    uploaded = SimpleUploadedFile(
        f"{expediente_pago}.csv",
        _make_csv(comedor.pk, mes_convenio, expediente_pago, mes_pago=mes_pago).encode(
            "utf-8"
        ),
        content_type="text/csv",
    )
    client.post(
        reverse("upload"),
        {"file": uploaded, "delimiter": ";", "has_header": True},
    )
    return ArchivosImportados.objects.latest("id")


def _comedores_con_estado_previo():
    catalogo = _estado_catalog()
    programa = _programa_alimentar()
    presente = Comedor.objects.create(
        nombre="Presente", programa=programa, mes_ejecucion=-1
    )
    _set_estado(presente, catalogo["activo"], catalogo["en_proceso_renovacion"])
    ausente = Comedor.objects.create(
        nombre="Ausente", programa=programa, mes_ejecucion=3
    )
    _set_estado(ausente, catalogo["activo"], catalogo["en_ejecucion"])
    presente.refresh_from_db()
    ausente.refresh_from_db()
    return presente, ausente


def test_eliminar_lote_no_importado_borra_lote_filas_y_archivo(
    client_gestion, tmp_media, django_capture_on_commit_callbacks
):
    comedor = Comedor.objects.create(nombre="Comedor Eliminar")
    batch = _upload_csv(client_gestion, comedor)
    ErroresImportacion.objects.create(archivo_importado=batch, fila=3, mensaje="x")
    ruta_archivo = tmp_media / batch.archivo.name
    assert ruta_archivo.exists()
    assert ExitoImportacion.objects.filter(archivo_importado=batch).exists()

    with django_capture_on_commit_callbacks(execute=True):
        response = client_gestion.post(
            reverse("eliminar_archivo_importado", kwargs={"id_archivo": batch.id})
        )

    assert response.status_code == 302
    assert response.url == reverse("importarexpedientes_list")
    assert not ArchivosImportados.objects.filter(pk=batch.pk).exists()
    assert ExitoImportacion.objects.count() == 0
    assert ErroresImportacion.objects.count() == 0
    assert not ruta_archivo.exists()


def test_eliminar_lote_importado_no_borra_nada(client_gestion, tmp_media):
    comedor = Comedor.objects.create(nombre="Comedor Importado")
    batch = _upload_csv(client_gestion, comedor)
    client_gestion.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))

    response = client_gestion.post(
        reverse("eliminar_archivo_importado", kwargs={"id_archivo": batch.id}),
        follow=True,
    )

    assert ArchivosImportados.objects.filter(pk=batch.pk).exists()
    assert ExpedientePago.objects.count() == 1
    assert "primero deshac" in response.content.decode()


def _importar(client, comedor, mes_convenio, expediente_pago, mes_pago):
    batch = _upload_csv(
        client, comedor, mes_convenio, expediente_pago, mes_pago=mes_pago
    )
    client.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    batch.refresh_from_db()
    return batch


def test_deshacer_importacion_revierte_estados_y_mes_ejecucion(
    client_gestion, tmp_media
):
    presente, ausente = _comedores_con_estado_previo()
    _importar(client_gestion, presente, 3, "EX-2025-AGO", mes_pago="8")
    presente.refresh_from_db()
    ausente.refresh_from_db()
    estado_previo_presente = presente.ultimo_estado_id
    estado_previo_ausente = ausente.ultimo_estado_id
    assert (presente.mes_ejecucion, ausente.mes_ejecucion) == (3, 3)

    # La principal de septiembre cierra agosto: el ausente suma su ausencia.
    batch = _importar(client_gestion, presente, 4, "EX-2025-SEP", mes_pago="9")

    presente.refresh_from_db()
    ausente.refresh_from_db()
    assert presente.mes_ejecucion == 4
    assert ausente.mes_ejecucion == -1
    assert presente.historial_estados.count() == 3
    assert ausente.historial_estados.count() == 2
    assert batch.fecha_importacion is not None
    agosto = PeriodoPago.objects.get(ano=2025, mes=8)
    assert agosto.cerrado and agosto.cerrado_por_id == batch.pk

    response = client_gestion.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": batch.id}),
        follow=True,
    )

    presente.refresh_from_db()
    ausente.refresh_from_db()
    assert presente.ultimo_estado_id == estado_previo_presente
    assert presente.mes_ejecucion == 3
    assert presente.historial_estados.count() == 2
    assert ausente.ultimo_estado_id == estado_previo_ausente
    assert ausente.mes_ejecucion == 3
    assert ausente.historial_estados.count() == 1
    assert ExpedientePago.objects.count() == 1
    assert not CambioEstadoImportacion.objects.filter(archivo_importado=batch).exists()
    batch.refresh_from_db()
    assert batch.importacion_completada is False
    assert batch.fecha_importacion is None
    agosto.refresh_from_db()
    assert not agosto.cerrado and agosto.cerrado_por is None
    assert "2 comedores volvieron a su estado anterior" in response.content.decode()


def test_deshacer_importacion_revierte_duracion_convenio(client_gestion, tmp_media):
    presente, _ausente = _comedores_con_estado_previo()
    uploaded = SimpleUploadedFile(
        "doce.csv",
        _make_csv(presente.pk, 10, "EX-2025-DOCE", duracion_convenio=12).encode(),
        content_type="text/csv",
    )
    client_gestion.post(
        reverse("upload"), {"file": uploaded, "delimiter": ";", "has_header": True}
    )
    batch = ArchivosImportados.objects.latest("id")
    client_gestion.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    presente.refresh_from_db()
    assert (presente.mes_ejecucion, presente.duracion_convenio) == (10, 12)

    client_gestion.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": batch.id})
    )

    presente.refresh_from_db()
    assert (presente.mes_ejecucion, presente.duracion_convenio) == (-1, 6)


def test_deshacer_importacion_respeta_cambios_manuales(client_gestion, tmp_media):
    presente, ausente = _comedores_con_estado_previo()
    _importar(client_gestion, presente, 3, "EX-2025-AGO", mes_pago="8")
    presente.refresh_from_db()
    estado_previo_presente = presente.ultimo_estado_id
    batch = _importar(client_gestion, presente, 4, "EX-2025-SEP", mes_pago="9")
    catalogo = _estado_catalog()
    ausente.refresh_from_db()
    _set_estado(
        ausente, catalogo["inactivo"], catalogo["baja"], catalogo["no_renovacion"]
    )

    response = client_gestion.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": batch.id}),
        follow=True,
    )

    presente.refresh_from_db()
    assert presente.ultimo_estado_id == estado_previo_presente
    assert _estado_tuple(ausente) == (INACTIVO, BAJA, NO_RENOVACION_COMEDOR)
    assert ausente.historial_estados.count() == 3
    assert "1 comedores no se modificaron" in response.content.decode()


def test_deshacer_solo_permite_el_ultimo_lote_importado(client_gestion, tmp_media):
    _estado_catalog()
    comedor = Comedor.objects.create(
        nombre="Comedor Lotes", programa=_programa_alimentar()
    )
    primero = _importar(client_gestion, comedor, 1, "EX-1", mes_pago="8")
    segundo = _importar(client_gestion, comedor, 2, "EX-2", mes_pago="9")

    response = client_gestion.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": primero.id}),
        follow=True,
    )
    primero.refresh_from_db()
    assert primero.importacion_completada is True
    assert ExpedientePago.objects.count() == 2
    assert "Solo se puede deshacer el último lote" in response.content.decode()

    client_gestion.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": segundo.id})
    )
    client_gestion.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": primero.id})
    )
    primero.refresh_from_db()
    segundo.refresh_from_db()
    assert primero.importacion_completada is False
    assert segundo.importacion_completada is False
    assert ExpedientePago.objects.count() == 0


def test_deshacer_bloqueado_en_lote_importado_antes_del_cambio(
    client_gestion, tmp_media
):
    comedor = Comedor.objects.create(nombre="Comedor Viejo")
    batch = _upload_csv(client_gestion, comedor)
    client_gestion.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    ArchivosImportados.objects.filter(pk=batch.pk).update(fecha_importacion=None)

    detalle = client_gestion.get(
        reverse("importarexpediente_detail", kwargs={"id_archivo": batch.id})
    ).content.decode()
    response = client_gestion.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": batch.id}),
        follow=True,
    )

    assert "Deshacer importaci" not in detalle
    assert "no se puede deshacer" in detalle
    assert ExpedientePago.objects.count() == 1
    assert "no se puede deshacer" in response.content.decode()


def test_detalle_muestra_boton_segun_estado_del_lote(client_gestion, tmp_media):
    comedor = Comedor.objects.create(nombre="Comedor Botones")
    batch = _upload_csv(client_gestion, comedor)
    detalle_url = reverse("importarexpediente_detail", kwargs={"id_archivo": batch.id})

    sin_importar = client_gestion.get(detalle_url).content.decode()
    client_gestion.post(reverse("importar_datos", kwargs={"id_archivo": batch.id}))
    importado = client_gestion.get(detalle_url).content.decode()

    assert reverse("eliminar_archivo_importado", args=[batch.id]) in sin_importar
    assert reverse("borrar_datos_importados", args=[batch.id]) not in sin_importar
    assert reverse("borrar_datos_importados", args=[batch.id]) in importado
    assert reverse("eliminar_archivo_importado", args=[batch.id]) not in importado


def test_sin_permiso_de_gestion_no_puede_deshacer_ni_eliminar(client_logged, tmp_media):
    comedor = Comedor.objects.create(nombre="Comedor Sin Permiso")
    batch = _upload_csv(client_logged, comedor)

    detalle = client_logged.get(
        reverse("importarexpediente_detail", kwargs={"id_archivo": batch.id})
    ).content.decode()
    eliminar = client_logged.post(
        reverse("eliminar_archivo_importado", kwargs={"id_archivo": batch.id})
    )
    deshacer = client_logged.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": batch.id})
    )

    assert reverse("eliminar_archivo_importado", args=[batch.id]) not in detalle
    assert eliminar.status_code == 403
    assert deshacer.status_code == 403
    assert ArchivosImportados.objects.filter(pk=batch.pk).exists()
