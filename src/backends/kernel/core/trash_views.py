"""Global Trash UI (Papelera) for superadmins."""

from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urlencode
from uuid import UUID

from django.contrib import messages
from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.paginator import Page, Paginator
from django.db.models import Q, UUIDField
from django.db.utils import OperationalError
from django.http import Http404, HttpResponseForbidden
from django.shortcuts import redirect, render
from django.template import Context, Template
from django.urls import reverse
from django.utils.http import url_has_allowed_host_and_scheme
from django.views import View

from core.forms import TrashFilterForm
from core.security import safe_redirect
from core.soft_delete.preview import build_restore_preview
from core.soft_delete.registry import (
    get_soft_delete_model_choices,
    iter_modelos_propios,
    iter_soft_delete_models,
)
from core.soft_delete.remoto import (
    consultar_backends,
    es_remoto,
    pedir_preview,
    pedir_restauracion,
)
from core.soft_delete.view_helpers import SuperAdminRequiredMixin
from core.utils import rango_del_dia_local

# pylint: disable=protected-access

# Tope por modelo del listado combinado: no se materializa la tabla entera.
LIMITE_POR_MODELO = 200
PARAMETROS_REMOTOS = ("model", "q", "deleted_by", "deleted_from", "deleted_to", "page")
CAMPOS_PREVIEW = (
    "id",
    "label",
    "model_key",
    "model_name",
    "model_identifier",
    "total_afectados",
    "details",
    "breakdown",
)
_VALOR = Template("{{ value|default:'-' }}")


def _model_key(model):
    return f"{model._meta.app_label}.{model.__name__}"


def _soft_models_by_key():
    return {_model_key(model): model for model in iter_soft_delete_models()}


def _resolve_model_or_404(app_label: str, model_name: str, models=None):
    normalized = (model_name or "").lower()
    for model in iter_soft_delete_models() if models is None else models:
        if model._meta.app_label != app_label:
            continue
        if model.__name__.lower() == normalized or model._meta.model_name == normalized:
            return model
    raise Http404("Modelo no soportado por la papelera.")


def _search_queryset(model, queryset, query: str):
    query = (query or "").strip()
    if not query:
        return queryset

    filters = Q()
    if isinstance(model._meta.pk, UUIDField):
        try:
            filters |= Q(pk=UUID(query))
        except ValueError:
            pass  # También se busca texto libre.
    elif query.isdecimal() and len(query) <= 19 and int(query) < 2**63:
        filters |= Q(pk=int(query))

    visibles = getattr(model, "TRASH_FIELDS", None)
    for field in model._meta.get_fields():  # noqa: SLF001
        if visibles is not None and field.name not in visibles:
            continue
        if not getattr(field, "concrete", False):
            continue
        if field.many_to_many:
            continue
        if field.is_relation:
            continue
        internal_type = field.get_internal_type()
        if internal_type in {"CharField", "TextField", "EmailField"}:
            filters |= Q(**{f"{field.name}__icontains": query})

    return queryset.filter(filters) if filters else queryset.none()


def _apply_deleted_by_filter(queryset, deleted_by_query: str):
    deleted_by_query = (deleted_by_query or "").strip()
    if not deleted_by_query:
        return queryset
    return queryset.filter(
        Q(deleted_by__username__icontains=deleted_by_query)
        | Q(deleted_by__first_name__icontains=deleted_by_query)
        | Q(deleted_by__last_name__icontains=deleted_by_query)
    )


def _apply_deleted_date_range_filter(queryset, deleted_from=None, deleted_to=None):
    # Rangos del día local en vez de ``__date`` (ver ``rango_del_dia_local``).
    if deleted_from:
        queryset = queryset.filter(deleted_at__gte=rango_del_dia_local(deleted_from)[0])
    if deleted_to:
        queryset = queryset.filter(deleted_at__lt=rango_del_dia_local(deleted_to)[1])
    return queryset


def _get_safe_next_url(request, target=None):
    target = target or request.GET.get("next") or request.POST.get("next")
    if not target:
        return None
    if url_has_allowed_host_and_scheme(
        target,
        allowed_hosts={request.get_host()},
        require_https=request.is_secure(),
    ):
        return target
    return None


def _append_next(base_url: str, next_url: str | None):
    if not next_url:
        return base_url
    separator = "&" if "?" in base_url else "?"
    return f"{base_url}{separator}{urlencode({'next': next_url})}"


def _build_active_filters(cleaned_data, selected_model_label, default_model_key):
    active_filters = []
    selected_model_key = cleaned_data.get("model")
    if selected_model_key and selected_model_key != default_model_key:
        active_filters.append({"label": "Modelo", "value": selected_model_label})
    if cleaned_data.get("q"):
        active_filters.append({"label": "Búsqueda", "value": cleaned_data["q"]})
    if cleaned_data.get("deleted_by"):
        active_filters.append(
            {"label": "Eliminado por", "value": cleaned_data["deleted_by"]}
        )
    if cleaned_data.get("deleted_from"):
        active_filters.append(
            {
                "label": "Desde",
                "value": cleaned_data["deleted_from"].strftime("%d/%m/%Y"),
            }
        )
    if cleaned_data.get("deleted_to"):
        active_filters.append(
            {
                "label": "Hasta",
                "value": cleaned_data["deleted_to"].strftime("%d/%m/%Y"),
            }
        )
    return active_filters


def _instance_details(instance):
    details = []
    visibles = getattr(instance, "TRASH_FIELDS", None)
    for field in instance._meta.concrete_fields:
        if visibles is not None and field.name not in visibles:
            continue
        value = getattr(instance, field.attname, None)
        label = getattr(field, "verbose_name", field.name).title()
        details.append({"label": label, "value": value})
    return details


def _build_filter_form_and_data(request, model_choices, models_by_key):
    form_data = request.GET.copy() if request.GET else None
    if form_data is not None:
        selected_key = form_data.get("model", "")
        if selected_key not in models_by_key:
            selected_key = ""
        form_data["model"] = selected_key
        filter_form = TrashFilterForm(form_data, model_choices=model_choices)
    else:
        selected_key = ""
        filter_form = TrashFilterForm(
            model_choices=model_choices,
            initial={"model": selected_key},
        )

    form_is_valid = filter_form.is_valid() if filter_form.is_bound else True
    filter_data = (
        filter_form.cleaned_data if filter_form.is_bound and form_is_valid else {}
    )
    return filter_form, selected_key, filter_data


def _get_models_to_scan(selected_key, models_by_key, order_keys):
    if selected_key:
        return [models_by_key[selected_key]]
    return [models_by_key[key] for key in order_keys]


def _build_deleted_queryset(models_to_scan, filter_data):
    """Build a combined queryset of deleted items without materializing rows."""
    querysets = []

    # Note: We cannot use UNION with different models because they have different
    # column counts. For multiple models, we materialize and sort in Python.
    for model in models_to_scan:
        queryset = model.all_objects.filter(deleted_at__isnull=False).select_related(
            "deleted_by"
        )
        # No arrastrar el instrumento JSON al ordenamiento de MySQL.
        if getattr(model, "TRASH_DEFER", ()):
            queryset = queryset.defer(*model.TRASH_DEFER)
        if filter_data:
            queryset = _search_queryset(model, queryset, filter_data.get("q", ""))
            queryset = _apply_deleted_by_filter(queryset, filter_data.get("deleted_by"))
            queryset = _apply_deleted_date_range_filter(
                queryset,
                filter_data.get("deleted_from"),
                filter_data.get("deleted_to"),
            )
        querysets.append(queryset)

    if not querysets:
        return models_to_scan[0].all_objects.none()

    # Single model: return queryset as-is for efficient DB-level pagination
    if len(querysets) == 1:
        return querysets[0].order_by("-deleted_at", "-pk")

    # Multiple models: get top items from each, combine and sort in Python
    # (UNION not viable due to different column counts across models)
    items = []
    for qs in querysets:
        # Tope por modelo para no materializar tablas enteras
        items.extend(list(qs.order_by("-deleted_at", "-pk")[:LIMITE_POR_MODELO]))

    # Match the core's total order before any backend-side page truncation.
    items.sort(key=lambda item: _model_key(type(item)).casefold())
    items.sort(key=lambda item: (item.deleted_at, int(item.pk)), reverse=True)
    return items


def _etiqueta_usuario(usuario):
    if usuario is None:
        return None
    return usuario.get_full_name() or usuario.username


def fila_de_item(item):
    """Fila del listado: los mismos datos para un registro local o de un backend."""
    return {
        "pk": item.pk,
        "label": str(item),
        "app_label": item._meta.app_label,
        "model_name": item._meta.model_name,
        "model_label": str(item._meta.verbose_name).title(),
        "deleted_at": item.deleted_at,
        "deleted_by": _etiqueta_usuario(item.deleted_by),
    }


def _filas(items):
    return [item if isinstance(item, dict) else fila_de_item(item) for item in items]


class _FilasRemotas:
    """Página que ya paginó el backend dueño: ``Paginator`` solo usa el total."""

    def __init__(self, filas, total):
        self.filas = filas
        self.total = total

    def __len__(self):
        return self.total

    def __getitem__(self, _rango):
        return self.filas


class _FilasCombinadas:
    """Primeras filas, ya ordenadas, del listado de todos los procesos."""

    def __init__(self, entradas, total):
        self.entradas = entradas
        self.total = total

    def __len__(self):
        return self.total

    def __getitem__(self, rango):
        return [entrada[-1] for entrada in self.entradas[rango]]


def _combinar(items_locales, remoto):
    """Une lo local con lo que informó cada backend, del más reciente al más viejo."""
    if not isinstance(items_locales, list):
        items_locales = list(items_locales[:LIMITE_POR_MODELO])
    entradas = [
        (item.deleted_at, _model_key(type(item)), item.pk, item)
        for item in items_locales
    ]
    entradas += [
        (
            fila["deleted_at"],
            f"{fila['app_label']}.{fila['model_name']}",
            fila["pk"],
            fila,
        )
        for fila in remoto.filas
    ]
    # Newest timestamp and numeric PK first; app/model is a stable ascending tie-breaker.
    entradas.sort(key=lambda entrada: entrada[1].casefold())
    entradas.sort(key=lambda entrada: (entrada[0], int(entrada[2])), reverse=True)
    return _FilasCombinadas(entradas, len(items_locales) + remoto.total)


def _consultar_remotos(request, claves_locales):
    params = {
        campo: request.GET[campo]
        for campo in PARAMETROS_REMOTOS
        if request.GET.get(campo)
    }
    remoto = consultar_backends(request, params)
    clave = params.pop("model", "")
    if (
        clave
        and remoto.consultados
        and clave not in claves_locales
        and clave not in {modelo[0] for modelo in remoto.modelos}
    ):
        # Modelo desconocido: como el listado nativo, se muestran todos.
        remoto = consultar_backends(request, params)
    return remoto


@dataclass
class ListadoPapelera:
    """Listado de la Papelera para la plantilla y para la API web."""

    filter_form: TrashFilterForm
    selected_key: str
    selected_model_label: str
    filter_data: dict
    page_obj: Page
    rows: list
    no_disponibles: list


def construir_listado(request, paginate_by):
    """Borrados de este proceso y de los backends por vertical, filtrados y paginados."""
    locales = _soft_models_by_key()
    remoto = _consultar_remotos(request, locales)
    plurales = {
        clave: str(model._meta.verbose_name_plural).title()
        for clave, model in locales.items()
    }
    plurales.update({clave: plural for clave, _, plural in remoto.modelos})
    model_choices = sorted(
        [
            *get_soft_delete_model_choices(locales.values()),
            *((clave, etiqueta) for clave, etiqueta, _ in remoto.modelos),
        ],
        key=lambda item: item[1].lower(),
    )
    if not model_choices:
        raise Http404("No hay modelos con borrado lógico registrados.")

    filter_form, selected_key, filter_data = _build_filter_form_and_data(
        request=request,
        model_choices=model_choices,
        models_by_key=plurales,
    )
    selected_key = filter_data.get("model", selected_key or "")
    claves_locales = [clave for clave, _ in model_choices if clave in locales]

    if selected_key and selected_key not in locales:
        origen = _FilasRemotas(remoto.filas, remoto.total)
    else:
        origen = (
            _build_deleted_queryset(
                models_to_scan=_get_models_to_scan(
                    selected_key=selected_key,
                    models_by_key=locales,
                    order_keys=claves_locales,
                ),
                filter_data=filter_data,
            )
            if claves_locales
            else []
        )
        if not selected_key and remoto.consultados:
            origen = _combinar(origen, remoto)

    page_obj = _paginate_trash_items(
        queryset_or_items=origen,
        page_number=request.GET.get("page") or 1,
        paginate_by=paginate_by,
    )
    return ListadoPapelera(
        filter_form=filter_form,
        selected_key=selected_key,
        selected_model_label=(
            plurales[selected_key] if selected_key else "Todos los modelos"
        ),
        filter_data=filter_data,
        page_obj=page_obj,
        rows=_filas(page_obj.object_list),
        no_disponibles=remoto.no_disponibles,
    )


def avisar_no_disponibles(request, no_disponibles):
    if no_disponibles:
        messages.warning(
            request,
            "No se pudieron consultar los registros eliminados de: "
            f"{', '.join(no_disponibles)}. Reintentá en unos minutos.",
        )


def _limite_combinado(pagina, paginate_by):
    """Filas que el core puede necesitar de este backend para armar esa página."""
    try:
        numero = int(pagina or 1)
    except (TypeError, ValueError):
        numero = 1
    # Una página menor a 1 termina en la última (``Paginator.get_page``).
    return numero * paginate_by if numero >= 1 else None


def listado_propio(request, paginate_by):
    """Lo que este proceso aporta al listado del core (``core.papelera_interna``)."""
    modelos = {_model_key(model): model for model in iter_modelos_propios()}
    choices = get_soft_delete_model_choices(modelos.values())
    data = {
        "modelos": [
            {
                "key": clave,
                "label": etiqueta,
                "plural": str(modelos[clave]._meta.verbose_name_plural).title(),
            }
            for clave, etiqueta in choices
        ],
        "filas": [],
        "total": 0,
    }
    pedido = request.GET.get("model", "")
    if not modelos or (pedido and pedido not in modelos):
        return data

    _, selected_key, filter_data = _build_filter_form_and_data(
        request=request, model_choices=choices, models_by_key=modelos
    )
    selected_key = filter_data.get("model", selected_key or "")
    origen = _build_deleted_queryset(
        models_to_scan=_get_models_to_scan(
            selected_key=selected_key,
            models_by_key=modelos,
            order_keys=[clave for clave, _ in choices],
        ),
        filter_data=filter_data,
    )
    if selected_key:
        page = _paginate_trash_items(
            queryset_or_items=origen,
            page_number=request.GET.get("page") or 1,
            paginate_by=paginate_by,
        )
        items, total = page.object_list, page.paginator.count
    else:
        if not isinstance(origen, list):
            origen = list(origen[:LIMITE_POR_MODELO])
        total = len(origen)
        items = origen[: _limite_combinado(request.GET.get("page"), paginate_by)]
    data["filas"] = [
        {**fila, "deleted_at": fila["deleted_at"].isoformat()} for fila in _filas(items)
    ]
    data["total"] = total
    return data


class PapeleraNoDisponible(Exception):
    """El backend dueño no respondió: no se sabe qué pasó con el pedido."""


def _valor(value):
    """``{{ item.value|default:"-" }}`` de la plantilla, sin escapar HTML."""
    return _VALOR.render(Context({"value": value}, autoescape=False))


def _instancia_o_404(model, pk):
    if isinstance(model._meta.pk, UUIDField) != isinstance(pk, UUID):
        raise Http404("Identificador incompatible con el modelo.")
    instance = model.all_objects.filter(pk=pk, deleted_at__isnull=False).first()
    if instance is None:
        raise Http404("El registro no está en papelera.")
    return instance


def datos_preview(instance):
    """Vista previa de restauración, lista para la plantilla o para viajar en JSON."""
    model = type(instance)
    preview = build_restore_preview(instance)
    return {
        "id": instance.pk,
        "label": str(instance),
        "model_key": _model_key(model),
        "model_name": model._meta.model_name,
        "model_identifier": f"{model._meta.app_label}.{model._meta.model_name}",
        "total_afectados": preview["total_afectados"],
        "details": [
            {"label": str(item["label"]), "value": _valor(item["value"])}
            for item in _instance_details(instance)
        ],
        "breakdown": [
            {
                "modelo": str(item["modelo"]),
                "cantidad": item["cantidad"],
                "ejemplos": [str(ejemplo) for ejemplo in item["ejemplos"]],
            }
            for item in preview["desglose_por_modelo"]
        ],
    }


def _leer_respuesta_remota(respuesta, campos):
    """Datos de un 200 bien formado; el resto se traduce al error nativo."""
    data = respuesta.data if isinstance(respuesta.data, dict) else {}
    if respuesta.status == 200 and all(campo in data for campo in campos):
        return data
    if respuesta.status == 404:
        raise Http404("El registro no está en papelera.")
    if respuesta.status == 403:
        raise PermissionDenied
    if respuesta.status == 400 and isinstance(data.get("error"), str):
        raise ValidationError(data["error"])
    raise PapeleraNoDisponible


def buscar_preview(request, app_label, model_name, pk):
    """Vista previa del registro, calculada por el proceso que tiene el modelo."""
    if es_remoto(app_label):
        return _leer_respuesta_remota(
            pedir_preview(request, app_label, model_name, pk), CAMPOS_PREVIEW
        )
    model = _resolve_model_or_404(app_label, model_name)
    return datos_preview(_instancia_o_404(model, pk))


def restaurar_propio(request, model, pk):
    """Restaura en cascada un registro de este proceso."""
    instance = _instancia_o_404(model, pk)
    restored_count, _ = instance.restore(user=request.user, cascade=True)
    return {"model_key": _model_key(model), "restaurados": restored_count}


def _restaurar(request, app_label, model_name, pk):
    if es_remoto(app_label):
        return _leer_respuesta_remota(
            pedir_restauracion(request, app_label, model_name, pk),
            ("model_key", "restaurados"),
        )
    return restaurar_propio(request, _resolve_model_or_404(app_label, model_name), pk)


def _build_pagination_querystring(request):
    pagination_query_params = request.GET.copy()
    pagination_query_params.pop("page", None)
    return pagination_query_params.urlencode()


def _paginate_trash_items(queryset_or_items, page_number, paginate_by):
    """Paginate trash data with a safe fallback for DB count failures."""
    try:
        paginator = Paginator(queryset_or_items, paginate_by)
        return paginator.get_page(page_number)
    except OperationalError:
        if isinstance(queryset_or_items, list):
            raise
        paginator = Paginator(list(queryset_or_items), paginate_by)
        return paginator.get_page(page_number)


class TrashListView(LoginRequiredMixin, SuperAdminRequiredMixin, View):
    """List soft-deleted records by model with basic search."""

    template_name = "core/trash_list.html"
    paginate_by = 25

    def get(self, request):
        listado = construir_listado(request, self.paginate_by)
        avisar_no_disponibles(request, listado.no_disponibles)
        filter_data = listado.filter_data
        active_filters = (
            _build_active_filters(
                filter_data,
                selected_model_label=listado.selected_model_label,
                default_model_key="",
            )
            if filter_data
            else []
        )

        context = {
            "filter_form": listado.filter_form,
            "selected_model_key": listado.selected_key,
            "selected_model_label": listado.selected_model_label,
            "page_obj": listado.page_obj,
            "rows": listado.rows,
            "search_query": filter_data.get("q", ""),
            "active_filters": active_filters,
            "pagination_querystring": _build_pagination_querystring(request),
            "current_full_path": request.get_full_path(),
            "show_all_models": not listado.selected_key,
        }
        return render(request, self.template_name, context)


def _url_registro(nombre, app_label, model_name, pk):
    return reverse(
        nombre,
        kwargs={"app_label": app_label, "model_name": model_name, "pk": pk},
    )


def _volver_al_listado_sin_respuesta(request):
    messages.error(
        request,
        "El módulo dueño del registro no respondió. Revisá la papelera antes de "
        "reintentar.",
    )
    return redirect(reverse("papelera_list"))


class TrashRestorePreviewView(LoginRequiredMixin, SuperAdminRequiredMixin, View):
    """Preview restore impact before confirming."""

    template_name = "core/trash_restore_confirm.html"

    def get(self, request, app_label: str, model_name: str, pk: int | UUID):
        try:
            registro = buscar_preview(request, app_label, model_name, pk)
        except PapeleraNoDisponible:
            return _volver_al_listado_sin_respuesta(request)

        default_back_url = f"{reverse('papelera_list')}?model={registro['model_key']}"
        next_url = _get_safe_next_url(request)
        context = {
            "registro": registro,
            "restore_url": _url_registro(
                "papelera_restore", app_label, registro["model_name"], pk
            ),
            "back_url": next_url or default_back_url,
            "next_url": next_url,
        }
        return render(request, self.template_name, context)


class TrashRestoreView(LoginRequiredMixin, SuperAdminRequiredMixin, View):
    """Execute restore in cascade from Trash UI."""

    propagar_no_disponible = False

    def post(self, request, app_label: str, model_name: str, pk: int | UUID):
        if not request.user.is_superuser:
            return HttpResponseForbidden()

        if es_remoto(app_label):
            model_name = model_name.lower()
        else:
            model = _resolve_model_or_404(app_label, model_name)
            _instancia_o_404(model, pk)
            model_name = model._meta.model_name

        preview_url = _append_next(
            _url_registro("papelera_preview_restore", app_label, model_name, pk),
            _get_safe_next_url(request),
        )
        if str(request.POST.get("confirmed") or "0") != "1":
            return redirect(preview_url)

        try:
            resultado = _restaurar(request, app_label, model_name, pk)
        except ValidationError as exc:
            messages.error(request, exc.messages[0])
            return redirect(preview_url)
        except PapeleraNoDisponible:
            if self.propagar_no_disponible:
                raise
            return _volver_al_listado_sin_respuesta(request)
        messages.success(
            request,
            "Restauración completada. Registros restaurados: "
            f"{resultado['restaurados']}.",
        )
        return safe_redirect(
            request,
            f"{reverse('papelera_list')}?model={resultado['model_key']}",
            target=request.POST.get("next"),
        )
