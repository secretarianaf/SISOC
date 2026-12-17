"""Consulta de alcance para la sesión propia, no autentica el servicio llamante.

``AlcanceTableroView`` responde por cualquier tablero de ``TABLEROS_REMOTOS``
(``/interno/tableros/<codigo>/alcance/``). ``AlcanceCeliaquiaView`` conserva la
ruta propia de Celiaquía, que su cliente sigue usando.
"""

from django.http import Http404, JsonResponse
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.vary import vary_on_cookie
from django.views.generic import View

from dashboard.services.alcance_remoto import alcance_remoto
from dashboard.services.politicas import TABLEROS_REMOTOS


@method_decorator(never_cache, name="dispatch")
@method_decorator(vary_on_cookie, name="dispatch")
class AlcanceTableroView(View):
    http_method_names = ["get", "head"]
    codigo = None

    def get(self, request, codigo=None):
        codigo = self.codigo or codigo
        if codigo not in TABLEROS_REMOTOS:
            raise Http404
        if not request.user.is_authenticated or not request.user.is_active:
            return JsonResponse({"estado": "denegado"}, status=403)
        alcance = alcance_remoto(request.user, codigo)
        if alcance is None:
            return JsonResponse({"estado": "no_disponible"}, status=503)
        return JsonResponse(alcance)


class AlcanceCeliaquiaView(AlcanceTableroView):
    codigo = "celiaquia"
