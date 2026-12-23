from django.urls import path

from .api_constructor import (
    AccesoConstructorAPI,
    AccionConstructorAPI,
    DescargarAdjuntoConstructorAPI,
    DetalleConstructorAPI,
    HistorialConstructorAPI,
    ListaConstructorAPI,
    SubirAdjuntoConstructorAPI,
)

urlpatterns = [
    path("", ListaConstructorAPI.as_view(), name="cursos_constructor_lista"),
    path("acceso/", AccesoConstructorAPI.as_view(), name="cursos_constructor_acceso"),
    path(
        "<int:pk>/", DetalleConstructorAPI.as_view(), name="cursos_constructor_detalle"
    ),
    path(
        "<int:pk>/acciones/",
        AccionConstructorAPI.as_view(),
        name="cursos_constructor_accion",
    ),
    path(
        "<int:pk>/historial/",
        HistorialConstructorAPI.as_view(),
        name="cursos_constructor_historial",
    ),
    path(
        "<int:pk>/adjuntos/",
        SubirAdjuntoConstructorAPI.as_view(),
        name="cursos_constructor_subir",
    ),
    path(
        "<int:pk>/adjuntos/<uuid:archivo_id>/",
        DescargarAdjuntoConstructorAPI.as_view(),
        name="cursos_constructor_adjunto",
    ),
]
