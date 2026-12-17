"""Página pública de la Encuesta de satisfacción de CDI (sin login).

Es la segunda página de entrada del build de ``apps/sisoc``
(``encuesta-cdi.html``), separada de ``index.html`` para que se cargue rápido
en un celular. No hay permisos: cualquiera la abre por QR o URL acortada. Los
datos los pide a la API pública (``centrodeinfancia.views_encuesta_satisfaccion``).

Como las demás entradas, hereda la vista nativa de la misma URL, que sin React
muestra "La encuesta no está disponible" (T-15). Los assets son el mismo build
congelado que ``centrodeinfancia.web_preview``.
"""

from pathlib import Path

from django.urls import path
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie

from centrodeinfancia.web_preview import (
    BUILD_ASSETS,
    PUBLIC_ASSETS,
    ReactAssetView,
    _frozen_assets,
    index_response,
)
from centrodeinfancia.views_encuesta_satisfaccion import EncuestaPaginaView

PAGINA = "encuesta-cdi.html"


@method_decorator(ensure_csrf_cookie, name="dispatch")
class EncuestaSatisfaccionEntry(EncuestaPaginaView):
    """Devuelve la página congelada; el CSRF queda listo para el envío."""

    index_bytes = b""

    def get(self, request, *args, **kwargs):
        return index_response(request, self.index_bytes)


def encuesta_satisfaccion_preview_patterns(build_directory):
    """Congela ``encuesta-cdi.html`` de un build local de ``apps/sisoc``."""
    original = Path(build_directory)
    root = original.resolve(strict=True)
    pagina = root / PAGINA
    if original.is_symlink() or not pagina.is_file() or pagina.is_symlink():
        raise ValueError("La encuesta CDI requiere un encuesta-cdi.html fijo")
    index_bytes = (
        pagina.read_text(encoding="utf-8")
        .replace(BUILD_ASSETS, PUBLIC_ASSETS)
        .encode("utf-8")
    )
    entrada = EncuestaSatisfaccionEntry.as_view(index_bytes=index_bytes)
    return [
        path("centrodeinfancia/encuesta-satisfaccion/", entrada),
        path(
            "centrodeinfancia/react/<path:asset_path>",
            ReactAssetView.as_view(assets=_frozen_assets(root)),
        ),
    ]
