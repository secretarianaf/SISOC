"""Campos operativos del catálogo mantenidos por el equipo de Datos."""

from django import forms

from dashboard.models import Tablero


class TableroOperativoForm(forms.ModelForm):
    class Meta:
        model = Tablero
        fields = ("nombre", "activo", "visible_menu")
        help_texts = {
            "nombre": "Nombre visible en el menú y en el encabezado del tablero.",
            "activo": "Inactivo: nadie lo ve, aunque tenga acceso asignado.",
            "visible_menu": (
                "Ocultarlo saca el enlace del menú, pero quien tenga acceso puede "
                "entrar con el link directo."
            ),
        }
