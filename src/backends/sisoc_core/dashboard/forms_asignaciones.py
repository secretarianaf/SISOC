"""Validación de asignaciones individuales disponibles."""

from django import forms

from core.models import Provincia
from dashboard.models import ConcesionTablero, Tablero
from dashboard.services.gestion_concesiones import agregar_lote_concesiones

MAX_CDIS = 100


class AsignacionIndividualForm(forms.Form):
    tablero = forms.ModelChoiceField(queryset=Tablero.objects.all())
    tipo = forms.ChoiceField(
        choices=(
            (ConcesionTablero.Tipo.NACIONAL, "Nacional"),
            (ConcesionTablero.Tipo.PROVINCIA, "Provincial"),
        ),
        label="Alcance",
    )
    provincias = forms.ModelMultipleChoiceField(
        queryset=Provincia.objects.all(), required=False
    )

    def clean(self):
        datos = super().clean()
        tipo = datos.get("tipo")
        provincias = datos.get("provincias")
        if tipo == ConcesionTablero.Tipo.PROVINCIA and not provincias:
            self.add_error("provincias", "Seleccione al menos una provincia.")
        if tipo == ConcesionTablero.Tipo.NACIONAL and provincias:
            self.add_error("provincias", "El alcance nacional no admite provincias.")
        return datos


class RevocarIndividualForm(forms.Form):
    tablero = forms.ModelChoiceField(queryset=Tablero.objects.all())
    concesion = forms.IntegerField(min_value=1)


class EditarAccesoForm(forms.Form):
    """Todo lo que un sujeto tiene en un tablero (ventana Editar).

    ``tipos`` dice qué partes están marcadas (pueden ser varias); de cada una llegan sus
    valores. Lo que no se cambió llega igual que antes y el servicio no lo toca.
    Todo vacío es válido: significa "quitar el acceso a este tablero".
    """

    tipos = forms.MultipleChoiceField(
        choices=ConcesionTablero.Tipo.choices, required=False
    )
    provincias = forms.ModelMultipleChoiceField(
        queryset=Provincia.objects.all(), required=False
    )
    cdis = forms.TypedMultipleChoiceField(coerce=int, required=False, choices=())
    # La ventana lo pone solo cuando se desmarcó todo y se avisó "se quita el acceso":
    # un pedido incompleto (página vieja, error de red) nunca borra todo.
    quitar_todo = forms.BooleanField(required=False)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.is_bound:
            valores = self.data.getlist("cdis") if hasattr(self.data, "getlist") else []
            unicos = list(dict.fromkeys(valores))
            self._demasiados_cdis = len(unicos) > MAX_CDIS
            self.fields["cdis"].choices = [
                (valor, valor)
                for valor in unicos[:MAX_CDIS]
                if valor.isascii() and valor.isdecimal() and len(valor) <= 19
            ]

    def mensaje_error(self):
        """Los errores del pedido en una línea, para mostrarlos arriba de la pantalla."""
        return " ".join(
            mensaje for errores in self.errors.values() for mensaje in errores
        )

    def clean(self):
        datos = super().clean()
        if getattr(self, "_demasiados_cdis", False):
            # Los que pasan del tope no están entre las opciones: se explica el tope.
            self.errors.pop("cdis", None)
            self.add_error("cdis", f"Seleccione hasta {MAX_CDIS} CDI.")
        tipos = set(datos.get("tipos") or ())
        if not tipos and not datos.get("quitar_todo"):
            raise forms.ValidationError(
                "No llegó qué dejar marcado: no se cambió nada. Recargue la página."
            )
        if ConcesionTablero.Tipo.PROVINCIA not in tipos and datos.get("provincias"):
            self.add_error("provincias", "Marque Algunas provincias para elegirlas.")
        if ConcesionTablero.Tipo.CDI not in tipos and datos.get("cdis"):
            self.add_error("cdis", "Marque Algunos CDI para elegirlos.")
        return datos

    def alcance(self):
        """Lo pedido para ``editar_alcance``."""
        datos = self.cleaned_data
        tipos = set(datos["tipos"])
        return {
            "nacional": ConcesionTablero.Tipo.NACIONAL in tipos,
            "provincias": (
                [provincia.pk for provincia in datos["provincias"]]
                if ConcesionTablero.Tipo.PROVINCIA in tipos
                else []
            ),
            "cdis": (
                list(dict.fromkeys(datos["cdis"]))
                if ConcesionTablero.Tipo.CDI in tipos
                else []
            ),
        }


class AsignacionLoteForm(forms.Form):
    tableros = forms.ModelMultipleChoiceField(
        queryset=Tablero.objects.order_by("nombre", "pk"),
        widget=forms.SelectMultiple(attrs={"class": "select2"}),
    )
    tipo = forms.ChoiceField(choices=ConcesionTablero.Tipo.choices, label="Alcance")
    provincias = forms.ModelMultipleChoiceField(
        queryset=Provincia.objects.order_by("nombre", "pk"),
        required=False,
        widget=forms.SelectMultiple(attrs={"class": "select2"}),
    )
    cdis = forms.TypedMultipleChoiceField(
        label="CDI",
        coerce=int,
        required=False,
        widget=forms.SelectMultiple(attrs={"class": "select2"}),
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.is_bound:
            valores = self["cdis"].value() or []
            self.fields["cdis"].choices = [
                (valor, f"CDI {valor}")
                for valor in dict.fromkeys(valores[:100])
                if valor.isascii() and valor.isdecimal() and len(valor) <= 19
            ]

    def clean(self):
        datos = super().clean()
        for nombre in ("tableros", "provincias", "cdis"):
            valores = (
                self.fields[nombre].widget.value_from_datadict(
                    self.data, self.files, self.add_prefix(nombre)
                )
                or []
            )
            if len(valores) > 100 or len(set(valores)) != len(valores):
                self.add_error(nombre, "Seleccione hasta 100 opciones sin repetir.")
        tipo = datos.get("tipo")
        for campo, alcance in (
            ("provincias", ConcesionTablero.Tipo.PROVINCIA),
            ("cdis", ConcesionTablero.Tipo.CDI),
        ):
            if campo not in datos or not tipo:
                continue
            if tipo == alcance and not datos[campo]:
                self.add_error(campo, "Seleccione al menos una opción.")
            elif tipo != alcance and datos[campo]:
                self.add_error(campo, "Este alcance no admite esta selección.")
        return datos

    def guardar(self, request, **sujeto):
        agregar_lote_concesiones(request, self.cleaned_data, **sujeto)
