"""Administración de asignaciones individuales para el equipo de Datos."""

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth.mixins import LoginRequiredMixin, UserPassesTestMixin
from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404, redirect
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.generic import TemplateView

from core.models import Provincia
from dashboard.forms_asignaciones import (
    AsignacionMasivaForm,
    AsignacionIndividualForm,
    AsignacionLoteForm,
    EditarAccesoForm,
    RevocarIndividualForm,
)
from dashboard.models import Tablero
from dashboard.paginado import paginar
from dashboard.services.administracion import (
    MAX_BUSQUEDA,
    audiencias_de_usuario,
    buscar_personas,
    catalogo_acepta,
    nombre_persona,
    resumen_acceso_usuario,
    resumir_personas,
)
from dashboard.services.equipo_datos import puede_administrar_tableros
from dashboard.services.gestion_concesiones import (
    agregar_concesiones,
    editar_alcance,
    quitar_tablero,
    revocar_concesion,
)
from dashboard.services.guia_administracion import pasos_guia


class EquipoDatosMixin(LoginRequiredMixin, UserPassesTestMixin):
    raise_exception = True

    def test_func(self):
        return puede_administrar_tableros(self.request.user)


def entero_de_get(valor):
    """Id positivo de un parámetro GET, o None si no es un número razonable."""
    return (
        int(valor)
        if valor.isascii() and valor.isdecimal() and len(valor) <= 18
        else None
    )


def mensaje_edicion(altas, bajas, nombre_tablero):
    if not altas and not bajas:
        return f"Sin cambios en {nombre_tablero}."
    partes = []
    if altas:
        partes.append(
            f"{altas} {'asignación nueva' if altas == 1 else 'asignaciones nuevas'}"
        )
    if bajas:
        partes.append(f"{bajas} {'quitada' if bajas == 1 else 'quitadas'}")
    return f"Se actualizó el acceso a {nombre_tablero}: " + " y ".join(partes) + "."


def mensaje_lote(creadas, existentes, personas=None):
    para = ""
    if personas:
        para = " para 1 persona" if personas == 1 else f" para {personas} personas"
    if not creadas:
        return "No se agregó nada: " + (
            "la asignación ya estaba."
            if existentes == 1
            else f"las {existentes} asignaciones ya estaban."
        )
    texto = f"Listo: {creadas} {'asignación nueva' if creadas == 1 else 'asignaciones nuevas'}{para}."
    if existentes:
        texto += (
            " 1 ya estaba y se dejó como estaba."
            if existentes == 1
            else f" {existentes} ya estaban y se dejaron como estaban."
        )
    return texto


@method_decorator(never_cache, name="dispatch")
class BuscarUsuariosDatosView(EquipoDatosMixin, TemplateView):
    """C · Personas: búsqueda por usuario, nombre, apellido o email; una fila por persona."""

    template_name = "dashboard_buscar_usuarios_datos.html"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        busqueda = self.request.GET.get("q", "").strip()[:MAX_BUSQUEDA]
        tablero_id = entero_de_get(self.request.GET.get("tablero", ""))
        situacion = self.request.GET.get("situacion", "")
        if situacion not in ("con", "sin"):
            situacion = ""
        usuarios = buscar_personas(busqueda, tablero_id, situacion)
        pagina = paginar(
            self.request, usuarios, param="page", singular="persona", plural="personas"
        )
        pagina.object_list = resumir_personas(pagina.object_list)
        context.update(
            busqueda=busqueda,
            tablero_id=tablero_id,
            situacion=situacion,
            tableros=Tablero.objects.order_by("nombre", "pk").only("pk", "nombre"),
            pagina=pagina,
            formulario_masivo=kwargs.get("formulario_masivo") or AsignacionMasivaForm(),
            catalogo_acepta=catalogo_acepta(),
            guia_pasos=pasos_guia("personas"),
        )
        return context


@method_decorator(never_cache, name="dispatch")
class AsignacionesUsuarioView(EquipoDatosMixin, TemplateView):
    """D · Accesos de una persona: qué ve hoy, editar, quitar y sumar tableros."""

    template_name = "dashboard_asignaciones_usuario.html"

    def usuario(self):
        return get_object_or_404(get_user_model(), pk=self.kwargs["usuario_id"])

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        usuario = self.usuario()
        resumen = resumen_acceso_usuario(usuario)
        formulario = kwargs.get("formulario") or AsignacionLoteForm()
        formulario.ya_tiene = {
            fila.tablero.pk: (fila.propias.alcance if fila.propias else "por audiencia")
            for fila in resumen
        }
        context.update(
            usuario_objetivo=usuario,
            nombre_objetivo=nombre_persona(usuario),
            formulario=formulario,
            error_operacion=kwargs.get("error_operacion", ""),
            errores_legacy=kwargs.get("errores_legacy"),
            filas=paginar(
                self.request,
                resumen,
                param="tableros",
                singular="tablero",
                plural="tableros",
            ),
            audiencias=paginar(
                self.request,
                audiencias_de_usuario(usuario),
                param="audiencias",
                singular="audiencia",
                plural="audiencias",
            ),
            provincias=Provincia.objects.order_by("nombre", "pk"),
            catalogo_acepta=catalogo_acepta(),
            guia_pasos=pasos_guia("persona"),
        )
        return context

    def post(self, request, *args, **kwargs):
        usuario = self.usuario()
        accion = request.POST.get("accion")
        if accion in ("editar", "quitar_tablero"):
            return self.cambiar_tablero(request, usuario, accion)
        formularios = {
            "agregar": AsignacionIndividualForm,
            "agregar_lote": AsignacionLoteForm,
            "revocar": RevocarIndividualForm,
        }
        clase = formularios.get(accion)
        formulario = clase(request.POST) if clase else None
        lote = formulario if accion == "agregar_lote" else None
        if formulario is None or not formulario.is_valid():
            return self.render_to_response(
                self.get_context_data(
                    formulario=lote,
                    errores_legacy=formulario.errors if accion == "agregar" else None,
                    error_operacion="Revise los datos de la operación.",
                ),
                status=400,
            )
        datos = formulario.cleaned_data
        try:
            if accion == "agregar_lote":
                messages.success(
                    request, mensaje_lote(*formulario.guardar(request, usuario=usuario))
                )
            elif accion == "agregar":
                agregar_concesiones(
                    usuario,
                    datos["tablero"],
                    datos["tipo"],
                    [p.pk for p in datos["provincias"]],
                )
                messages.success(request, "Se agregaron los accesos.")
            else:
                revocar_concesion(usuario, datos["tablero"], datos["concesion"])
                messages.success(request, f"Se quitó el acceso a {datos['tablero']}.")
        except ValidationError as exc:
            return self.render_to_response(
                self.get_context_data(
                    formulario=lote, error_operacion=" ".join(exc.messages)
                ),
                status=400,
            )
        return redirect("dashboard_asignaciones_usuario", usuario_id=usuario.pk)

    def cambiar_tablero(self, request, usuario, accion):
        """Editar (D3) o quitar todo lo propio en un tablero (D1)."""
        tablero_id = request.POST.get("tablero", "")
        tablero = get_object_or_404(Tablero, pk=entero_de_get(tablero_id) or 0)
        try:
            if accion == "quitar_tablero":
                quitar_tablero(tablero, usuario=usuario)
                messages.success(request, f"Se quitó el acceso a {tablero.nombre}.")
            else:
                formulario = EditarAccesoForm(request.POST)
                if not formulario.is_valid():
                    raise ValidationError(formulario.mensaje_error())
                altas, bajas = editar_alcance(
                    request,
                    tablero,
                    formulario.alcance(),
                    usuario=usuario,
                )
                messages.success(request, mensaje_edicion(altas, bajas, tablero.nombre))
        except ValidationError as exc:
            return self.render_to_response(
                self.get_context_data(error_operacion=" ".join(exc.messages)),
                status=400,
            )
        return redirect("dashboard_asignaciones_usuario", usuario_id=usuario.pk)
