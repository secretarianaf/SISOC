from django.http import JsonResponse
from rest_framework.renderers import JSONRenderer
from rest_framework.views import APIView

from core.api_auth import HasAPIKey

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
