"""Planilla de ejemplo para importar expedientes de pago.

Se descarga desde el listado de "Importar Expedientes" para que quien arma el
archivo sepa qué columnas lleva. Las cabeceras son las que reconoce
``HEADER_MAP`` (``services.py``); un test verifica que las lea todas.
"""

from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

NOMBRE_ARCHIVO = "ejemplo_expedientes_de_pago.xlsx"
CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# (cabecera, valor de ejemplo, obligatoria, descripción)
COLUMNAS = (
    ("ID", 1234, True, "ID del comedor en SISOC."),
    (
        "Organización",
        "Asociación Civil Ejemplo",
        False,
        "Nombre de la organización.",
    ),
    ("Expediente del convenio", "EX-2026-00000001-APN-XXX#MCH", False, ""),
    (
        "Expediente de pago",
        "EX-2026-00000002-APN-XXX#MCH",
        True,
        "Un complementario puede repetir el de su principal; en otro caso no "
        "puede estar cargado.",
    ),
    ("Prestaciones mensuales desayuno", 150, False, "Número entero."),
    ("Prestaciones mensuales almuerzo", 0, False, "Número entero."),
    ("Prestaciones mensuales merienda", 0, False, "Número entero."),
    ("Prestaciones mensuales cena", 750, False, "Número entero."),
    ("Monto mensual desayuno", 57450, False, "Importe numérico."),
    ("Monto mensual almuerzo", 0, False, "Importe numérico."),
    ("Monto mensual merienda", 0, False, "Importe numérico."),
    ("Monto mensual cena", 572250, False, "Importe numérico."),
    ("Total prestaciones", 629700, False, "Importe numérico."),
    ("Gastos accesorios 6%", 37782, False, "Importe numérico."),
    ("Total", 667482, False, "Importe numérico."),
    (
        "Mes de pago",
        "mayo",
        True,
        "Nombre o número del mes (mayo o 5). Todas las filas del archivo van "
        "con el mismo mes y año.",
    ),
    ("Año", 2026, True, "Año de pago, con cuatro cifras."),
    (
        "Mes de convenio",
        4,
        True,
        "Mes del convenio que se paga: de 1 a la duración del convenio.",
    ),
    ("Duración convenio", 6, True, "6 o 12."),
    (
        "Fecha de pago al banco",
        "15/05/2026",
        False,
        "Formato DD/MM/AAAA.",
    ),
)

INDICACIONES = (
    "Una fila por comedor. La primera fila son las cabeceras, con estos nombres.",
    "El archivo puede ser .xlsx o .csv (con coma o punto y coma).",
    "Al subirlo se elige el tipo de lote: Principal (uno por mes de pago) o "
    "Complementario (suma comedores a un mes que ya tiene principal; se elige "
    "la principal y se puede indicar el motivo).",
    "Un comedor no puede repetirse entre la principal y los complementarios "
    "del mismo mes.",
    "No hace falta incluir datos de domicilio (provincia, partido, calle, "
    "etc.): el sistema no los usa.",
    "La fecha de acreditación se carga después, desde el detalle del lote.",
)

_CABECERA = Font(bold=True, color="FFFFFF")
_RELLENO = PatternFill("solid", fgColor="3B8580")


def generar_plantilla():
    """Devuelve el contenido del Excel de ejemplo."""
    libro = Workbook()
    hoja = libro.active
    hoja.title = "Expedientes"
    hoja.append([cabecera for cabecera, *_ in COLUMNAS])
    hoja.append([valor for _cabecera, valor, *_ in COLUMNAS])
    for celda in hoja[1]:
        celda.font = _CABECERA
        celda.fill = _RELLENO
        hoja.column_dimensions[celda.column_letter].width = max(
            14, len(str(celda.value)) + 4
        )
    hoja.freeze_panes = "A2"

    ayuda = libro.create_sheet("Instrucciones")
    ayuda.append(["Columna", "Obligatoria", "Qué va"])
    for cabecera, _valor, obligatoria, descripcion in COLUMNAS:
        ayuda.append([cabecera, "Sí" if obligatoria else "No", descripcion])
    ayuda.append([])
    for indicacion in INDICACIONES:
        ayuda.append([indicacion])
    for celda in ayuda[1]:
        celda.font = _CABECERA
        celda.fill = _RELLENO
    ayuda.column_dimensions["A"].width = 34
    ayuda.column_dimensions["B"].width = 13
    ayuda.column_dimensions["C"].width = 80
    for fila in ayuda.iter_rows(min_row=2):
        for celda in fila:
            celda.alignment = Alignment(wrap_text=True, vertical="top")

    salida = BytesIO()
    libro.save(salida)
    return salida.getvalue()
