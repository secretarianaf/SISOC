from io import BytesIO

from django.contrib import messages
from django.contrib.auth.mixins import PermissionRequiredMixin
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, Http404, HttpResponseBadRequest
from django.shortcuts import get_object_or_404, redirect
from django.views.generic import DetailView, FormView, TemplateView, View

from .forms import ProgramaForm
from .models import Curso, CursoPDF
from .services import (
    cambiar_estado_curso,
    formularios_curso,
    guardar_borrador,
    publicar_curso,
)


class ProgramaView(PermissionRequiredMixin, FormView):
    permission_required = "cursos.view_curso"
    template_name = "cursos/programas.html"
    form_class = ProgramaForm

    def form_valid(self, form):
        return redirect("cursos_listar", programa=form.cleaned_data["programa"])


class CursosView(PermissionRequiredMixin, TemplateView):
    permission_required = "cursos.view_curso"
    template_name = "cursos/lista.html"

    def get_context_data(self, **kwargs):
        contexto = super().get_context_data(**kwargs)
        try:
            programa = Curso.Programa(kwargs["programa"])
        except ValueError as exc:
            raise Http404 from exc
        contexto["programa"] = programa
        contexto["cursos"] = Curso.objects.filter(programa=programa).filter(
            Q(flujo__isnull=True) | Q(publicado__isnull=False)
        )
        return contexto


class CursoEditorView(PermissionRequiredMixin, TemplateView):
    template_name = "cursos/formulario.html"

    def get_permission_required(self):
        accion = "change" if "pk" in self.kwargs else "add"
        return "cursos.view_curso", f"cursos.{accion}_curso"

    def obtener_curso(self, *, editar=False):
        if "pk" in self.kwargs:
            cursos = (
                Curso.objects.select_for_update() if editar else Curso.objects.all()
            )
            return get_object_or_404(cursos, pk=self.kwargs["pk"])
        try:
            return Curso(programa=Curso.Programa(self.kwargs["programa"]))
        except ValueError as exc:
            raise Http404 from exc

    def get(self, request, *args, **kwargs):
        curso = self.obtener_curso()
        if getattr(curso, "flujo", None):
            return redirect(f"/v2/cursos/curso/{curso.pk}/editar/")
        return self.render_to_response({"curso": curso, **formularios_curso(curso)})

    @transaction.atomic
    def post(self, request, *args, **kwargs):
        curso = self.obtener_curso(editar=True)
        if getattr(curso, "flujo", None):
            return HttpResponseBadRequest(
                "Editá este curso desde el Constructor de cursos."
            )
        formularios = formularios_curso(curso, request.POST, request.FILES)
        guardado = guardar_borrador(formularios, request.user)
        if guardado:
            return redirect("cursos_previsualizar", pk=guardado.pk)
        return self.render_to_response({"curso": curso, **formularios})


class CursoPrevisualizarView(PermissionRequiredMixin, DetailView):
    permission_required = "cursos.view_curso"
    model = Curso
    context_object_name = "curso"
    template_name = "cursos/previsualizar.html"

    def get_context_data(self, **kwargs):
        contexto = super().get_context_data(**kwargs)
        contexto["historial"] = self.object.historial.all()[:10]
        return contexto


class CursoPDFView(PermissionRequiredMixin, View):
    permission_required = "cursos.view_curso"

    def get(self, request, pk, material_id):
        archivo = get_object_or_404(CursoPDF, curso_id=pk, material_id=material_id)
        respuesta = FileResponse(
            BytesIO(archivo.contenido),
            as_attachment=True,
            filename=archivo.nombre,
            content_type="application/pdf",
        )
        respuesta["Cache-Control"] = "private, no-store"
        return respuesta


class CursoPublicarView(PermissionRequiredMixin, View):
    permission_required = ("cursos.view_curso", "cursos.change_curso")

    @transaction.atomic
    def post(self, request, pk):
        curso = get_object_or_404(Curso.objects.select_for_update(), pk=pk)
        if getattr(curso, "flujo", None):
            return HttpResponseBadRequest(
                "Publicá este curso desde Cursos para aprobar."
            )
        publicar_curso(curso, request.user)
        messages.success(request, "Se publicó la versión guardada del curso.")
        return redirect("cursos_previsualizar", pk=curso.pk)


class CursoEstadoView(PermissionRequiredMixin, View):
    permission_required = ("cursos.view_curso", "cursos.change_curso")

    @transaction.atomic
    def post(self, request, pk):
        curso = get_object_or_404(
            Curso.objects.select_for_update(), pk=pk, publicado__isnull=False
        )
        if getattr(curso, "flujo", None):
            return HttpResponseBadRequest(
                "Gestioná la publicación desde el Constructor de Cursos."
            )
        accion = request.POST.get("accion")
        if accion not in ("activar", "desactivar"):
            return HttpResponseBadRequest("Acción inválida.")
        activo = accion == "activar"
        cambiar_estado_curso(curso, request.user, activo)
        messages.success(
            request, "Curso reactivado." if activo else "Curso desactivado."
        )
        return redirect("cursos_previsualizar", pk=curso.pk)
