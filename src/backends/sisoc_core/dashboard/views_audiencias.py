"""Pantallas de audiencias exclusivamente para tableros."""

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.generic import TemplateView, View
from core.models import Provincia
from dashboard.forms_asignaciones import (
    AsignacionIndividualForm,
    AsignacionLoteForm,
    EditarAccesoForm,
    RevocarIndividualForm,
)
from dashboard.forms_audiencias import (
    AudienciaForm,
    MiembroIdForm,
    MiembroNombreForm,
    MiembrosLoteForm,
    usuarios_elegibles_para_audiencia,
)
from dashboard.models import AudienciaTableros, Tablero
from dashboard.paginado import paginar
from dashboard.services.administracion import (
    MAX_BUSQUEDA,
    buscar_personas,
    catalogo_acepta,
    detalle_audiencia,
    nombre_persona,
    resumen_audiencias,
)
from dashboard.services.gestion_concesiones import (
    agregar_concesiones_audiencia,
    editar_alcance,
    quitar_tablero,
    revocar_concesion_audiencia,
)
from dashboard.services.guia_administracion import pasos_guia
from dashboard.views_asignaciones import (
    EquipoDatosMixin,
    entero_de_get,
    mensaje_edicion,
    mensaje_lote,
)

MENSAJES_AUDIENCIA = {
    "renombrar": "Se cambió el nombre de la audiencia.",
    "agregar_miembro": "Se sumó el usuario a la audiencia.",
    "agregar_miembros": "Se sumaron los usuarios a la audiencia.",
    "quitar_miembro": "Se sacó al usuario de la audiencia.",
    "agregar_concesion": "Se sumó el tablero a la audiencia.",
    "revocar_concesion": "Se quitó el acceso de la audiencia.",
}


@method_decorator(never_cache, name="dispatch")
class AudienciasDatosView(EquipoDatosMixin, TemplateView):
    template_name = "dashboard_audiencias_datos.html"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        busqueda = self.request.GET.get("q", "").strip()[:MAX_BUSQUEDA]
        context.update(
            formulario=kwargs.get("formulario") or AudienciaForm(),
            busqueda=busqueda,
            hay_audiencias=AudienciaTableros.objects.exists(),
            audiencias=paginar(
                self.request,
                resumen_audiencias(busqueda),
                param="page",
                singular="audiencia",
                plural="audiencias",
            ),
            guia_pasos=pasos_guia("audiencias"),
        )
        return context

    def post(self, request, *args, **kwargs):
        formulario = AudienciaForm(request.POST)
        if formulario.is_valid():
            audiencia = formulario.save()
            messages.success(request, f"Se creó la audiencia {audiencia.nombre}.")
            return redirect("dashboard_audiencia_detalle", audiencia_id=audiencia.pk)
        return self.render_to_response(
            self.get_context_data(formulario=formulario), status=400
        )


def sumar_miembros(audiencia, usuarios):
    """Suma las personas que faltan y devuelve el mensaje (las que ya estaban no cambian)."""
    ya = set(audiencia.membresias.values_list("usuario_id", flat=True))
    for usuario in usuarios:
        audiencia.agregar_miembro(usuario)
    nuevas = sum(1 for u in usuarios if u.pk not in ya)
    estaban = len(usuarios) - nuevas
    if not nuevas:
        return "No se sumó a nadie: " + (
            "ya era de la audiencia." if estaban == 1 else "ya eran de la audiencia."
        )
    texto = (
        "Se sumó 1 usuario a la audiencia."
        if nuevas == 1
        else f"Se sumaron {nuevas} usuarios a la audiencia."
    )
    if estaban:
        texto += " 1 ya estaba." if estaban == 1 else f" {estaban} ya estaban."
    return texto


def texto_persona(usuario):
    nombre = nombre_persona(usuario)
    return nombre if nombre == usuario.username else f"{nombre} ({usuario.username})"


@method_decorator(never_cache, name="dispatch")
class BuscarMiembrosAudienciaView(EquipoDatosMixin, View):
    def get(self, request, audiencia_id):
        audiencia = get_object_or_404(AudienciaTableros, pk=audiencia_id)
        termino = request.GET.get("q", "").strip()
        if not 1 <= len(termino) <= 150:
            return JsonResponse({"results": []})
        usuarios = (
            buscar_personas(termino)
            .filter(pk__in=usuarios_elegibles_para_audiencia().values("pk"))
            .exclude(pk__in=audiencia.membresias.values("usuario_id"))
            .only("pk", "username", "first_name", "last_name")[:25]
        )
        return JsonResponse(
            {"results": [{"id": str(u.pk), "text": texto_persona(u)} for u in usuarios]}
        )


@method_decorator(never_cache, name="dispatch")
class AudienciaDetalleView(EquipoDatosMixin, TemplateView):
    template_name = "dashboard_audiencia_detalle.html"

    def audiencia(self):
        return get_object_or_404(AudienciaTableros, pk=self.kwargs["audiencia_id"])

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        audiencia = self.audiencia()
        busqueda_tableros = self.request.GET.get("qt", "").strip()[:MAX_BUSQUEDA]
        busqueda_personas = self.request.GET.get("qp", "").strip()[:MAX_BUSQUEDA]
        tableros, miembros, n_tableros, n_personas = detalle_audiencia(
            audiencia, busqueda_tableros, busqueda_personas
        )
        formulario = kwargs.get("formulario_concesion") or AsignacionLoteForm()
        formulario.ya_tiene = {
            item.tablero.pk: item.alcance for item in audiencia.tableros_que_da
        }
        context.update(
            audiencia=audiencia,
            formulario_nombre=kwargs.get("formulario_nombre")
            or AudienciaForm(instance=audiencia),
            formulario_miembro=kwargs.get("formulario_miembro") or MiembrosLoteForm(),
            formulario_concesion=formulario,
            n_personas=n_personas,
            n_tableros=n_tableros,
            busqueda_tableros=busqueda_tableros,
            busqueda_personas=busqueda_personas,
            tableros_que_da=paginar(
                self.request,
                tableros,
                param="tableros",
                singular="tablero",
                plural="tableros",
            ),
            miembros=paginar(
                self.request,
                miembros,
                param="personas",
                singular="usuario",
                plural="usuarios",
            ),
            provincias=Provincia.objects.order_by("nombre", "pk"),
            catalogo_acepta=catalogo_acepta(),
            guia_pasos=pasos_guia("audiencia"),
            error_operacion=kwargs.get("error_operacion", ""),
        )
        return context

    def post(self, request, *args, **kwargs):
        audiencia = self.audiencia()
        accion = request.POST.get("accion")
        por_tablero = {
            "agregar_lote": lambda: self.agregar_lote(request, audiencia),
            "editar": lambda: self.cambiar_tablero(request, audiencia, "editar"),
            "quitar_tablero": lambda: self.cambiar_tablero(
                request, audiencia, "quitar_tablero"
            ),
        }
        if accion in por_tablero:
            return por_tablero[accion]()
        formas = {
            "renombrar": lambda: AudienciaForm(request.POST, instance=audiencia),
            "agregar_miembro": lambda: MiembroNombreForm(request.POST),
            "agregar_miembros": lambda: MiembrosLoteForm(request.POST),
            "quitar_miembro": lambda: MiembroIdForm(request.POST),
            "agregar_concesion": lambda: AsignacionIndividualForm(request.POST),
            "revocar_concesion": lambda: RevocarIndividualForm(request.POST),
        }
        if accion not in formas:
            return self.render_to_response(
                self.get_context_data(error_operacion="Operación inválida."), status=400
            )
        form = formas[accion]()
        if not form.is_valid():
            return self.render_to_response(
                self.get_context_data(
                    error_operacion="Revise los datos de la operación.",
                    formulario_miembro=form if accion == "agregar_miembros" else None,
                    formulario_nombre=form if accion == "renombrar" else None,
                ),
                status=400,
            )
        datos = form.cleaned_data
        mensaje = MENSAJES_AUDIENCIA[accion]
        try:
            with transaction.atomic():
                audiencia = AudienciaTableros.objects.select_for_update().get(
                    pk=audiencia.pk
                )
                if accion == "renombrar":
                    audiencia.nombre = datos["nombre"]
                    audiencia.save(update_fields=["nombre"])
                elif accion == "agregar_miembro":
                    usuario = (
                        usuarios_elegibles_para_audiencia()
                        .filter(username=datos["username"])
                        .first()
                    )
                    if usuario is None:
                        raise ValidationError("El usuario no existe.")
                    audiencia.agregar_miembro(usuario)
                elif accion == "agregar_miembros":
                    mensaje = sumar_miembros(audiencia, datos["usuarios"])
                elif accion == "quitar_miembro":
                    usuario = get_object_or_404(get_user_model(), pk=datos["usuario"])
                    audiencia.quitar_miembro(usuario)
                elif accion == "agregar_concesion":
                    agregar_concesiones_audiencia(
                        audiencia,
                        datos["tablero"],
                        datos["tipo"],
                        [p.pk for p in datos["provincias"]],
                    )
                else:
                    revocar_concesion_audiencia(
                        audiencia, datos["tablero"], datos["concesion"]
                    )
        except ValidationError as exc:
            return self.render_to_response(
                self.get_context_data(
                    error_operacion=" ".join(exc.messages),
                    formulario_miembro=form if accion == "agregar_miembros" else None,
                ),
                status=400,
            )
        messages.success(request, mensaje)
        return redirect("dashboard_audiencia_detalle", audiencia_id=audiencia.pk)

    def cambiar_tablero(self, request, audiencia, accion):
        """Editar o quitar lo que la audiencia da en un tablero (afecta a todos sus usuarios)."""
        tablero = get_object_or_404(
            Tablero, pk=entero_de_get(request.POST.get("tablero", "")) or 0
        )
        try:
            if accion == "quitar_tablero":
                quitar_tablero(tablero, audiencia=audiencia)
                messages.success(request, f"Se quitó {tablero.nombre} de la audiencia.")
            else:
                formulario = EditarAccesoForm(request.POST)
                if not formulario.is_valid():
                    raise ValidationError(formulario.mensaje_error())
                altas, bajas = editar_alcance(
                    request,
                    tablero,
                    formulario.alcance(),
                    audiencia=audiencia,
                )
                messages.success(request, mensaje_edicion(altas, bajas, tablero.nombre))
        except ValidationError as exc:
            return self.render_to_response(
                self.get_context_data(error_operacion=" ".join(exc.messages)),
                status=400,
            )
        return redirect("dashboard_audiencia_detalle", audiencia_id=audiencia.pk)

    def agregar_lote(self, request, audiencia):
        formulario = AsignacionLoteForm(request.POST)
        error = "Revise los datos de la operación."
        if formulario.is_valid():
            try:
                conteo = formulario.guardar(request, audiencia=audiencia)
            except ValidationError as exc:
                error = " ".join(exc.messages)
            else:
                messages.success(request, mensaje_lote(*conteo))
                return redirect(
                    "dashboard_audiencia_detalle", audiencia_id=audiencia.pk
                )
        return self.render_to_response(
            self.get_context_data(
                formulario_concesion=formulario, error_operacion=error
            ),
            status=400,
        )
