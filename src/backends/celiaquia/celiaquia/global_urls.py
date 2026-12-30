"""Rutas globales cuyo dominio funcional pertenece a Celiaquía."""

from django.urls import path

from celiaquia.canonical_report import canonical_report
from celiaquia.decorators import permisos_con_sesion

urlpatterns = [
    path(
        "reporter-provincias/",
        permisos_con_sesion(["celiaquia.view_reporte_provincias"])(canonical_report),
        name="reporter_provincias",
    ),
]
