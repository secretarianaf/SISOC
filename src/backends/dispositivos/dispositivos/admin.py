from django.contrib import admin
from unfold.contrib.filters.admin import RangeDateTimeFilter

from core.admin_base import SisocModelAdmin
from dispositivos.models import Dispositivo
from dispositivos.services import delete_dispositivo, validar_proteccion_dispositivos


@admin.register(Dispositivo)
class DispositivoAdmin(SisocModelAdmin):
    exclude = ("deleted_at", "deleted_by")
    list_display = (
        "nombre_institucion",
        "tipo_dispositivo",
        "provincia",
        "municipio",
        "created_at",
    )
    list_select_related = ("provincia", "municipio")
    search_fields = (
        "=id",
        "nombre_institucion",
        "razon_social",
        "cuit_institucion",
    )
    list_filter = (
        "tipo_dispositivo",
        "modalidad_funcionamiento",
        "provincia",
        ("created_at", RangeDateTimeFilter),
    )

    def delete_model(self, request, obj):
        delete_dispositivo(obj, user=request.user)

    def delete_queryset(self, request, queryset):
        validar_proteccion_dispositivos(queryset, queryset.db)
        queryset.delete(user=request.user)
