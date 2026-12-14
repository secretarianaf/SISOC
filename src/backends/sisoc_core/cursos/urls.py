from django.urls import path

from .api_views import CursoDetalleAPI, CursosCatalogoAPI
from .views import (
    CursoEditorView,
    CursoEstadoView,
    CursoPDFView,
    CursoPrevisualizarView,
    CursoPublicarView,
    CursosView,
    ProgramaView,
)

urlpatterns = [
    path("", ProgramaView.as_view(), name="cursos_programas"),
    path("programa/<slug:programa>/", CursosView.as_view(), name="cursos_listar"),
    path(
        "programa/<slug:programa>/crear/",
        CursoEditorView.as_view(),
        name="cursos_crear",
    ),
    path(
        "<int:pk>/materiales/<uuid:material_id>/pdf/",
        CursoPDFView.as_view(),
        name="cursos_descargar_pdf",
    ),
    path("<int:pk>/estado/", CursoEstadoView.as_view(), name="cursos_estado"),
    path("<int:pk>/publicar/", CursoPublicarView.as_view(), name="cursos_publicar"),
    path("<int:pk>/editar/", CursoEditorView.as_view(), name="cursos_editar"),
    path(
        "<int:pk>/previsualizar/",
        CursoPrevisualizarView.as_view(),
        name="cursos_previsualizar",
    ),
]


api_urlpatterns = [
    path("", CursosCatalogoAPI.as_view(), name="cursos_api_catalogo"),
    path("<int:pk>/", CursoDetalleAPI.as_view(), name="cursos_api_detalle"),
]
