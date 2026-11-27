"""Rutas públicas (sin login) de la Encuesta de satisfacción de CDI.

Fuera de ``/api/web/``, que exige sesión: van dentro del prefijo
``centrodeinfancia/`` del backend de CDI, como la DDJJ pública de PAS.
"""

from django.urls import path

from centrodeinfancia.views_encuesta_satisfaccion import (
    EncuestaCentrosView,
    EncuestaDepartamentosView,
    EncuestaEnviarView,
    EncuestaIniciarView,
    EncuestaSalasView,
)

PREFIJO = "centrodeinfancia/encuesta-satisfaccion/api/"

urlpatterns = [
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
