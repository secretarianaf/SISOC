"""Rutas de ``/api/web/cdf/`` de la carga masiva de preinscriptos (#3024).

Ver ``centrodefamilia.web_api_carga_masiva``.
"""

from django.urls import path

from centrodefamilia.web_api_carga_masiva import (
    CargaMasivaDetailWebView,
    CargaMasivaEdicionesWebView,
    CargaMasivaFilaWebView,
    CargaMasivaListWebView,
)

urlpatterns = [
    path(
        "carga-masiva/",
        CargaMasivaListWebView.as_view(),
        name="web_cdf_carga_masiva_list",
    ),
    path(
        "carga-masiva/<int:pk>/",
        CargaMasivaDetailWebView.as_view(),
        name="web_cdf_carga_masiva_detail",
    ),
    path(
        "carga-masiva/<int:pk>/filas/<int:fila_id>/",
        CargaMasivaFilaWebView.as_view(),
        name="web_cdf_carga_masiva_fila",
    ),
    path(
        "carga-masiva/<int:pk>/ediciones/",
        CargaMasivaEdicionesWebView.as_view(),
        name="web_cdf_carga_masiva_ediciones",
    ),
]
