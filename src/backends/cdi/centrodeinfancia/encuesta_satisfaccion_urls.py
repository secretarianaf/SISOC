"""Rutas públicas (sin login) de la Encuesta de satisfacción de CDI.

Fuera de ``/api/web/``, que exige sesión: van dentro del prefijo
``centrodeinfancia/`` del backend de CDI, como la DDJJ pública de PAS.
"""

from django.urls import path

from centrodeinfancia.views_encuesta_satisfaccion import (
    EncuestaCentrosView,
    EncuestaCortaView,
    EncuestaDepartamentosView,
    EncuestaEnlaceInvalidoView,
    EncuestaEnviarView,
    EncuestaIniciarView,
    EncuestaPaginaView,
    EncuestaSalasView,
)

PAGINA = "centrodeinfancia/encuesta-satisfaccion/"
PREFIJO = f"{PAGINA}api/"

urlpatterns = [
    # URL acortada nacional (prefijo encuesta-cdi/ en config/backends.json).
    path(
        "encuesta-cdi/",
        EncuestaCortaView.as_view(),
        name="cdi_encuesta_satisfaccion_corta",
    ),
    # La página del QR y de la URL acortada. Con React activo la sirve
    # centrodeinfancia.web_preview_encuesta_satisfaccion.
    path(PAGINA, EncuestaPaginaView.as_view(), name="cdi_encuesta_satisfaccion"),
    # Un solo segmento: nunca tapa las rutas de api/.
    path(
        f"{PAGINA}<slug:resto>/",
        EncuestaEnlaceInvalidoView.as_view(),
        name="cdi_encuesta_satisfaccion_enlace_invalido",
    ),
    path(
        f"{PREFIJO}iniciar",
        EncuestaIniciarView.as_view(),
        name="cdi_encuesta_satisfaccion_iniciar",
    ),
    path(
        f"{PREFIJO}departamentos",
        EncuestaDepartamentosView.as_view(),
        name="cdi_encuesta_satisfaccion_departamentos",
    ),
    path(
        f"{PREFIJO}centros",
        EncuestaCentrosView.as_view(),
        name="cdi_encuesta_satisfaccion_centros",
    ),
    path(
        f"{PREFIJO}salas",
        EncuestaSalasView.as_view(),
        name="cdi_encuesta_satisfaccion_salas",
    ),
    path(
        f"{PREFIJO}enviar",
        EncuestaEnviarView.as_view(),
        name="cdi_encuesta_satisfaccion_enviar",
    ),
]
