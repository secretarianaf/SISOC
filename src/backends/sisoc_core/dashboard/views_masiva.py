"""H2 · Dar acceso a varias personas a la vez (pantalla Personas)."""

from django.contrib import messages
from django.core.exceptions import ValidationError
from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.decorators import method_decorator
from django.utils.http import url_has_allowed_host_and_scheme
from django.views import View
from django.views.decorators.cache import never_cache

from dashboard.forms_asignaciones import AsignacionMasivaForm
from dashboard.services.administracion import buscar_personas
from dashboard.services.gestion_concesiones import asignar_a_varias_personas
from dashboard.views_asignaciones import (
    BuscarUsuariosDatosView,
    EquipoDatosMixin,
    mensaje_lote,
)
from dashboard.views_audiencias import texto_persona


def _destino(request):
    siguiente = request.POST.get("next", "")
    if siguiente and url_has_allowed_host_and_scheme(
        siguiente, allowed_hosts={request.get_host()}, require_https=request.is_secure()
    ):
        return siguiente
    return reverse("dashboard_buscar_usuarios_datos")


@method_decorator(never_cache, name="dispatch")
class AsignacionMasivaView(BuscarUsuariosDatosView):
    """POST: el mismo acceso para varias personas; con error vuelve a Personas con el panel abierto."""

    http_method_names = ["post"]

    def post(self, request):
        formulario = AsignacionMasivaForm(request.POST)
        error = "Revise los datos de la operación."
        if formulario.is_valid():
            try:
                creadas, existentes = asignar_a_varias_personas(
                    request, formulario.cleaned_data
                )
            except ValidationError as exc:
                error = " ".join(exc.messages)
            else:
                messages.success(
                    request,
                    mensaje_lote(
                        creadas, existentes, len(formulario.cleaned_data["usuarios"])
                    ),
                )
                return redirect(_destino(request))
        return self.render_to_response(
            self.get_context_data(formulario_masivo=formulario, error_operacion=error),
            status=400,
        )


@method_decorator(never_cache, name="dispatch")
class BuscarPersonasDatosView(EquipoDatosMixin, View):
    """Buscador de personas (select2): nombre, apellido, usuario o email."""

    def get(self, request):
        termino = request.GET.get("q", "").strip()
        if not 1 <= len(termino) <= 150:
            return JsonResponse({"results": []})
        usuarios = buscar_personas(termino).only(
            "pk", "username", "first_name", "last_name"
        )[:25]
        return JsonResponse(
            {"results": [{"id": str(u.pk), "text": texto_persona(u)} for u in usuarios]}
        )
