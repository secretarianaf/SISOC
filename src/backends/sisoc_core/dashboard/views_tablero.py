"""B · Ficha de un tablero: quién lo ve y dar acceso desde ahí."""

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404, redirect
from django.urls import reverse
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.generic import TemplateView

from core.models import Provincia
from dashboard.forms_asignaciones import (
    AsignacionMasivaForm,
    DarAudienciaForm,
    EditarAccesoForm,
)
from dashboard.forms_audiencias import AudienciaForm
from dashboard.models import AudienciaTableros, Tablero
from dashboard.services.administracion import accesos_tablero, catalogo_acepta
from dashboard.services.gestion_concesiones import (
    asignar_a_varias_personas,
    editar_alcance,
    quitar_tablero,
)
from dashboard.services.guia_administracion import pasos_guia
from dashboard.views_asignaciones import (
    EquipoDatosMixin,
    entero_de_get,
    mensaje_edicion,
    mensaje_lote,
)


def sujeto_de(valor):
    """'u:<id>' → {"usuario": ...}, 'a:<id>' → {"audiencia": ...}; si no, 404."""
    tipo, _, numero = (valor or "").partition(":")
    pk = entero_de_get(numero) or 0
    if tipo == "u":
        return {"usuario": get_object_or_404(get_user_model(), pk=pk)}
    if tipo == "a":
        return {"audiencia": get_object_or_404(AudienciaTableros, pk=pk)}
    raise ValidationError("Operación inválida.")


def editar_o_quitar(request, tablero, accion):
    """Lápiz o tacho de una fila: devuelve el mensaje."""
    sujeto = sujeto_de(request.POST.get("sujeto"))
    if accion == "quitar_tablero":
        quitar_tablero(tablero, **sujeto)
        return f"Se quitó el acceso a {tablero.nombre}."
    formulario = EditarAccesoForm(request.POST)
    if not formulario.is_valid():
        raise ValidationError("Revise los datos de la operación.")
    return mensaje_edicion(
        *editar_alcance(request, tablero, formulario.alcance(), **sujeto),
        tablero.nombre,
    )


@method_decorator(never_cache, name="dispatch")
class AccesosTableroView(EquipoDatosMixin, TemplateView):
    template_name = "dashboard_accesos_tablero.html"

    def tablero(self):
        return get_object_or_404(Tablero, pk=self.kwargs["tablero_id"])

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        tablero = self.tablero()
        # Recién creada desde esta ficha: el panel "Dárselo" abre con ella elegida
        nueva = AudienciaTableros.objects.filter(
            pk=self.request.GET.get("audiencia_nueva") or None
        ).first()
        context.update(
            tablero=tablero,
            audiencia_nueva=nueva,
            formulario_crear=kwargs.get("formulario_crear")
            or AudienciaForm(auto_id="crear_%s"),
            **accesos_tablero(tablero),
            formulario_personas=kwargs.get("formulario_personas")
            or AsignacionMasivaForm(auto_id="per_%s"),
            formulario_audiencia=kwargs.get("formulario_audiencia")
            or DarAudienciaForm(
                auto_id="aud_%s", initial={"audiencia": nueva.pk} if nueva else None
            ),
            provincias=Provincia.objects.order_by("nombre", "pk"),
            catalogo_acepta=catalogo_acepta(),
            guia_pasos=pasos_guia("tablero"),
        )
        return context

    def crear_audiencia(self, request, tablero):
        """Crea la audiencia y vuelve a la ficha con ella elegida para darle el tablero."""
        formulario = AudienciaForm(request.POST, auto_id="crear_%s")
        if not formulario.is_valid():
            return self.render_to_response(
                self.get_context_data(
                    error_operacion="Revise el nombre de la audiencia.",
                    formulario_crear=formulario,
                ),
                status=400,
            )
        audiencia = formulario.save()
        messages.success(
            request,
            f"Se creó la audiencia {audiencia.nombre}. Ya está elegida abajo: "
            "elegí qué parte de los datos y tocá «Dárselo a la audiencia». "
            "Las personas se le suman desde la audiencia.",
        )
        return redirect(
            reverse("dashboard_accesos_tablero", args=[tablero.pk])
            + f"?audiencia_nueva={audiencia.pk}#b-aud"
        )

    def post(self, request, tablero_id):
        tablero = self.tablero()
        accion = request.POST.get("accion")
        if accion == "crear_audiencia":
            return self.crear_audiencia(request, tablero)
        formulario_audiencia = formulario_personas = None
        try:
            if accion == "dar_personas":
                formulario_personas = AsignacionMasivaForm(
                    request.POST, auto_id="per_%s"
                )
                if not formulario_personas.is_valid():
                    raise ValidationError("Revise los datos de la operación.")
                if list(formulario_personas.cleaned_data["tableros"]) != [tablero]:
                    raise ValidationError("Operación inválida.")
                mensaje = mensaje_lote(
                    *asignar_a_varias_personas(
                        request, formulario_personas.cleaned_data
                    ),
                    len(formulario_personas.cleaned_data["usuarios"]),
                )
            elif accion == "agregar_lote":
                formulario_audiencia = DarAudienciaForm(request.POST, auto_id="aud_%s")
                if not formulario_audiencia.is_valid():
                    raise ValidationError("Revise los datos de la operación.")
                if list(formulario_audiencia.cleaned_data["tableros"]) != [tablero]:
                    raise ValidationError("Operación inválida.")
                audiencia = formulario_audiencia.cleaned_data["audiencia"]
                conteo = formulario_audiencia.guardar(request, audiencia=audiencia)
                mensaje = f"{audiencia.nombre}: " + mensaje_lote(*conteo)
            elif accion in ("editar", "quitar_tablero"):
                mensaje = editar_o_quitar(request, tablero, accion)
            else:
                raise ValidationError("Operación inválida.")
        except ValidationError as exc:
            return self.render_to_response(
                self.get_context_data(
                    error_operacion=" ".join(exc.messages),
                    formulario_audiencia=formulario_audiencia,
                    formulario_personas=formulario_personas,
                ),
                status=400,
            )
        messages.success(request, mensaje)
        return redirect("dashboard_accesos_tablero", tablero_id=tablero.pk)
