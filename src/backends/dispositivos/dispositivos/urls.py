from django.urls import path
from core.decorators import permissions_all_required, permissions_any_required
from dispositivos.views import (
    DispositivoCreateView,
    DispositivoUpdateView,
    DispositivoDeleteView,
    DispositivoDarDeBajaView,
    DispositivoReactivarView,
    DispositivoListView,
    DispositivoMapView,
    DispositivoLocationView,
    DispositivoLocationPreviewView,
    DispositivoDetailView,
    DispositivoDocumentacionView,
)

MAPA_PERMISSIONS = [
    "dispositivos.view_dispositivo",
    "dispositivos.ver_mapa_dispositivo",
]


urlpatterns = [
    path(
        "dispositivos/ubicacion/previsualizar/",
        permissions_any_required(
            ["dispositivos.add_dispositivo", "dispositivos.change_dispositivo"]
        )(DispositivoLocationPreviewView.as_view()),
        name="dispositivos_previsualizar_ubicacion",
    ),
    path(
        "dispositivos/mapa/",
        permissions_all_required(MAPA_PERMISSIONS)(DispositivoMapView.as_view()),
        name="dispositivos_mapa",
    ),
    path(
        "dispositivos/<int:pk>/ubicacion/",
        permissions_all_required(MAPA_PERMISSIONS)(DispositivoLocationView.as_view()),
        name="dispositivos_ubicacion",
    ),
    path(
        "dispositivos/crear",
        permissions_any_required(["dispositivos.add_dispositivo"])(
            DispositivoCreateView.as_view()
        ),
        name="dispositivos_crear",
    ),
    path(
        "dispositivos/<int:pk>/",
        permissions_any_required(["dispositivos.view_dispositivo"])(
            DispositivoDetailView.as_view()
        ),
        name="dispositivos_detalle",
    ),
    # Documentos guardados: alcance territorial y permiso, nunca /media/ (#3068).
    path(
        "dispositivos/<int:pk>/documentacion/<str:campo>/",
        permissions_any_required(
            ["dispositivos.view_dispositivo", "dispositivos.change_dispositivo"]
        )(DispositivoDocumentacionView.as_view()),
        name="dispositivos_documentacion",
    ),
    path(
        "dispositivos/<int:pk>/editar",
        permissions_any_required(["dispositivos.change_dispositivo"])(
            DispositivoUpdateView.as_view()
        ),
        name="dispositivos_editar",
    ),
    path(
        "dispositivos/<int:pk>/eliminar",
        permissions_any_required(["dispositivos.delete_dispositivo"])(
            DispositivoDeleteView.as_view()
        ),
        name="dispositivos_eliminar",
    ),
    # Baja lógica y reactivación (RN-18): la misma regla que la eliminación.
    path(
        "dispositivos/<int:pk>/dar-de-baja",
        permissions_any_required(["dispositivos.delete_dispositivo"])(
            DispositivoDarDeBajaView.as_view()
        ),
        name="dispositivos_dar_de_baja",
    ),
    path(
        "dispositivos/<int:pk>/reactivar",
        permissions_any_required(["dispositivos.delete_dispositivo"])(
            DispositivoReactivarView.as_view()
        ),
        name="dispositivos_reactivar",
    ),
    path(
        "dispositivos/",
        permissions_any_required(["dispositivos.view_dispositivo"])(
            DispositivoListView.as_view()
        ),
        name="dispositivos_listar",
    ),
]
