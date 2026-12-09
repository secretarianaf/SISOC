"""Web API (G1 v1) of the CDF bulk preinscription screens (issue #3024).

Same access chain as ``centrodefamilia.web_api`` (G1 session and web
prerequisites), but the guard is the one of the native URLs: the bulk upload
role ``auth.role_cdf_carga_masiva`` (``permissions_any_required`` predicate,
superuser bypass included), never ``view_centro``.

Each endpoint runs the native view of ``views/carga_masiva.py`` (history,
batch preview, row edit, edit log) and only projects its context to JSON for
React. Every action stays native: the upload, confirm, delete, undo, remove
row and save row are form POSTs to the native URLs (Django messages included)
and the RENAPER check is the native JSON endpoint. Read-only: GET/HEAD only.
"""

from django.contrib import messages
from django.core.paginator import Paginator
from django.http import Http404
from django.template.defaultfilters import date as date_filter
from django.urls import reverse
from django.utils import timezone
from rest_framework.exceptions import NotFound
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from centrodefamilia.access import ROLE_CDF_CARGA_MASIVA_PERMISSION
from centrodefamilia.models import FilaCargaMasivaPreinscriptos
from centrodefamilia.services.carga_masiva.columnas import (
    COLUMNAS,
    COLUMNAS_POR_CLAVE,
    MAX_TAMANIO_BYTES,
    SEPARADOR_MULTIPLE,
    Tipo,
)
from centrodefamilia.services.carga_masiva.lotes import (
    purgar_lotes_pendientes_vencidos,
)
from centrodefamilia.services.carga_masiva.validacion import normalizar
from centrodefamilia.views.carga_masiva import (
    LOTE_CONFIRMADO,
    CargaMasivaDetailView,
    CargaMasivaEdicionesView,
    CargaMasivaFilaEditarView,
    CargaMasivaListView,
)
from centrodefamilia.web_api import CdfWebView, _fecha, native_view, pending_messages
from core.decorators import _has_any_permissions
from core.models import Provincia
from core.web_gate import WebGatePermission

EDICIONES_POR_PAGINA = 50

# Edit form sections: the template columns grouped as a person reads them.
SECCIONES = (
    (
        "preinscripto",
        "Datos personales",
        ("cuil", "dni", "apellido", "nombre", "genero", "fecha_nacimiento"),
    ),
    (
        "preinscripto",
        "Domicilio",
        (
            "domicilio",
            "provincia",
            "municipio",
            "localidad",
            "calle",
            "altura",
            "piso_vivienda",
            "departamento_vivienda",
            "codigo_postal",
            "barrio",
            "monoblock",
        ),
    ),
    (
        "preinscripto",
        "Contacto",
        (
            "prefijo_celular",
            "numero_celular",
            "prefijo_telefono_fijo",
            "numero_telefono_fijo",
            "correo_electronico",
        ),
    ),
    (
        "preinscripto",
        "Educación y actividades",
        (
            "estado_academico",
            "nivel_educativo_actual",
            "maximo_nivel_educativo",
            "institucion_academica",
            "actividad_preferida",
            "actividades_extracurriculares",
            "actividades_detalle",
        ),
    ),
    (
        "titular",
        "Datos personales y vínculo",
        (
            "titular_cuil",
            "titular_dni",
            "titular_apellido",
            "titular_nombre",
            "titular_genero",
            "titular_fecha_nacimiento",
            "vinculo_parental",
        ),
    ),
    (
        "titular",
        "Domicilio",
        (
            "titular_provincia",
            "titular_municipio",
            "titular_localidad",
            "titular_calle",
            "titular_altura",
            "titular_piso_vivienda",
            "titular_departamento_vivienda",
            "titular_codigo_postal",
            "titular_barrio",
            "titular_monoblock",
        ),
    ),
    (
        "titular",
        "Contacto",
        (
            "titular_prefijo_celular",
            "titular_numero_celular",
            "titular_prefijo_telefono_fijo",
            "titular_numero_telefono_fijo",
            "titular_correo_electronico",
        ),
    ),
)
_NUMERICOS = (Tipo.CUIL, Tipo.DNI, Tipo.ENTERO, Tipo.DIGITOS)
_SELECCION = (Tipo.SEXO, Tipo.SI_NO, Tipo.OPCION)
_CONTROL_SIMPLE = {
    Tipo.FECHA: "fecha",
    Tipo.EMAIL: "email",
    **{tipo: "numero" for tipo in _NUMERICOS},
}


class CargaMasivaRole(BasePermission):
    """Same rule as the native ``permissions_any_required`` of the bulk upload URLs."""

    def has_permission(self, request, view):
        return _has_any_permissions(request.user, [ROLE_CDF_CARGA_MASIVA_PERMISSION])


class CargaMasivaWebView(CdfWebView):
    permission_classes = [WebGatePermission, CargaMasivaRole]


def _fecha_o_none(value):
    return _fecha(value) if value else None


def _usuario(user):
    return user.username if user else None


def _lote(carga):
    """Header data shared by the history row and the batch preview."""
    pk = carga.pk
    return {
        "id": pk,
        "nombre_archivo": carga.nombre_archivo,
        "estado": carga.estado,
        "estado_display": carga.get_estado_display(),
        "fecha_subida": _fecha(carga.fecha_subida),
        "subido_por": carga.subido_por.username,
        "fecha_confirmacion": _fecha_o_none(carga.fecha_confirmacion),
        "confirmado_por": _usuario(carga.confirmado_por),
        "fecha_deshecho": _fecha_o_none(carga.fecha_deshecho),
        "deshecho_por": _usuario(carga.deshecho_por),
        "total_filas": carga.total_filas,
        "total_validas": carga.total_validas,
        "total_advertencias": carga.total_advertencias,
        "total_errores": carga.total_errores,
        "urls": {
            "detail": reverse("carga_masiva_detail", args=[pk]),
            "archivo": reverse("carga_masiva_archivo", args=[pk]),
            "ediciones": reverse("carga_masiva_ediciones", args=[pk]),
            "eliminar": (
                reverse("carga_masiva_eliminar", args=[pk])
                if carga.esta_pendiente
                else None
            ),
            "comprobante": (
                None
                if carga.esta_pendiente
                else reverse("carga_masiva_comprobante", args=[pk])
            ),
        },
    }


def _paginacion(page):
    return {
        "page": page.number,
        "pages": page.paginator.num_pages,
        "count": page.paginator.count,
        "has_next": page.has_next(),
        "has_previous": page.has_previous(),
    }


# --- History and upload (``carga_masiva/list.html``) ---------------------------


class CargaMasivaListWebView(CargaMasivaWebView):
    """``GET /api/web/cdf/carga-masiva/``: the native history, 20 per page."""

    def get(self, request):
        # Same retention rule as the native GET: expired pending batches go first.
        purgar_lotes_pendientes_vencidos()
        vista = native_view(CargaMasivaListView, request)
        vista.object_list = vista.get_queryset()
        try:
            context = vista.get_context_data()
        except Http404 as exc:
            raise NotFound() from exc
        page = context["page_obj"]
        return Response(
            {
                **_paginacion(page),
                "max_filas": context["max_filas"],
                "max_mb": MAX_TAMANIO_BYTES // (1024 * 1024),
                "dias_retencion": context["dias_retencion"],
                "results": [_lote(carga) for carga in context["cargas"]],
                "urls": {
                    "list": reverse("carga_masiva_list"),
                    "plantilla": reverse("carga_masiva_plantilla"),
                    "subir": reverse("carga_masiva_subir"),
                    "beneficiarios": context["volver_url"],
                },
                "messages": pending_messages(request),
            }
        )


# --- Batch preview (``carga_masiva/detail.html``) ------------------------------


def _resultado(fila):
    """What the confirmed batch did with the row (native «Resultado» column)."""
    if fila.estado == FilaCargaMasivaPreinscriptos.Estado.ERROR:
        return {"texto": "Rechazada", "url": None}
    if fila.beneficiario_id:
        return {
            "texto": fila.get_accion_preinscripto_display(),
            "url": reverse("beneficiarios_detail", args=[fila.beneficiario_id]),
        }
    return None


def _nombre(datos, prefijo=""):
    apellido = datos.get(f"{prefijo}apellido", "")
    nombre = datos.get(f"{prefijo}nombre", "")
    return ", ".join(parte for parte in (apellido, nombre) if parte)


def _fila(fila, carga):
    datos = fila.datos
    pendiente = carga.esta_pendiente
    return {
        "id": fila.pk,
        "numero_fila": fila.numero_fila,
        "estado": fila.estado,
        "quitada": fila.quitada,
        "preinscripto": _nombre(datos),
        "cuil": datos.get("cuil", ""),
        "titular": _nombre(datos, "titular_"),
        "titular_cuil": datos.get("titular_cuil", ""),
        "vinculo": datos.get("vinculo_parental", ""),
        "errores": [] if fila.quitada else fila.errores,
        "advertencias": [] if fila.quitada else fila.advertencias,
        "resultado": None if pendiente or fila.quitada else _resultado(fila),
        "urls": {
            "editar": (
                reverse("carga_masiva_fila_editar", args=[carga.pk, fila.pk])
                if pendiente and not fila.quitada
                else None
            ),
            "quitar": (
                reverse("carga_masiva_fila_quitar", args=[carga.pk, fila.pk])
                if pendiente and not fila.quitada
                else None
            ),
        },
    }


class CargaMasivaDetailWebView(CargaMasivaWebView):
    """``GET /api/web/cdf/carga-masiva/<pk>/``: the native preview (filter, 50 rows per page)."""

    def get(self, request, pk):
        vista = native_view(CargaMasivaDetailView, request, pk=pk)
        try:
            vista.object = vista.get_object()
        except Http404 as exc:
            raise NotFound() from exc
        context = vista.get_context_data()
        carga = vista.object
        totales = {
            "valida": carga.total_validas,
            "advertencia": carga.total_advertencias,
            "error": carga.total_errores,
            "quitada": context["total_quitadas"],
        }
        pendiente = carga.esta_pendiente
        puede_confirmar = bool(context["puede_confirmar"])
        motivo_no_deshacer = context["motivo_no_deshacer"] or None
        return Response(
            {
                **_lote(carga),
                **_paginacion(context["page_obj"]),
                "renaper_pendientes": carga.renaper_pendientes if pendiente else 0,
                "total_quitadas": context["total_quitadas"],
                "filtro_estado": context["filtro_estado"],
                "filtros": [
                    {
                        "valor": valor,
                        "etiqueta": str(etiqueta),
                        "cantidad": totales[valor],
                    }
                    for valor, etiqueta in context["filtros_estado"].items()
                ],
                "filas": [_fila(fila, carga) for fila in context["filas"]],
                "puede_confirmar": puede_confirmar,
                "motivo_no_confirmar": (
                    context["motivo_no_confirmar"]
                    if pendiente and not puede_confirmar
                    else None
                ),
                "puede_deshacer": carga.esta_confirmado and not motivo_no_deshacer,
                "motivo_no_deshacer": (
                    motivo_no_deshacer if carga.esta_confirmado else None
                ),
                "resumen": context["resumen"] if puede_confirmar else None,
                "urls": {
                    **_lote(carga)["urls"],
                    "list": reverse("carga_masiva_list"),
                    "errores": (
                        reverse("carga_masiva_errores", args=[carga.pk])
                        if carga.total_errores
                        else None
                    ),
                    "confirmar": (
                        reverse("carga_masiva_confirmar", args=[carga.pk])
                        if pendiente
                        else None
                    ),
                    "deshacer": (
                        reverse("carga_masiva_deshacer", args=[carga.pk])
                        if carga.esta_confirmado
                        else None
                    ),
                    "renaper": (
                        reverse("carga_masiva_renaper", args=[carga.pk])
                        if pendiente
                        else None
                    ),
                },
                "messages": pending_messages(request),
            }
        )


# --- Row edit (``carga_masiva/fila_form.html``) --------------------------------


def _opciones(columna, valor):
    """Options of a fixed-list column for a select.

    An option that matches the stored text (ignoring case and accents, as the
    validation does) keeps that text as its value, so saving the row untouched
    never logs an edit. A stored text that matches no option is offered first,
    flagged, so the row is never changed behind the user's back.
    """
    opciones = columna.opciones
    actual = normalizar(valor)
    lista = [
        {"valor": valor if actual == normalizar(opcion) else opcion, "etiqueta": opcion}
        for opcion in opciones
    ]
    if valor and not any(actual == normalizar(opcion) for opcion in opciones):
        lista.insert(0, {"valor": valor, "etiqueta": f"{valor} (valor no válido)"})
    return lista


def _seleccionadas(columna, valor):
    """Options already chosen in a multi-option cell (``;`` separated)."""
    por_nombre = {normalizar(opcion): opcion for opcion in columna.opciones}
    elegidas, desconocidas = [], []
    for parte in str(valor).split(SEPARADOR_MULTIPLE):
        if not parte.strip():
            continue
        opcion = por_nombre.get(normalizar(parte))
        if opcion is None:
            desconocidas.append(parte.strip())
        elif opcion not in elegidas:
            elegidas.append(opcion)
    return elegidas, desconocidas


def _control(columna, valor, provincias):
    if columna.tipo in _SELECCION:
        return {"control": "select", "opciones": _opciones(columna, valor)}
    if columna.tipo == Tipo.OPCIONES:
        elegidas, desconocidas = _seleccionadas(columna, valor)
        return {
            "control": "multiple",
            "opciones": [
                {"valor": opcion, "etiqueta": opcion} for opcion in columna.opciones
            ],
            "seleccionadas": elegidas,
            "no_reconocidas": desconocidas,
        }
    if columna.tipo == Tipo.PROVINCIA:
        return {"control": "texto", "sugerencias": provincias}
    return {"control": _CONTROL_SIMPLE.get(columna.tipo, "texto")}


def _campo(columna, datos, mensajes, provincias):
    valor = str(datos.get(columna.clave, "") or "")
    return {
        "clave": columna.clave,
        "encabezado": columna.encabezado,
        "obligatoria": columna.obligatoria,
        "descripcion": columna.descripcion,
        "largo_maximo": columna.largo_maximo,
        "valor": valor,
        "errores": mensajes["errores"].get(columna.encabezado, []),
        "advertencias": mensajes["advertencias"].get(columna.encabezado, []),
        "opciones": [],
        "seleccionadas": [],
        "no_reconocidas": [],
        "sugerencias": [],
        **_control(columna, valor, provincias),
    }


def _por_columna(motivos):
    agrupados = {}
    for motivo in motivos:
        agrupados.setdefault(motivo["columna"], []).append(motivo["mensaje"])
    return agrupados


def _observaciones(fila):
    """Row messages, errors first, each linked to its field when it has one."""
    claves = {columna.encabezado: columna.clave for columna in COLUMNAS}
    return [
        {
            "nivel": nivel,
            "columna": motivo["columna"],
            "clave": claves.get(motivo["columna"]),
            "mensaje": motivo["mensaje"],
        }
        for nivel, motivos in (
            ("error", fila.errores),
            ("advertencia", fila.advertencias),
        )
        for motivo in motivos
    ]


class CargaMasivaFilaWebView(CargaMasivaWebView):
    """``GET /api/web/cdf/carga-masiva/<pk>/filas/<fila_id>/``: the native row edit form.

    A confirmed batch or a removed row answers ``redirect`` to the preview with
    the same message the native GET queues.
    """

    def get(self, request, pk, fila_id):
        vista = native_view(CargaMasivaFilaEditarView, request, pk=pk, fila_id=fila_id)
        try:
            fila = vista.get_object()
        except Http404 as exc:
            raise NotFound() from exc
        detalle = reverse("carga_masiva_detail", args=[fila.carga_id])
        if not fila.carga.esta_pendiente or fila.quitada:
            messages.error(
                request._request,  # pylint: disable=protected-access
                (
                    LOTE_CONFIRMADO
                    if not fila.carga.esta_pendiente
                    else "La fila fue quitada del lote."
                ),
            )
            return Response({"redirect": detalle})
        vista.object = fila
        vista.get_context_data()  # The native context: same rules, nothing else.
        mensajes = {
            "errores": _por_columna(fila.errores),
            "advertencias": _por_columna(fila.advertencias),
        }
        provincias = list(
            Provincia.objects.order_by("nombre").values_list("nombre", flat=True)
        )
        return Response(
            {
                "id": fila.pk,
                "numero_fila": fila.numero_fila,
                "estado": fila.estado,
                "preinscripto": _nombre(fila.datos),
                "cuil": fila.datos.get("cuil", ""),
                # Other rows with error: «Guardar y seguir» only makes sense if any.
                "otras_con_error": fila.carga.filas.filter(
                    quitada=False, estado=FilaCargaMasivaPreinscriptos.Estado.ERROR
                )
                .exclude(pk=fila.pk)
                .count(),
                "carga": {
                    "id": fila.carga_id,
                    "nombre_archivo": fila.carga.nombre_archivo,
                },
                "observaciones": _observaciones(fila),
                "secciones": [
                    {
                        "grupo": grupo,
                        "titulo": titulo,
                        "campos": [
                            _campo(
                                COLUMNAS_POR_CLAVE[clave],
                                fila.datos,
                                mensajes,
                                provincias,
                            )
                            for clave in claves
                        ],
                    }
                    for grupo, titulo, claves in SECCIONES
                ],
                "urls": {
                    "guardar": reverse(
                        "carga_masiva_fila_editar", args=[fila.carga_id, fila.pk]
                    ),
                    "quitar": reverse(
                        "carga_masiva_fila_quitar", args=[fila.carga_id, fila.pk]
                    ),
                    "detalle": detalle,
                },
                "messages": pending_messages(request),
            }
        )


# --- Edit log (``carga_masiva/ediciones.html``) --------------------------------


class CargaMasivaEdicionesWebView(CargaMasivaWebView):
    """``GET /api/web/cdf/carga-masiva/<pk>/ediciones/``: the native log, 50 per page."""

    def get(self, request, pk):
        vista = native_view(CargaMasivaEdicionesView, request, pk=pk)
        try:
            vista.object = vista.get_object()
        except Http404 as exc:
            raise NotFound() from exc
        context = vista.get_context_data()
        page = Paginator(context["ediciones"], EDICIONES_POR_PAGINA).get_page(
            request.GET.get("page")
        )
        carga = vista.object
        return Response(
            {
                **_paginacion(page),
                "id": carga.pk,
                "nombre_archivo": carga.nombre_archivo,
                "results": [
                    {
                        "fecha": date_filter(
                            timezone.localtime(edicion.fecha), "d/m/Y H:i:s"
                        ),
                        "usuario": edicion.usuario.username,
                        "numero_fila": edicion.fila.numero_fila,
                        "columna": edicion.columna,
                        "valor_anterior": edicion.valor_anterior,
                        "valor_nuevo": edicion.valor_nuevo,
                    }
                    for edicion in page.object_list
                ],
                "urls": {"detalle": context["volver_url"]},
                "messages": pending_messages(request),
            }
        )
