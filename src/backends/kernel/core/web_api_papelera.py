"""Papelera para React (T06, G1 v1): ``/api/web/core/papelera/``.

Solo superusuarios, como ``SuperAdminRequiredMixin`` (``403`` para el resto, también el
``POST``). El listado reutiliza los helpers de ``core.trash_views`` (formulario de
filtros, búsqueda, rango de fechas, orden y paginación); la restauración es la vista
nativa ``TrashRestoreView.post`` (cascada, mensaje en cola, redirección), nunca un
update directo.
"""

# pylint: disable=protected-access

from urllib.parse import quote

from django.urls import reverse
from django.utils.timezone import localtime
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.response import Response

from core.trash_views import (
    PapeleraNoDisponible,
    TrashListView,
    TrashRestoreView,
    _build_active_filters,
    _build_pagination_querystring,
    _get_safe_next_url,
    _url_registro,
    avisar_no_disponibles,
    buscar_preview,
    construir_listado,
)
from core.web_api_core_base import (
    DETAIL_FORBIDDEN,
    CoreWebView,
    native_view,
    native_attrs,
    pending_messages,
)

CAMPOS_FILTRO = ("model", "q", "deleted_by", "deleted_from", "deleted_to")


class PapeleraSinRespuesta(APIException):
    status_code = 503
    default_detail = "El módulo dueño del registro no respondió."


def _solo_superusuario(request):
    if not request.user.is_superuser:
        raise PermissionDenied(DETAIL_FORBIDDEN)


def _fila(row, siguiente):
    url = _url_registro(
        "papelera_preview_restore", row["app_label"], row["model_name"], row["pk"]
    )
    return {
        "id": row["pk"],
        "label": row["label"],
        "model_label": row["model_label"],
        "deleted_at": localtime(row["deleted_at"]).strftime("%d/%m/%Y %H:%M"),
        "deleted_by": row["deleted_by"],
        "restore_url": f"{url}?next={siguiente}",
    }


def _campos(filter_form):
    campos = {
        nombre: {
            "id": filter_form[nombre].id_for_label,
            "label": str(filter_form[nombre].label),
            "value": filter_form[nombre].value() or "",
            "attrs": native_attrs(filter_form[nombre]),
        }
        for nombre in CAMPOS_FILTRO
    }
    campos["model"]["choices"] = [
        {"value": str(valor), "label": str(texto)}
        for valor, texto in filter_form.fields["model"].choices
    ]
    return campos


def _errores(filter_form):
    lineas = []
    if filter_form.errors:
        for campo in filter_form:
            lineas.extend(f"{campo.label}: {error}" for error in campo.errors)
        lineas.extend(str(error) for error in filter_form.non_field_errors())
    return lineas


class PapeleraWebView(CoreWebView):
    """``TrashListView``: mismos filtros, orden y paginación."""

    def get(self, request):
        _solo_superusuario(request)
        django_request = request._request
        listado = construir_listado(django_request, TrashListView.paginate_by)
        avisar_no_disponibles(django_request, listado.no_disponibles)
        filter_form, filter_data = listado.filter_form, listado.filter_data
        selected_key, selected_label = (
            listado.selected_key,
            listado.selected_model_label,
        )
        page, rows = listado.page_obj, listado.rows
        active = (
            _build_active_filters(
                filter_data, selected_model_label=selected_label, default_model_key=""
            )
            if filter_data
            else []
        )
        # Volver al listado HTML con los mismos filtros, no al recurso JSON.
        query = django_request.GET.urlencode()
        listado_url = reverse("papelera_list")
        siguiente = quote(f"{listado_url}?{query}" if query else listado_url, safe="/")
        return Response(
            {
                "filters": _campos(filter_form),
                "filter_errors": _errores(filter_form),
                "active_filters": active,
                "selected_model_label": selected_label,
                "show_all_models": not selected_key,
                "deleted_count": page.paginator.count,
                "rows": [_fila(row, siguiente) for row in rows],
                "pagination": {
                    "num_pages": page.paginator.num_pages,
                    "number": page.number,
                    "previous": (
                        page.previous_page_number() if page.has_previous() else None
                    ),
                    "next": page.next_page_number() if page.has_next() else None,
                    "querystring": _build_pagination_querystring(django_request),
                },
                "urls": {"list": reverse("papelera_list"), "home": reverse("inicio")},
                "messages": pending_messages(request),
            }
        )


class PapeleraRestaurarWebView(CoreWebView):
    """``TrashRestorePreviewView`` (``GET``) y ``TrashRestoreView`` (``POST``)."""

    def get(self, request, app_label, model_name, pk):
        _solo_superusuario(request)
        try:
            registro = buscar_preview(request._request, app_label, model_name, pk)
        except PapeleraNoDisponible as exc:
            raise PapeleraSinRespuesta() from exc
        siguiente = _get_safe_next_url(request._request)
        volver = f"{reverse('papelera_list')}?model={registro['model_key']}"
        return Response(
            {
                "id": registro["id"],
                "label": registro["label"],
                "model_identifier": registro["model_identifier"],
                "total_afectados": registro["total_afectados"],
                "details": registro["details"],
                "breakdown": registro["breakdown"],
                "restore_url": _url_registro(
                    "papelera_restore", app_label, registro["model_name"], pk
                ),
                "back_url": siguiente or volver,
                "next_url": siguiente,
                "urls": {"home": reverse("inicio"), "list": reverse("papelera_list")},
                "messages": pending_messages(request),
            }
        )

    def post(self, request, app_label, model_name, pk):
        _solo_superusuario(request)
        vista = native_view(
            TrashRestoreView, request, app_label=app_label, model_name=model_name, pk=pk
        )
        vista.propagar_no_disponible = True
        try:
            respuesta = vista.post(request._request, app_label, model_name, pk)
        except PapeleraNoDisponible as exc:
            raise PapeleraSinRespuesta() from exc
        return Response({"ok": True, "redirect": respuesta["Location"]})
