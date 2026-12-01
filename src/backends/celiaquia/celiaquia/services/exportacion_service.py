"""Exportaciones de la API v2 de Celiaquia: bandeja filtrada y resumen del reporte.

Las vistas pasan datos ya acotados por rol (`scope_expedientes` o el propio
`reporte_service`): aca solo se arma el libro. El reporte exporta agregados y
nunca filas por persona, para no abrir una salida nueva de datos personales.
"""

from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook

COLUMNAS_BANDEJA = [
    "ID",
    "Número de expediente",
    "Creación",
    "Provincia",
    "Estado",
    "Equipo técnico",
    "Legajos",
]


def _a_bytes(libro: Workbook) -> bytes:
    salida = BytesIO()
    libro.save(salida)
    return salida.getvalue()


def libro_bandeja(filas: list[dict]) -> bytes:
    """Una fila por expediente, con las mismas columnas que la bandeja."""

    libro = Workbook()
    hoja = libro.active
    hoja.title = "Expedientes"
    hoja.append(COLUMNAS_BANDEJA)
    for fila in filas:
        hoja.append(
            [
                fila["id"],
                fila.get("numero_expediente") or "",
                fila.get("creacion") or "",
                fila.get("provincia") or "",
                fila.get("estado") or "",
                ", ".join(fila.get("equipo_tecnico") or []),
                fila.get("legajos_total") or 0,
            ]
        )
    return _a_bytes(libro)


def _grupo(hoja, titulo: str, filas: list[tuple[str, int]]) -> None:
    hoja.append([])
    hoja.append([titulo, "Legajos"])
    for etiqueta, cantidad in filas:
        hoja.append([etiqueta, cantidad])


def libro_reporte(payload: dict) -> bytes:
    """Resumen del reporte por provincias: totales y grupos, sin personas."""

    libro = Workbook()
    hoja = libro.active
    hoja.title = "Resumen"
    hoja.append(["Indicador", "Valor"])
    hoja.append(["Legajos", payload.get("total_casos", 0)])
    hoja.append(["Documentación completa", payload.get("casos_documentos_ok", 0)])
    hoja.append(
        ["Documentación completa (%)", payload.get("porcentaje_documentos_ok", 0)]
    )

    _grupo(
        hoja,
        "Legajos por provincia",
        [
            (item.get("nombre", ""), item.get("casos", 0))
            for item in payload.get("expedientes_por_provincia", [])
        ],
    )
    _grupo(
        hoja,
        "Revisión técnica",
        [
            (item.get("label", ""), item.get("count", 0))
            for item in payload.get("resumen_validacion", [])
        ],
    )
    _grupo(
        hoja,
        "Aprobados por rol",
        [
            (item.get("label", ""), item.get("count", 0))
            for item in (payload.get("clasificacion_aprobados") or {}).get("items", [])
        ],
    )
    _grupo(
        hoja,
        "Actividad mensual",
        [
            (item.get("label", ""), item.get("count", 0))
            for item in payload.get("tendencia_mensual", [])
        ],
    )
    return _a_bytes(libro)
