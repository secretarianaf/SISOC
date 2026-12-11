from django import forms
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator

from importarexpediente.models import (
    TIPO_LOTE_CHOICES,
    TIPO_LOTE_COMPLEMENTARIO,
    TIPO_LOTE_PRINCIPAL,
    ArchivosImportados,
)
from importarexpediente.periodos import SIN_PRINCIPAL, principales_para_complementar


class ImportFileForm(forms.Form):
    file = forms.FileField(
        label="Archivo CSV o XLSX",
        validators=[FileExtensionValidator(["csv", "xlsx"])],
        widget=forms.ClearableFileInput(
            attrs={"accept": ".csv,.xlsx"},
        ),
    )

    def clean_file(self):
        f = self.cleaned_data["file"]
        max_size = getattr(settings, "FILE_UPLOAD_MAX_MEMORY_SIZE", 10 * 1024 * 1024)
        if f.size > max_size:
            raise ValidationError("El archivo supera el tamaño permitido.")
        return f


class CSVUploadForm(ImportFileForm):
    tipo_lote = forms.ChoiceField(
        choices=TIPO_LOTE_CHOICES,
        initial=TIPO_LOTE_PRINCIPAL,
        required=False,
        label="Tipo de lote",
        help_text=(
            "Principal: el lote base del período (uno por mes de pago). "
            "Complementario: suma comedores a un período que ya tiene principal."
        ),
    )
    lote_principal = forms.ModelChoiceField(
        queryset=ArchivosImportados.objects.none(),
        required=False,
        label="Lote principal",
        empty_label="Elegí la principal (solo para complementarios)",
        help_text="Solo principales importadas de períodos abiertos.",
        error_messages={
            "invalid_choice": (
                "La principal elegida ya no admite complementarios: su período "
                "está cerrado o la importación se deshizo. Para cargar un "
                "complementario de un período cerrado, primero deshacé la "
                "principal del período siguiente, cargá el complementario y "
                "volvé a cargar esa principal."
            )
        },
    )
    motivo_complementario = forms.CharField(
        required=False,
        label="Motivo del complementario",
        widget=forms.Textarea(attrs={"rows": 2}),
        help_text="Por qué se carga este complementario.",
    )
    delimiter = forms.ChoiceField(
        choices=[(",", "Coma (,)"), (";", "Punto y coma (;)")],
        initial=",",
        label="Delimitador",
    )
    has_header = forms.BooleanField(
        required=False, initial=True, label="Incluye cabecera"
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["lote_principal"].queryset = principales_para_complementar()
        self.fields["lote_principal"].label_from_instance = (
            lambda lote: f"{lote.periodo} · {lote.numero_expediente_pago or 'Sin número'}"
            f" · {lote.archivo.name.rsplit('/', 1)[-1]}"
        )

    def clean_tipo_lote(self):
        return self.cleaned_data.get("tipo_lote") or TIPO_LOTE_PRINCIPAL

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("tipo_lote") == TIPO_LOTE_COMPLEMENTARIO:
            if not cleaned.get("lote_principal") and "lote_principal" not in (
                self.errors
            ):
                self.add_error("lote_principal", SIN_PRINCIPAL)
            if not (cleaned.get("motivo_complementario") or "").strip():
                self.add_error(
                    "motivo_complementario",
                    "Indicá el motivo por el que se carga el complementario.",
                )
        else:
            cleaned["lote_principal"] = None
            cleaned["motivo_complementario"] = ""
        return cleaned


class AcreditacionUploadForm(ImportFileForm):
    pass
