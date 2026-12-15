from django.contrib import admin
from unfold.contrib.filters.admin import RangeDateTimeFilter

from core.admin_base import SisocModelAdmin
from dispositivos.models import Dispositivo


@admin.register(Dispositivo)
class DispositivoAdmin(SisocModelAdmin):
    list_display = (
        "nombre_institucion",
        "tipo_dispositivo",
        "provincia",
        "municipio",
        "estado",
        "created_at",
    )
    list_select_related = ("provincia", "municipio")
    search_fields = (
        "=id",
        "nombre_institucion",
        "razon_social",
        "cuit_institucion",
    )
    # ``estado`` es de solo lectura: cambia con Dar de baja / Reactivar (RN-06).
    readonly_fields = ("estado", "fecha_baja")
    list_filter = (
        "estado",
        "tipo_dispositivo",
        "modalidad_funcionamiento",
        "provincia",
        ("created_at", RangeDateTimeFilter),
    )
