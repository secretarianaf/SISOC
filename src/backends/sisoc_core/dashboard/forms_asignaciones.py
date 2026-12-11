"""Validación de asignaciones individuales disponibles."""

from django import forms
from django.contrib.auth import get_user_model

from core.models import Provincia
from dashboard.models import AudienciaTableros, ConcesionTablero, Tablero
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


SIN_GRUPO = "Enlaces directos del menú"


class AsignacionLoteForm(forms.Form):
    """Lote: tableros × alcance. La plantilla lo muestra por pasos, con casillas (D2).

    ``ya_tiene`` ({tablero_id: alcance}) marca en las casillas lo que el sujeto ya ve.
    """

    tableros = forms.ModelMultipleChoiceField(
        queryset=Tablero.objects.order_by("nombre", "pk"),
        widget=forms.CheckboxSelectMultiple,
        error_messages={"required": "Elegí al menos un tablero."},
    )
    tipo = forms.ChoiceField(
        choices=ConcesionTablero.Tipo.choices,
        label="Qué parte de los datos",
        initial=ConcesionTablero.Tipo.NACIONAL,
        widget=forms.RadioSelect,
    )
    provincias = forms.ModelMultipleChoiceField(
        queryset=Provincia.objects.order_by("nombre", "pk"),
        required=False,
        widget=forms.CheckboxSelectMultiple,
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

    ya_tiene = None

    def _marcados(self, campo):
        valor = self[campo].value() or []
        return {str(v.pk if hasattr(v, "pk") else v) for v in valor}

    def tipo_elegido(self):
        return str(self["tipo"].value() or ConcesionTablero.Tipo.NACIONAL)

    def grupos_tableros(self):
        """Tableros agrupados como el menú: [{nombre, n, subgrupos: [{nombre, tableros}]}]."""
        marcados, ya = self._marcados("tableros"), self.ya_tiene or {}
        grupos = {}
        for tablero in Tablero.objects.order_by(
            "grupo_menu", "subgrupo_menu", "orden", "nombre", "pk"
        ):
            grupo = tablero.grupo_menu or SIN_GRUPO
            prefijo = f"{tablero.grupo_menu} - "
            corto = (
                tablero.nombre[len(prefijo) :]
                if tablero.grupo_menu and tablero.nombre.startswith(prefijo)
                else tablero.nombre
            )
            grupos.setdefault(grupo, {}).setdefault(
                tablero.subgrupo_menu or "", []
            ).append(
                {
                    "tablero": tablero,
                    "corto": corto,
                    "marcado": str(tablero.pk) in marcados,
                    "ya": ya.get(tablero.pk, ""),
                }
            )
        orden = sorted(grupos, key=lambda g: (g != SIN_GRUPO, g.lower()))
        return [
            {
                "nombre": grupo,
                "n": sum(len(l) for l in grupos[grupo].values()),
                "subgrupos": [
                    {"nombre": sub, "tableros": grupos[grupo][sub]}
                    for sub in sorted(grupos[grupo], key=lambda s: (s != "", s.lower()))
                ],
            }
            for grupo in orden
        ]

    def opciones_provincias(self):
        marcadas = self._marcados("provincias")
        return [
            (provincia, str(provincia.pk) in marcadas)
            for provincia in self.fields["provincias"].queryset
        ]

    def guardar(self, request, **sujeto):
        """Devuelve (creadas, existentes)."""
        return agregar_lote_concesiones(request, self.cleaned_data, **sujeto)


MAX_PERSONAS = 100
MAX_ASIGNACIONES = 1000


class AsignacionMasivaForm(AsignacionLoteForm):
    """H2 · El mismo acceso para varias personas a la vez."""

    usuarios = forms.Field(
        label="Personas",
        help_text="Buscalas por nombre, apellido, usuario o email, o pegá una lista.",
        widget=forms.SelectMultiple(attrs={"class": "select2"}),
    )

    def clean_usuarios(self):
        valores = (
            self.fields["usuarios"].widget.value_from_datadict(
                self.data, self.files, self.add_prefix("usuarios")
            )
            or []
        )
        if len(valores) > MAX_PERSONAS:
            raise forms.ValidationError(f"Elegí hasta {MAX_PERSONAS} personas por vez.")
        if not valores or any(
            not v.isascii() or not v.isdecimal() or len(v) > 18 or int(v) <= 0
            for v in valores
        ):
            raise forms.ValidationError("Elegí personas válidas.")
        ids = list(dict.fromkeys(int(v) for v in valores))
        usuarios = get_user_model().objects.in_bulk(ids)
        self.fields["usuarios"].widget.choices = [
            (str(pk), usuarios[pk].get_full_name().strip() or usuarios[pk].username)
            for pk in ids
            if pk in usuarios
        ]
        if len(usuarios) != len(ids):
            raise forms.ValidationError("Elegí personas válidas.")
        return [usuarios[pk] for pk in ids]

    def clean(self):
        datos = super().clean()
        if self.errors:
            return datos
        territorios = {
            ConcesionTablero.Tipo.PROVINCIA: len(datos.get("provincias") or ()),
            ConcesionTablero.Tipo.CDI: len(datos.get("cdis") or ()),
        }.get(datos["tipo"], 1)
        total = len(datos["usuarios"]) * len(datos["tableros"]) * territorios
        if total > MAX_ASIGNACIONES:
            raise forms.ValidationError(
                f"El máximo por vez es {MAX_ASIGNACIONES} asignaciones "
                f"(esto daría {total}: personas × tableros × provincias o CDI)."
            )
        return datos


class DarAudienciaForm(AsignacionLoteForm):
    """B3 · Dar el tablero a una audiencia (todas sus personas lo reciben)."""

    audiencia = forms.ModelChoiceField(
        queryset=AudienciaTableros.objects.order_by("nombre", "pk"),
        label="Audiencia",
        empty_label=None,
        widget=forms.RadioSelect,
        error_messages={"required": "Elegí una audiencia."},
    )
