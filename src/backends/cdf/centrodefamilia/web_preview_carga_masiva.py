"""React entries of the CDF bulk preinscription screens (issue #3024).

Same contract as ``centrodefamilia.web_preview``: each entry keeps the native
URL and guard (``permissions_any_required`` with the bulk upload role, then the
native view's own lookup: a missing batch or row answers 404, a bad history
page too) and only then answers its GET with the frozen React ``index.html``.
The row edit of a confirmed batch or of a removed row keeps the native
redirect and message. Every POST, download and the RENAPER endpoint stay
native: they have no entry here.
"""

from pathlib import Path

from django.urls import path
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie

from centrodefamilia.access import ROLE_CDF_CARGA_MASIVA_PERMISSION
from centrodefamilia.views.carga_masiva import (
    CargaMasivaDetailView,
    CargaMasivaEdicionesView,
    CargaMasivaFilaEditarView,
    CargaMasivaListView,
)
from centrodefamilia.web_preview import (
    BUILD_ASSETS,
    PUBLIC_ASSETS,
    ReactAssetView,
    _frozen_assets,
    _list_entry_get,
    _object_entry_get,
    index_response,
)
from core.decorators import permissions_any_required

BASE = "centrodefamilia/beneficiarios/carga-masiva/"


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CargaMasivaListEntry(CargaMasivaListView):
    """History and upload entry (a bad page answers 404, as the native list)."""

    index_bytes = b""
    get = _list_entry_get


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CargaMasivaDetailEntry(CargaMasivaDetailView):
    """Batch preview entry; a missing batch answers 404."""

    index_bytes = b""
    get = _object_entry_get


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CargaMasivaFilaEntry(CargaMasivaFilaEditarView):
    """Row edit entry; the native redirect of a closed batch or removed row runs first."""

    index_bytes = b""

    def get(self, request, *args, **kwargs):
        fila = self.get_object()
        if not fila.carga.esta_pendiente or fila.quitada:
            return super().get(request, *args, **kwargs)
        return index_response(request, self.index_bytes)


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CargaMasivaEdicionesEntry(CargaMasivaEdicionesView):
    """Edit log entry; a missing batch answers 404."""

    index_bytes = b""
    get = _object_entry_get


def _entry(view_class, index_bytes):
    return permissions_any_required([ROLE_CDF_CARGA_MASIVA_PERMISSION])(
        view_class.as_view(index_bytes=index_bytes)
    )


def cdf_carga_masiva_preview_patterns(build_directory):
    """Freeze an explicit local ``apps/sisoc`` build for the bulk upload screens."""
    original = Path(build_directory)
    root = original.resolve(strict=True)
    index = root / "index.html"
    if original.is_symlink() or not index.is_file() or index.is_symlink():
        raise ValueError("CDF preview requires a regular fixed index.html")
    index_bytes = (
        index.read_text(encoding="utf-8")
        .replace(BUILD_ASSETS, PUBLIC_ASSETS)
        .encode("utf-8")
    )
    return [
        path(BASE, _entry(CargaMasivaListEntry, index_bytes)),
        path(f"{BASE}<int:pk>/", _entry(CargaMasivaDetailEntry, index_bytes)),
        path(
            f"{BASE}<int:pk>/filas/<int:fila_id>/editar/",
            _entry(CargaMasivaFilaEntry, index_bytes),
        ),
        path(
            f"{BASE}<int:pk>/ediciones/",
            _entry(CargaMasivaEdicionesEntry, index_bytes),
        ),
        path(
            "centrodefamilia/react/<path:asset_path>",
            ReactAssetView.as_view(assets=_frozen_assets(root)),
        ),
    ]
