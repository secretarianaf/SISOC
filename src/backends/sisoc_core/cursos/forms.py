from django import forms
from django.core.validators import URLValidator

from .models import Curso


class ProgramaForm(forms.Form):
    programa = forms.ChoiceField(
        choices=Curso.Programa.choices,
        widget=forms.Select(attrs={"class": "form-select"}),
    )


class CursoForm(forms.ModelForm):
    video_integrador = forms.URLField(
        required=False,
        help_text="Opcional. Agregá el enlace a un video que sintetice el curso.",
        max_length=500,
        assume_scheme="https",
        validators=[URLValidator(schemes=["http", "https"])],
    )

    class Meta:
        model = Curso
        fields = (
            "titulo",
            "descripcion",
            "presentacion",
            "objetivos",
            "recorrido",
            "video_integrador",
            "minimo_aciertos",
        )
        help_texts = {
            "titulo": "Usá un nombre breve que identifique el tema.",
            "descripcion": "Resumí en una o dos frases de qué trata el curso.",
            "presentacion": "Dale la bienvenida a quien cursa y explicá qué encontrará.",
            "objetivos": "Escribí un objetivo de aprendizaje por línea.",
            "recorrido": "Opcional. Escribí una etapa por línea, en el orden de cursada.",
            "minimo_aciertos": "Si se deja vacío, se exige el 60 % de aciertos.",
        }
        widgets = {
            name: forms.Textarea(attrs={"rows": 3})
            for name in ("descripcion", "presentacion", "objetivos", "recorrido")
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["minimo_aciertos"].widget.attrs["min"] = 1
        for field in self.fields.values():
            field.widget.attrs["class"] = "form-control"


class CursoPASForm(CursoForm):
    class Meta(CursoForm.Meta):
        fields = (*CursoForm.Meta.fields, "puntos")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["puntos"].required = True
        self.fields["puntos"].help_text = (
            "Ingresá un entero desde 0. Es el valor del curso para Formación PAS."
        )


class MaterialForm(forms.Form):
    titulo = forms.CharField(
        label="Título", max_length=200, help_text="Nombre que verá quien curse."
    )
    tipo = forms.ChoiceField(
        choices=(("", "Seleccioná el tipo"), ("pdf", "PDF"), ("video", "Video")),
        help_text="Para un video, ingresá un enlace. Para un PDF, subí el archivo o indicá su enlace.",
    )
    descripcion = forms.CharField(
        label="Descripción",
        required=False,
        widget=forms.Textarea(attrs={"rows": 2}),
        help_text="Opcional. Indicá qué tiene que leer o mirar la persona.",
    )
    url = forms.URLField(
        label="Enlace al material",
        required=False,
        help_text="Pegá la URL del video o del PDF en línea. Dejalo vacío si adjuntás un PDF.",
        max_length=500,
        assume_scheme="https",
        validators=[URLValidator(schemes=["http", "https"])],
    )
    archivo_pdf = forms.FileField(
        label="Subir PDF",
        required=False,
        help_text="Archivo .pdf de hasta 5 MB. Subí otro para reemplazar el guardado.",
        widget=forms.FileInput(attrs={"accept": "application/pdf,.pdf"}),
    )
    id = forms.UUIDField(widget=forms.HiddenInput, required=False)

    def __init__(self, *args, pdfs_existentes=(), **kwargs):
        super().__init__(*args, **kwargs)
        self.pdfs_existentes = pdfs_existentes

    def clean_archivo_pdf(self):
        archivo = self.cleaned_data["archivo_pdf"]
        if not archivo:
            return None
        if archivo.size > 5 * 1024 * 1024:
            raise forms.ValidationError("El PDF no puede superar los 5 MB.")
        cabecera = archivo.read(5)
        archivo.seek(0)
        if not archivo.name.lower().endswith(".pdf") or cabecera != b"%PDF-":
            raise forms.ValidationError("Seleccioná un archivo PDF válido.")
        return archivo

    def clean(self):
        data = super().clean()
        if "url" in self.errors or "archivo_pdf" in self.errors:
            return data
        tipo, url, archivo = (
            data.get(campo) for campo in ("tipo", "url", "archivo_pdf")
        )
        if archivo and (tipo != "pdf" or url):
            self.add_error(
                "archivo_pdf", "Para adjuntar un PDF, elegí PDF y dejá vacío el enlace."
            )
        elif tipo == "video" and not url:
            self.add_error("url", "Ingresá el enlace al video.")
        elif tipo == "pdf" and not (
            url or archivo or str(data.get("id")) in self.pdfs_existentes
        ):
            self.add_error("archivo_pdf", "Subí un PDF o ingresá su enlace.")
        return data


class PreguntaForm(forms.Form):
    enunciado = forms.CharField(
        max_length=500,
        help_text="Escribí la pregunta tal como se verá en la evaluación.",
    )
    opciones = forms.CharField(
        help_text="Una opción por línea.",
        widget=forms.Textarea(attrs={"rows": 3}),
    )
    correctas = forms.CharField(
        label="Respuestas correctas",
        help_text="Una respuesta correcta (por ejemplo, 2) genera selección simple. Varias (por ejemplo, 1, 3) generan selección múltiple.",
        max_length=200,
    )
    id = forms.UUIDField(widget=forms.HiddenInput, required=False)

    def clean_opciones(self):
        opciones = lineas(self.cleaned_data["opciones"])
        if len(opciones) < 2 or len(set(opciones)) != len(opciones):
            raise forms.ValidationError("Ingresá al menos dos opciones distintas.")
        return opciones

    def clean_correctas(self):
        try:
            correctas = [
                int(valor) for valor in self.cleaned_data["correctas"].split(",")
            ]
        except ValueError as exc:
            raise forms.ValidationError("Ingresá números separados por comas.") from exc
        if len(set(correctas)) != len(correctas) or min(correctas) < 1:
            raise forms.ValidationError("Indicá opciones distintas, numeradas desde 1.")
        return correctas

    def clean(self):
        data = super().clean()
        if data.get("opciones") and data.get("correctas"):
            if max(data["correctas"]) > len(data["opciones"]):
                self.add_error(
                    "correctas", "La respuesta debe corresponder a una opción."
                )
        return data


def lineas(texto):
    return [linea.strip() for linea in texto.splitlines() if linea.strip()]


MaterialesFormSet = forms.formset_factory(
    MaterialForm, can_delete=True, can_order=True, max_num=50, validate_max=True
)
PreguntasFormSet = forms.formset_factory(
    PreguntaForm, can_delete=True, can_order=True, max_num=100, validate_max=True
)
