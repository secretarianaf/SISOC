from django.contrib.auth.decorators import login_required
from django.urls import path

from dashboard.views import (
    DashboardView,
    TableroEmbedView,
    TableroProgresarCursoView,
)
from dashboard.views_datos import AdministracionDatosView
from dashboard.views_audiencias import (
    AudienciasDatosView,
    AudienciaDetalleView,
    BuscarMiembrosAudienciaView,
)
from dashboard.views_masiva import AsignacionMasivaView, BuscarPersonasDatosView
from dashboard.views_tablero import AccesosTableroView
from dashboard.views_pegado import ResolverCDIsDatosView, ResolverUsuariosDatosView
from dashboard.views_selector_cdi import BuscarCDIView, SeleccionarCDIView
from dashboard.views_alcance_celiaquia import AlcanceCeliaquiaView, AlcanceTableroView
from dashboard.views_asignaciones import (
    BuscarUsuariosDatosView,
    AsignacionesUsuarioView,
)

urlpatterns = [
    path(
        "dashboard/administracion/datos/cdi/buscar/",
        BuscarCDIView.as_view(),
        name="dashboard_buscar_cdis",
    ),
    path(
        "interno/tableros/celiaquia/alcance/",
        AlcanceCeliaquiaView.as_view(),
        name="dashboard_alcance_celiaquia",
    ),
    # Después de la de Celiaquía, que conserva su nombre de ruta.
    path(
        "interno/tableros/<slug:codigo>/alcance/",
        AlcanceTableroView.as_view(),
        name="dashboard_alcance_tablero",
    ),
    path(
        "dashboard/administracion/datos/cdi/resolver/",
        ResolverCDIsDatosView.as_view(),
        name="dashboard_resolver_cdis_datos",
    ),
    path(
        "dashboard/administracion/datos/cdi/<str:tipo>/<int:sujeto_id>/",
        SeleccionarCDIView.as_view(),
        name="dashboard_seleccionar_cdis",
    ),
    path(
        "dashboard/administracion/datos/audiencias/",
        AudienciasDatosView.as_view(),
        name="dashboard_audiencias_datos",
    ),
    path(
        "dashboard/administracion/datos/audiencias/<int:audiencia_id>/",
        AudienciaDetalleView.as_view(),
        name="dashboard_audiencia_detalle",
    ),
    path(
        "dashboard/administracion/datos/audiencias/<int:audiencia_id>/miembros/buscar/",
        BuscarMiembrosAudienciaView.as_view(),
        name="dashboard_buscar_miembros_audiencia",
    ),
    path(
        "dashboard/administracion/datos/usuarios/",
        BuscarUsuariosDatosView.as_view(),
        name="dashboard_buscar_usuarios_datos",
    ),
    path(
        "dashboard/administracion/datos/usuarios/asignar/",
        AsignacionMasivaView.as_view(),
        name="dashboard_asignar_usuarios_datos",
    ),
    path(
        "dashboard/administracion/datos/usuarios/buscar/",
        BuscarPersonasDatosView.as_view(),
        name="dashboard_buscar_personas_datos",
    ),
    path(
        "dashboard/administracion/datos/usuarios/resolver/",
        ResolverUsuariosDatosView.as_view(),
        name="dashboard_resolver_usuarios_datos",
    ),
    path(
        "dashboard/administracion/datos/usuarios/<int:usuario_id>/",
        AsignacionesUsuarioView.as_view(),
        name="dashboard_asignaciones_usuario",
    ),
    path(
        "dashboard/administracion/datos/tableros/<int:tablero_id>/",
        AccesosTableroView.as_view(),
        name="dashboard_accesos_tablero",
    ),
    path(
        "dashboard/administracion/datos/",
        AdministracionDatosView.as_view(),
        name="dashboard_administracion_datos",
    ),
    path(
        "dashboard/centro-de-familia",
        login_required(DashboardView.as_view()),
        name="dashboard",
    ),
    # Antes que "dashboard/<slug>/": si no, el slug la tomaría como un tablero embebido.
    path(
        "dashboard/progresar-curso-obligatorio/",
        login_required(TableroProgresarCursoView.as_view()),
        name="dashboard_tablero_progresar_curso",
    ),
    path(
        "dashboard/<slug:slug>/",
        login_required(TableroEmbedView.as_view()),
        name="dashboard_tablero",
    ),
]
