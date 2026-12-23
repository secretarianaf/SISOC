from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework.renderers import JSONRenderer
from rest_framework.views import APIView

from core.api_auth import HasAPIKey

from .api_constructor import respuesta_adjunto
from .models import Curso


class CursosAPIBase(APIView):
    authentication_classes = ()
    permission_classes = (HasAPIKey,)
    renderer_classes = (JSONRenderer,)

    def finalize_response(self, request, response, *args, **kwargs):
        respuesta = super().finalize_response(request, response, *args, **kwargs)
        respuesta["Cache-Control"] = "no-store"
        return respuesta


class CursosCatalogoAPI(CursosAPIBase):
    def get(self, request):
        publicados = Curso.objects.filter(publicado__isnull=False).order_by("pk")
        programa = request.GET.get("programa")
        if programa:
            if programa not in Curso.Programa.values:
                return JsonResponse({"error": "programa_invalido"}, status=400)
            publicados = publicados.filter(programa=programa)
        cursos = []
        for clave, contenido, publicado, activo in publicados.values_list(
            "pk", "publicacion", "publicado", "activo"
        ):
            resumen = {
                campo: contenido[campo]
                for campo in ("programa", "titulo", "descripcion", "puntos")
            }
            cursos.append(
                {"id": clave, **resumen, "activo": activo, "publicado_en": publicado}
            )
        return JsonResponse({"total": len(cursos), "cursos": cursos})


class CursoDetalleAPI(CursosAPIBase):
    def get(self, request, pk):
        curso = (
            Curso.objects.filter(pk=pk, publicado__isnull=False)
            .values("publicacion", "publicado", "activo")
            .first()
        )
        if not curso:
            return JsonResponse({"error": "curso_no_encontrado"}, status=404)
        return JsonResponse(
            {
                "id": pk,
                **curso["publicacion"],
                "activo": curso["activo"],
                "publicado_en": curso["publicado"],
            }
        )


class CursoAdjuntoPublicadoAPI(CursosAPIBase):
    @extend_schema(responses={(200, "application/octet-stream"): OpenApiTypes.BINARY})
    def get(self, request, pk, archivo_id):
        curso = get_object_or_404(Curso, pk=pk, publicado__isnull=False)
        contenido = curso.publicacion
        referencias = (
            contenido.get("imagen_portada"),
            contenido.get("mapa_recorrido_pdf"),
            *(modulo.get("archivo") for modulo in contenido.get("modulos", [])),
        )
        if not any(ref and ref["id"] == str(archivo_id) for ref in referencias):
            raise Http404
        return respuesta_adjunto(curso, archivo_id)
