"""Módulo de reportes de Centro de Infancia (issue #2508)."""

from django.contrib import messages
from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import PermissionDenied
from django.http import HttpResponse, StreamingHttpResponse
from django.shortcuts import redirect
from django.urls import reverse
from django.utils import timezone
from django.views.generic import TemplateView, View

from centrodeinfancia import services_encuesta_satisfaccion_descarga as encuesta
from centrodeinfancia import services_encuesta_satisfaccion_qr as encuesta_qr
from centrodeinfancia.services import pasar_nomina_a_pendiente_por_edad
from centrodeinfancia.services_reportes import (
    COLUMNAS_RESUMEN,
    REPORTE_COMPLETO,
    VARIANTES_REPORTE,
    centros_en_alcance,
    filas_resumen,
    generar_reporte_cdi_xlsx,
    provincias_en_alcance,
    resolver_variante,
    variantes_disponibles,
)
from core.services.csv_export import CSV_CONTENT_TYPE
from iam.services import user_has_permission_code

# Permiso propio del módulo y no `auth.role_exportar_a_csv`: ese es global y
# habilitaría a los roles SIMEPI a exportar comedores, usuarios y los demás
# listados. Custodia tanto la pantalla como la descarga.
PERMISO_REPORTES = "auth.role_reportes_cdi"
XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def puede_ver_reportes(user):
    if getattr(user, "is_superuser", False):
        return True
    return user_has_permission_code(user, PERMISO_REPORTES)


class ReportesCDIView(LoginRequiredMixin, TemplateView):
    """Pantalla del módulo, con la vista previa de la hoja Resumen."""

    template_name = "centrodeinfancia/reportes.html"

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        provincia_id = self.request.GET.get("provincia") or ""
        # Antes de contar por estado: quien cumplió 4 años ya no figura Activo.
        pasar_nomina_a_pendiente_por_edad(
            centros=centros_en_alcance(self.request.user, provincia_id)
        )
        context["provincias"] = provincias_en_alcance(self.request.user)
        context["provincia_seleccionada"] = provincia_id
        context["variantes"] = [
            (codigo, VARIANTES_REPORTE[codigo])
            for codigo in variantes_disponibles(self.request.user)
        ]
        # La vista previa es exactamente la primera hoja del archivo.
        context["resumen_columnas"] = COLUMNAS_RESUMEN
        context["resumen_filas"] = filas_resumen(self.request.user, provincia_id)
        # Encuesta de satisfacción: departamentos y CDI de la provincia elegida.
        context["encuesta"] = encuesta.opciones_filtros(
            self.request.user, provincia_id if provincia_id.isdecimal() else None
        )
        # QR y URL acortada de la encuesta: solo Administrador SIMEPI (RF-03).
        context["encuesta_qr"] = (
            {
                "url_corta": encuesta_qr.url_corta(self.request),
                "url_qr": encuesta_qr.url_qr(self.request),
            }
            if encuesta_qr.puede_obtener_qr(self.request.user)
            else None
        )
        context["breadcrumb_items"] = [
            {
                "text": "Centro de Desarrollo Infantil",
                "url": reverse("centrodeinfancia"),
            },
            {"text": "Reportes", "active": True},
        ]
        return context


class ReporteCDIDescargaView(LoginRequiredMixin, View):
    """Descarga el XLSX con lo que el usuario puede ver, nunca más que eso."""

    def get(self, request, *args, **kwargs):
        if not puede_ver_reportes(request.user):
            raise PermissionDenied("No tiene permiso para descargar reportes de CDI.")

        # El filtro solo acota: el alcance del usuario se aplica igual.
        provincia_id = request.GET.get("provincia") or None
        # La variante pedida solo se respeta si el rol la tiene: quien no puede
        # ver el reporte completo recibe el reducido aunque edite la URL.
        variante = resolver_variante(request.user, request.GET.get("variante"))
        pasar_nomina_a_pendiente_por_edad(
            centros=centros_en_alcance(request.user, provincia_id)
        )
        contenido = generar_reporte_cdi_xlsx(request.user, provincia_id, variante)
        sufijo = "" if variante == REPORTE_COMPLETO else f"-{variante}"
        nombre = f"reporte-cdi{sufijo}-{timezone.localdate():%Y%m%d}.xlsx"
        response = HttpResponse(contenido, content_type=XLSX_CONTENT_TYPE)
        response["Content-Disposition"] = f'attachment; filename="{nombre}"'
        # El archivo contiene datos personales de niños, niñas y responsables.
        response["Cache-Control"] = "private, no-store"
        response["Pragma"] = "no-cache"
        return response


class ReporteEncuestaSatisfaccionDescargaView(LoginRequiredMixin, View):
    """Descarga la Encuesta de satisfacción de CDI (XLSX o CSV, sección 10).

    Mismo permiso y alcance que el resto de Reportes: los perfiles nacionales
    descargan todo el país y EGP, solo su jurisdicción. Cada descarga queda
    registrada.
    """

    def get(self, request, *args, **kwargs):
        if not puede_ver_reportes(request.user):
            raise PermissionDenied("No tiene permiso para descargar reportes de CDI.")
        formato = request.GET.get("formato")
        if formato not in encuesta.FORMATOS:
            formato = "xlsx"
        filtros = encuesta.Filtros.desde_request(request.GET)
        consulta = encuesta.respuestas(request.user, filtros)
        cantidad = consulta.count()
        if formato == "xlsx" and cantidad > encuesta.xlsx_max_filas():
            # El XLSX se arma entero antes de mandarse: con muchas filas el
            # proxy del core cortaría con 504. El CSV sale de a partes.
            filas, tope = (
                f"{n:,}".replace(",", ".")
                for n in (cantidad, encuesta.xlsx_max_filas())
            )
            messages.warning(
                request,
                f"La descarga tiene {filas} filas y en Excel se pueden bajar hasta "
                f"{tope}. Descargue el CSV, que no tiene límite, o acote la descarga "
                "con los filtros.",
            )
            return redirect(reverse("centrodeinfancia_reportes"))
        encuesta.registrar_descarga(request.user, filtros, formato, cantidad)
        if formato == "csv":
            response = StreamingHttpResponse(
                encuesta.csv_en_partes(consulta), content_type=CSV_CONTENT_TYPE
            )
        else:
            response = HttpResponse(
                encuesta.xlsx(
                    consulta, user=request.user, filtros=filtros, cantidad=cantidad
                ),
                content_type=XLSX_CONTENT_TYPE,
            )
        nombre = encuesta.nombre_archivo(request.user, formato)
        response["Content-Disposition"] = f'attachment; filename="{nombre}"'
        # Los comentarios pueden traer datos personales escritos por las familias.
        response["Cache-Control"] = "private, no-store"
        response["Pragma"] = "no-cache"
        return response


class ReporteEncuestaQRView(LoginRequiredMixin, View):
    """QR de la encuesta en PNG o SVG, apto para imprimir (RF-03)."""

    def get(self, request, *args, **kwargs):
        if not encuesta_qr.puede_obtener_qr(request.user):
            raise PermissionDenied(
                "Solo Administrador SIMEPI obtiene el QR de la encuesta."
            )
        formato = request.GET.get("formato")
        if formato not in encuesta_qr.FORMATOS:
            formato = "png"
        response = HttpResponse(
            encuesta_qr.qr(encuesta_qr.url_qr(request), formato),
            content_type=encuesta_qr.FORMATOS[formato],
        )
        response["Content-Disposition"] = (
            f'attachment; filename="encuesta-satisfaccion-cdi-qr.{formato}"'
        )
        response["Cache-Control"] = "private, no-store"
        return response
