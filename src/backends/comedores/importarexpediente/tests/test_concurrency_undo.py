"""MySQL regression tests for concurrent undo operations."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event, current_thread

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import close_old_connections, connection, transaction
from django.db.models.query import QuerySet
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from comedores.models import Comedor
from importarexpediente.models import (
    ArchivosImportados,
    BloqueoImportacion,
    CambioEstadoImportacion,
    PeriodoPago,
)
from importarexpediente import views
from importarexpediente.services import bloquear_importaciones
from importarexpediente.tests.test_import_flow import _make_csv, _upload_csv

pytestmark = pytest.mark.mysql_compat


@pytest.mark.django_db(transaction=True)
def test_bloqueo_se_crea_y_serializa_al_iniciar_sin_fila():
    if connection.vendor != "mysql":
        pytest.skip("Requires real MySQL row locking")
    BloqueoImportacion.objects.all().delete()
    acquired, attempted, second_acquired, proceed = Event(), Event(), Event(), Event()

    def first():
        close_old_connections()
        try:
            with transaction.atomic():
                bloquear_importaciones()
                acquired.set()
                assert proceed.wait(15)
        finally:
            close_old_connections()

    def second():
        close_old_connections()
        try:
            with transaction.atomic():
                attempted.set()
                bloquear_importaciones()
                second_acquired.set()
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=2) as pool:
        one = pool.submit(first)
        try:
            assert acquired.wait(15)
            two = pool.submit(second)
            assert attempted.wait(15)
            assert not second_acquired.wait(3)
        finally:
            proceed.set()
        one.result(timeout=30)
        two.result(timeout=30)
    assert second_acquired.is_set()
    assert BloqueoImportacion.objects.count() == 1


@pytest.mark.django_db(transaction=True)
def test_undo_preserva_cambio_concurrente_de_mes(monkeypatch):
    if connection.vendor != "mysql":
        pytest.skip("Requires real MySQL row locking")
    user = get_user_model().objects.create_user(username="concurrent-undo")
    user.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="importarexpediente",
            codename="change_archivosimportados",
        )
    )
    comedor = Comedor.objects.create(nombre="Concurrent", mes_ejecucion=4)
    batch = ArchivosImportados.objects.create(
        usuario=user,
        archivo="test.csv",
        importacion_completada=True,
        fecha_importacion=timezone.now(),
        periodo=PeriodoPago.objects.create(ano=2026, mes=9),
    )
    CambioEstadoImportacion.objects.create(
        archivo_importado=batch,
        comedor=comedor,
        mes_ejecucion_anterior=3,
        mes_ejecucion_nuevo=4,
    )
    waiting, proceed = Event(), Event()
    update = QuerySet.update

    def delayed_update(queryset, **kwargs):
        if queryset.model is Comedor and current_thread().name.startswith("undo"):
            waiting.set()
            assert proceed.wait(15)
        return update(queryset, **kwargs)

    monkeypatch.setattr(QuerySet, "update", delayed_update)

    def undo():
        close_old_connections()
        client = Client()
        client.force_login(user)
        try:
            return client.post(reverse("borrar_datos_importados", args=[batch.pk]))
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="undo") as pool:
        result = pool.submit(undo)
        try:
            if not waiting.wait(30):
                pytest.fail(f"Undo did not reach update: {result.result(timeout=5)}")
            Comedor.all_objects.filter(pk=comedor.pk).update(mes_ejecucion=99)
        finally:
            proceed.set()
        assert result.result(timeout=30).status_code == 302

    batch.refresh_from_db()
    assert not batch.importacion_completada
    comedor.refresh_from_db()
    assert comedor.mes_ejecucion == 99


@pytest.mark.django_db(transaction=True)
def test_deshacer_se_serializa_con_otra_importacion(monkeypatch, settings, tmp_path):
    if connection.vendor != "mysql":
        pytest.skip("Requires real MySQL row locking")
    settings.MEDIA_ROOT = tmp_path
    user = get_user_model().objects.create_user(username="batch-order")
    user.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="importarexpediente",
            codename="change_archivosimportados",
        )
    )
    client = Client()
    client.force_login(user)
    first = _upload_csv(
        client, Comedor.objects.create(nombre="first"), expediente_pago="EX-1"
    )
    client.post(reverse("importar_datos", args=[first.pk]))
    first.refresh_from_db()
    assert first.importacion_completada
    second = _upload_csv(
        client,
        Comedor.objects.create(nombre="second"),
        expediente_pago="EX-2",
        mes_pago="octubre",
    )
    assert first.pk != second.pk
    assert first.periodo.clave[1] == 9
    assert second.periodo.clave[1] == 10
    checked, proceed, imported = Event(), Event(), Event()
    original = views.motivo_no_deshacer_importacion

    def pause_after_check(batch):
        result = original(batch)
        if current_thread().name.startswith("undo-order"):
            checked.set()
            assert proceed.wait(15)
        return result

    monkeypatch.setattr(views, "motivo_no_deshacer_importacion", pause_after_check)

    def post(route, pk, signal=None):
        close_old_connections()
        worker_client = Client()
        worker_client.force_login(user)
        try:
            response = worker_client.post(reverse(route, args=[pk]))
            if signal:
                signal.set()
            return response.status_code
        finally:
            close_old_connections()

    with ThreadPoolExecutor(
        max_workers=1, thread_name_prefix="undo-order"
    ) as undo_pool:
        with ThreadPoolExecutor(
            max_workers=1, thread_name_prefix="import-order"
        ) as import_pool:
            undo = undo_pool.submit(post, "borrar_datos_importados", first.pk)
            try:
                assert checked.wait(15)
                importing = import_pool.submit(
                    post, "importar_datos", second.pk, imported
                )
                assert not imported.wait(3), "Import committed during an in-flight undo"
            finally:
                proceed.set()
            assert undo.result(timeout=30) == 302
            assert importing.result(timeout=30) == 302
    first.refresh_from_db()
    second.refresh_from_db()
    assert not first.importacion_completada
    assert second.importacion_completada


@pytest.mark.django_db(transaction=True)
def test_subidas_concurrentes_solo_crean_una_principal(monkeypatch, settings, tmp_path):
    if connection.vendor != "mysql":
        pytest.skip("Requires real MySQL row locking")
    settings.MEDIA_ROOT = tmp_path
    user = get_user_model().objects.create_user(username="principales-concurrentes")
    comedor = Comedor.objects.create(nombre="Dos subidas")
    checked, proceed, second_attempted, second_finished = (
        Event(),
        Event(),
        Event(),
        Event(),
    )
    original = views.motivo_rechazo_lote

    def pause_after_check(*args, **kwargs):
        result = original(*args, **kwargs)
        if current_thread().name.startswith("first-upload"):
            assert result is None
            checked.set()
            assert proceed.wait(15)
        return result

    monkeypatch.setattr(views, "motivo_rechazo_lote", pause_after_check)

    def upload(expediente, attempted=None, finished=None):
        close_old_connections()
        try:
            client = Client()
            client.force_login(user)
            archivo = SimpleUploadedFile(
                f"{expediente}.csv",
                _make_csv(comedor.pk, expediente_pago=expediente).encode("utf-8"),
                content_type="text/csv",
            )
            if attempted:
                attempted.set()
            response = client.post(
                reverse("upload"),
                {"file": archivo, "delimiter": ";", "has_header": True},
            )
            if finished:
                finished.set()
            return response
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=1, thread_name_prefix="first-upload") as one:
        with ThreadPoolExecutor(
            max_workers=1, thread_name_prefix="second-upload"
        ) as two:
            first = one.submit(upload, "EX-PRINCIPAL-PRIMERA")
            try:
                assert checked.wait(15)
                second = two.submit(
                    upload, "EX-PRINCIPAL-SEGUNDA", second_attempted, second_finished
                )
                assert second_attempted.wait(15)
                assert not second_finished.wait(
                    3
                ), "Se guardó otra principal sin esperar"
            finally:
                proceed.set()
            assert first.result(timeout=30)["Location"] == reverse(
                "importarexpedientes_list"
            )
            assert second.result(timeout=30)["Location"] == reverse("upload")

    assert (
        ArchivosImportados.objects.get().numero_expediente_pago
        == "EX-PRINCIPAL-PRIMERA"
    )
