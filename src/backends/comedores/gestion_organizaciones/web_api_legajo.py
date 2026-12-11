"""Legajo sections of the organization data blocks (O05.01): proyectos y convenio, comedores.

Each builder receives the context the native partial would have received
(``with`` arguments included) and returns the JSON React draws in the
partial's placeholder (see ``web_api_secciones``). Texts, defaults and
permissions are the partial's own; nothing is recomputed.
"""

from django.urls import reverse

from gestion_organizaciones.templatetags.organizaciones_tags import (
    etiqueta_territorial,
)
from gestion_organizaciones.web_api_convenio import _resumen, datos_convenio
from gestion_organizaciones.web_api_secciones import seccion

EDITAR_ABORDAJE = "#abordaje-card"


def _editar(organizacion):
    return reverse("organizacion_editar", args=[organizacion.pk]) + EDITAR_ABORDAJE


@seccion("organizaciones/partials/legajo/proyectos_convenio.html")
def seccion_proyectos_convenio(contexto):
    """``legajo/proyectos_convenio.html``: projects with región, subzona, territoriales and convenio."""
    organizacion = contexto["organizacion"]
    gestionar = bool(contexto.get("puede_gestionar_organizaciones"))
    permite_convenio = bool(contexto.get("permite_convenio"))
    filas = list(contexto.get("filas") or [])
    con_region_anterior = bool(
        organizacion.region_abordaje_id or organizacion.subzona_abordaje_id
    )
    return {
        "kind": "proyectos_convenio",
        "title": contexto.get("titulo") or "",
        "color": contexto.get("color") or "otro",
        "can_manage": gestionar,
        "edit_url": _editar(organizacion) if gestionar else None,
        "allows_convenio": permite_convenio,
        "is_tradicional": bool(contexto.get("es_linea_tradicional")),
        "total": len(filas),
        "rows": [
            {
                "project": {
                    "id": fila["proyecto"].pk,
                    "code": fila["proyecto"].codigo,
                    "region": (
                        str(fila["proyecto"].region_abordaje)
                        if fila["proyecto"].region_abordaje
                        else None
                    ),
                    "subzona": str(fila["proyecto"].subzona_abordaje or "-"),
                    "territorials": [
                        etiqueta_territorial(t)
                        for t in fila["proyecto"].territoriales.all()
                    ],
                },
                "convenio": datos_convenio(fila["convenio"]),
                "summary": _resumen(fila["resumen"]),
                "url": (
                    reverse(
                        "organizacion_proyecto_convenio", args=[fila["proyecto"].pk]
                    )
                    if gestionar and permite_convenio
                    else None
                ),
            }
            for fila in filas
        ],
        "legacy_region": (
            {
                "region": str(organizacion.region_abordaje or "-"),
                "subzona": str(organizacion.subzona_abordaje or "-"),
            }
            if con_region_anterior
            else None
        ),
        "territorials_sin_proyecto": [
            etiqueta_territorial(t)
            for t in contexto.get("territoriales_sin_proyecto") or []
        ],
    }


def _nombre(objeto):
    return objeto.nombre if objeto else None


def _validacion(comedor):
    if comedor.estado_validacion == "Validado":
        return "ok"
    if comedor.estado_validacion == "No Validado":
        return "no"
    return "pending"


@seccion("organizaciones/partials/legajo/comedores.html")
def seccion_comedores(contexto):
    """``legajo/comedores.html``: the spaces (comedores) of the program or of "sin programa"."""
    comedores = list(contexto.get("comedores") or [])
    return {
        "kind": "comedores",
        "title": contexto.get("titulo") or "",
        "color": contexto.get("color") or "otro",
        "show_code": bool(contexto.get("mostrar_codigo")),
        "show_program": bool(contexto.get("mostrar_programa")),
        "total": len(comedores),
        "rows": [
            {
                "id": comedor.pk,
                "name": comedor.nombre,
                "url": reverse("comedor_detalle", args=[comedor.pk]),
                "caritas": bool(comedor.es_caritas),
                "type": _nombre(comedor.tipocomedor) or "-",
                "code": (
                    comedor.proyecto.codigo
                    if comedor.proyecto
                    else comedor.codigo_de_proyecto or None
                ),
                "program": _nombre(comedor.programa) or "-",
                "province": _nombre(comedor.provincia) or "-",
                "municipality": _nombre(comedor.municipio) or "-",
                "locality": _nombre(comedor.localidad) or "-",
                "address": f"{comedor.calle or '-'} {comedor.numero or 'S/N'}",
                "referent": (
                    f"{comedor.referente.nombre} {comedor.referente.apellido}"
                    if comedor.referente
                    else None
                ),
                "validation": _validacion(comedor),
            }
            for comedor in comedores
        ],
    }
