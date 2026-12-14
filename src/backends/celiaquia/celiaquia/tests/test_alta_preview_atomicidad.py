"""Independent API probes for S5 and legacy compatibility."""

from io import BytesIO
import json
import time
from hashlib import sha256
import pytest
from openpyxl import Workbook
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core import signing
from celiaquia.models import Expediente, EstadoLegajo, RegistroErroneo
from celiaquia.tests.test_api_escrituras import _coordinador

pytestmark = pytest.mark.django_db
PREVIEW = "/api/celiaquia/expedientes/preview-excel/"
ALTA = "/api/celiaquia/expedientes/alta-excel/"
LEGACY = "/api/celiaquia/expedientes/"


def excel(value="invalid-document"):
    wb = Workbook()
    wb.active.append(["DOCUMENTO", "APELLIDO", "NOMBRE"])
    wb.active.append([value, "PEREZ", "ANA"])
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def upload(content, name="personas.xlsx"):
    return SimpleUploadedFile(
        name,
        content,
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


def snapshot():
    data = [
        list(model.objects.order_by("pk").values())
        for model in (Expediente, RegistroErroneo)
    ]
    return sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


@pytest.mark.parametrize(
    "case", ["other-user", "modified-bytes", "renamed", "expired", "tampered"]
)
def test_independent_rejected_preview_leaves_no_rows_or_files(
    client, settings, tmp_path, monkeypatch, case
):
    settings.MEDIA_ROOT = tmp_path / "media"
    actor = _coordinador("probe_actor")
    client.force_login(actor)
    content = excel()
    old_time = time.time()
    if case == "expired":
        with monkeypatch.context() as patch:
            patch.setattr(signing.time, "time", lambda: old_time - 7200)
            response = client.post(PREVIEW, {"excel_masivo": upload(content)})
    else:
        response = client.post(PREVIEW, {"excel_masivo": upload(content)})
    assert response.status_code == 200
    token = response.json()["preview_token"]
    assert response["Cache-Control"] == "private, no-store"
    if case == "other-user":
        client.force_login(_coordinador("other_actor"))
    if case == "modified-bytes":
        content = excel("second-invalid-document")
    if case == "tampered":
        token = token[:-1] + ("A" if token[-1] != "A" else "B")
    before = snapshot()
    result = client.post(
        ALTA,
        {
            "excel_masivo": upload(
                content, "renamed.xlsx" if case == "renamed" else "personas.xlsx"
            ),
            "preview_token": token,
        },
    )
    assert result.status_code == 400
    assert "Previsualizá el Excel seleccionado antes de guardar." in str(result.json())
    assert snapshot() == before
    assert not any(p.is_file() for p in settings.MEDIA_ROOT.rglob("*"))


def test_independent_storage_failure_rolls_back_and_cleans(
    client, settings, tmp_path, monkeypatch
):
    settings.MEDIA_ROOT = tmp_path / "media"
    actor = _coordinador("rollback")
    client.force_login(actor)
    EstadoLegajo.objects.get_or_create(nombre="DOCUMENTO_PENDIENTE")
    content = excel()
    response = client.post(PREVIEW, {"excel_masivo": upload(content)})
    assert response.status_code == 200
    before = snapshot()
    original = Expediente.save

    def fail_after_storage(self, *args, **kwargs):
        if "excel_masivo_cargado_en" in (kwargs.get("update_fields") or []):
            raise OSError("synthetic save failure")
        return original(self, *args, **kwargs)

    monkeypatch.setattr(Expediente, "save", fail_after_storage)
    with pytest.raises(OSError, match="synthetic save failure"):
        client.post(
            ALTA,
            {
                "excel_masivo": upload(content),
                "preview_token": response.json()["preview_token"],
            },
        )
    assert snapshot() == before
    assert not any(p.is_file() for p in settings.MEDIA_ROOT.rglob("*"))


def test_independent_new_save_preserves_legacy_created(client, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path / "media"
    client.force_login(_coordinador("save"))
    EstadoLegajo.objects.get_or_create(nombre="DOCUMENTO_PENDIENTE")
    legacy = client.post(
        LEGACY, {"numero_expediente": "LEGACY-001", "observaciones": "keep"}
    )
    assert legacy.status_code == 201
    old = Expediente.objects.get(pk=legacy.json()["id"])
    before = dict(Expediente.objects.filter(pk=old.pk).values().get())
    content = excel()
    response = client.post(PREVIEW, {"excel_masivo": upload(content)})
    assert response.status_code == 200
    assert Expediente.objects.count() == 1
    result = client.post(
        ALTA,
        {
            "numero_expediente": "NEW-001",
            "excel_masivo": upload(content),
            "preview_token": response.json()["preview_token"],
        },
    )
    assert result.status_code == 201
    new = Expediente.objects.get(pk=result.json()["expediente"]["id"])
    assert new.estado.nombre == "EN_ESPERA"
    assert dict(Expediente.objects.filter(pk=old.pk).values().get()) == before
    assert old.estado.nombre == "CREADO"


def test_independent_legacy_metadata_contract(client):
    client.force_login(_coordinador("compat"))
    response = client.post(
        LEGACY, {"numero_expediente": "METADATA-001", "observaciones": "legacy"}
    )
    assert response.status_code == 201
    data = response.json()
    obj = Expediente.objects.get(pk=data["id"])
    assert obj.estado.nombre == "CREADO"
    assert obj.numero_expediente == "METADATA-001"
    assert obj.observaciones == "legacy"
    assert not obj.excel_masivo
    assert obj.excel_masivo_procesado_en is None
    print("LEGACY CONTRACT", sorted(data.keys()), obj.estado.nombre)
