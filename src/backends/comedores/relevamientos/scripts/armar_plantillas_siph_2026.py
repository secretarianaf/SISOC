"""Genera las plantillas docxtpl del IV Seguimiento SIPH (v2) y del Acta de Seguimiento SIPH.

A diferencia de ``armar_plantilla_siph.py`` (que deriva la plantilla de la v1 a
partir del docx del área), estas dos se construyen desde cero con python-docx
a partir de las medidas de las especificaciones (``IV-Formulario-Seguimiento-SIPH.md``
y ``ACTA-Seguimiento-SIPH.md``, sección 4): A4, márgenes, Calibri 11, anchos de
columna en cm, tablas con borde negro, encabezado institucional
(``relevamientos/data/encabezado-institucional.png``, sin recortar) y los blancos
como tags de docxtpl que arma ``relevamientos.siph_docx``.

Se corre cuando cambia el diseño (los .docx generados se versionan):

    python -I src/backends/comedores/relevamientos/scripts/armar_plantillas_siph_2026.py

Escribe ``seguimiento_siph_v2.docx`` y ``acta_seguimiento_siph.docx`` en
``relevamientos/templates/relevamientos/docx/``. Los renglones de respuesta son
tabulaciones con guía de puntos (no cadenas de puntos): ocupan el ancho
disponible con cualquier fuente. Una respuesta vacía deja la línea punteada;
una cargada la reemplaza.
"""

# python-docx expone sus enums por metaclase: pylint no los ve.
# pylint: disable=no-name-in-module,no-member,redefined-outer-name,too-many-locals,too-many-arguments

import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ROW_HEIGHT_RULE, WD_TABLE_ALIGNMENT
from docx.enum.text import (
    WD_ALIGN_PARAGRAPH,
    WD_TAB_ALIGNMENT,
    WD_TAB_LEADER,
)
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

RAIZ = Path(__file__).resolve().parents[1]
IMAGEN = RAIZ / "data" / "encabezado-institucional.png"
DESTINO = RAIZ / "templates" / "relevamientos" / "docx"

NEGRO = "000000"
# 1 px de las referencias (150 dpi sobre A4: 67,5 px/cm) en puntos.
PX = 72 / 2.54 / 67.5


def px(valor):
    return Pt(valor * PX)


# ------------------------------------------------------------------ utilidades


def _fuente(run, negrita=False, cursiva=False, tamanio=11):
    run.font.name = "Calibri"
    run.font.size = Pt(tamanio)
    run.font.bold = negrita
    run.font.italic = cursiva
    run.font.color.rgb = None
    propiedades = run._element.get_or_add_rPr()  # pylint: disable=protected-access
    fuentes = propiedades.find(qn("w:rFonts"))
    for atributo in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        fuentes.set(qn(atributo), "Calibri")


def parrafo(  # pylint: disable=too-many-arguments
    contenedor,
    partes=(),
    *,
    alinear=None,
    izquierda=0.0,
    primera=0.0,
    antes=0,
    despues=0,
    tamanio=11,
    punteado=None,
    tabs=(),
    saltar_pagina=False,
    junto_al_siguiente=False,
    alto_exacto=None,
):
    """Párrafo con ``partes``: textos o ``(texto, {"b":…, "i":…, "t":…})``.

    ``punteado`` es la posición (cm) de una tabulación derecha con guía de
    puntos: un ``\\t`` en el texto rellena con puntos hasta ahí.
    """
    p = contenedor.add_paragraph()
    formato = p.paragraph_format
    formato.space_before = px(antes)
    formato.space_after = px(despues)
    formato.line_spacing = Pt(alto_exacto) if alto_exacto else 1.0
    formato.left_indent = Cm(izquierda)
    formato.first_line_indent = Cm(primera)
    formato.widow_control = False
    formato.page_break_before = saltar_pagina
    formato.keep_with_next = junto_al_siguiente
    if alinear is not None:
        p.alignment = alinear
    if punteado is not None:
        formato.tab_stops.add_tab_stop(
            Cm(punteado), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS
        )
    for posicion in tabs:
        formato.tab_stops.add_tab_stop(Cm(posicion))
    for parte in partes:
        texto, estilo = parte if isinstance(parte, tuple) else (parte, {})
        run = p.add_run(texto)
        _fuente(
            run,
            estilo.get("b", False),
            estilo.get("i", False),
            estilo.get("t", tamanio),
        )
    return p


def negrita(texto, **extra):
    return (texto, {"b": True, **extra})


def marcador(contenedor, etiqueta):
    """Párrafo de control de docxtpl (``{%p … %}``): no sale en el documento."""
    return parrafo(contenedor, [etiqueta])


def bloque_respuesta(contenedor, variable, lineas, ancho, **formato):
    """Respuesta larga: el texto cargado o, vacía, ``lineas`` renglones punteados."""
    marcador(contenedor, "{%p if " + variable + " %}")
    parrafo(contenedor, ["{{ " + variable + " }}"], **formato)
    marcador(contenedor, "{%p else %}")
    for _ in range(lineas):
        parrafo(contenedor, ["\t"], punteado=ancho, **formato)
    marcador(contenedor, "{%p endif %}")


def _borde(tabla):
    propiedades = tabla._tbl.tblPr  # pylint: disable=protected-access
    previo = propiedades.find(qn("w:tblBorders"))
    if previo is not None:
        propiedades.remove(previo)
    bordes = OxmlElement("w:tblBorders")
    for lado in ("top", "left", "bottom", "right", "insideH", "insideV"):
        elemento = OxmlElement(f"w:{lado}")
        elemento.set(qn("w:val"), "single")
        elemento.set(qn("w:sz"), "8")
        elemento.set(qn("w:space"), "0")
        elemento.set(qn("w:color"), NEGRO)
        bordes.append(elemento)
    propiedades.append(bordes)


def _ancho_fijo(tabla, anchos, sangria):
    propiedades = tabla._tbl.tblPr  # pylint: disable=protected-access
    for etiqueta, valor in (
        ("w:tblW", str(int(sum(anchos) * 567))),
        ("w:tblInd", str(int(sangria * 567))),
    ):
        previo = propiedades.find(qn(etiqueta))
        if previo is not None:
            propiedades.remove(previo)
        elemento = OxmlElement(etiqueta)
        elemento.set(qn("w:w"), valor)
        elemento.set(qn("w:type"), "dxa")
        propiedades.append(elemento)
    disposicion = OxmlElement("w:tblLayout")
    disposicion.set(qn("w:type"), "fixed")
    propiedades.append(disposicion)
    margenes = OxmlElement("w:tblCellMar")
    for lado, valor in (("left", 108), ("right", 108)):
        elemento = OxmlElement(f"w:{lado}")
        elemento.set(qn("w:w"), str(valor))
        elemento.set(qn("w:type"), "dxa")
        margenes.append(elemento)
    propiedades.append(margenes)
    for fila in tabla.rows:
        for celda, ancho in zip(fila.cells, anchos):
            celda.width = Cm(ancho)
    cuadricula = tabla._tbl.tblGrid  # pylint: disable=protected-access
    for columna, ancho in zip(cuadricula.findall(qn("w:gridCol")), anchos):
        columna.set(qn("w:w"), str(int(ancho * 567)))


def _centrar_vertical(celda):
    propiedades = celda._tc.get_or_add_tcPr()  # pylint: disable=protected-access
    alineacion = OxmlElement("w:vAlign")
    alineacion.set(qn("w:val"), "center")
    propiedades.append(alineacion)


def tabla(  # pylint: disable=too-many-arguments
    documento, anchos, filas, *, sangria=0.0, alto=None, centrar=True
):
    """Tabla de bordes negros. ``filas`` es una lista de listas de celdas: cada
    celda es una lista de párrafos ``(partes, formato)`` (ver ``parrafo``)."""
    cuerpo = documento.add_table(rows=len(filas), cols=len(anchos))
    cuerpo.alignment = WD_TABLE_ALIGNMENT.LEFT
    cuerpo.autofit = False
    _borde(cuerpo)
    _ancho_fijo(cuerpo, anchos, sangria)
    for fila, contenido in zip(cuerpo.rows, filas):
        if alto:
            fila.height = Cm(alto)
            fila.height_rule = WD_ROW_HEIGHT_RULE.AT_LEAST
        for celda, partes in zip(fila.cells, contenido):
            parrafo_vacio = celda.paragraphs[0]
            parrafo_vacio._element.getparent().remove(  # pylint: disable=protected-access
                parrafo_vacio._element  # pylint: disable=protected-access
            )
            for texto, formato in partes:
                parrafo(celda, texto, **formato)
            if centrar:
                _centrar_vertical(celda)
    return cuerpo


def _campo_pagina(p):
    """Número de página (campo PAGE) en un párrafo."""
    run = p.add_run()
    _fuente(run)
    for tipo, texto in (("begin", None), (None, " PAGE "), ("end", None)):
        if tipo:
            elemento = OxmlElement("w:fldChar")
            elemento.set(qn("w:fldCharType"), tipo)
        else:
            elemento = OxmlElement("w:instrText")
            elemento.set(qn("xml:space"), "preserve")
            elemento.text = texto
        run._r.append(elemento)  # pylint: disable=protected-access


def documento_base(  # pylint: disable=too-many-arguments
    *, ancho, superior, inferior, lateral, ancho_imagen, numero_pagina
):
    """A4 con sus márgenes, Calibri 11 y el encabezado institucional.

    El logo va en el encabezado de la primera página, pegado al borde superior,
    como en el original: el cuerpo arranca debajo de él.
    """
    documento = Document()
    estilo = documento.styles["Normal"]
    estilo.font.name = "Calibri"
    estilo.font.size = Pt(11)
    estilo.paragraph_format.space_after = Pt(0)
    estilo.paragraph_format.line_spacing = 1.0
    seccion = documento.sections[0]
    seccion.start_type = WD_SECTION.NEW_PAGE
    seccion.page_width = Cm(ancho)
    seccion.page_height = Cm(29.70)
    seccion.top_margin = Cm(superior)
    seccion.bottom_margin = Cm(inferior)
    seccion.left_margin = Cm(lateral)
    seccion.right_margin = Cm(lateral)
    seccion.header_distance = Cm(0)
    seccion.footer_distance = Cm(0.5)
    seccion.different_first_page_header_footer = True
    cabecera = seccion.first_page_header
    cabecera.is_linked_to_previous = False
    inicial = cabecera.paragraphs[0]
    inicial.alignment = WD_ALIGN_PARAGRAPH.CENTER
    inicial.paragraph_format.space_after = Pt(0)
    inicial.add_run().add_picture(str(IMAGEN), width=Cm(ancho_imagen))
    # Las páginas siguientes no llevan logo.
    seccion.header.is_linked_to_previous = False
    if numero_pagina:
        for pie in (seccion.first_page_footer, seccion.footer):
            pie.is_linked_to_previous = False
            p = pie.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
            _campo_pagina(p)
    return documento


def titulos_centrados(documento, renglones, antes):
    for indice, texto in enumerate(renglones):
        parrafo(
            documento,
            [negrita(texto)],
            alinear=WD_ALIGN_PARAGRAPH.CENTER,
            antes=antes if indice == 0 else 0,
        )


def seccion_numerada(documento, numero, texto, *, antes, despues=0, izquierda=0.64):
    """ "1.  TÍTULO": número y texto con sangría francesa, en negrita."""
    return parrafo(
        documento,
        [negrita(f"{numero}\t{texto}")],
        izquierda=izquierda + 0.64,
        primera=-0.64,
        tabs=(izquierda + 0.64,),
        antes=antes,
        despues=despues,
        junto_al_siguiente=True,
    )


def casilla(variable):
    return "{{ " + variable + " }}"


# ------------------------------------------------------------------ IV v2

ANCHO_PUNTOS_IV = 17.0  # cm útiles a partir del margen izquierdo


def armar_iv():
    """IV-Formulario Seguimiento de SIPH (v2)."""
    d = documento_base(
        ancho=21.01,
        superior=0.64,
        inferior=1.27,
        lateral=1.5,
        ancho_imagen=15.56,
        numero_pagina=True,
    )
    ancho = ANCHO_PUNTOS_IV
    titulos_centrados(
        d,
        [
            "ABORDAJE COMUNITARIO",
            "FORMULARIO DE SEGUIMIENTO DE ESPACIOS COMUNITARIOS",
            "SERVICIOS INTEGRALES DE PROMOCIÓN HUMANA",
            "LÍNEA TRADICIONAL y MÓDULOS SECOS",
            "-Referente Organización y/o Referente del Espacio Comunitario-",
        ],
        antes=20,
    )
    identificacion = [
        ("Nombre de la Organización Solicitante:", "organizacion"),
        ("Código Proyecto:", "codigo_proyecto"),
        ("Nombre del Punto de Entrega/Espacio Comunitario:", "comedor_nombre"),
        (
            "Código del Punto de Entrega/Espacio Comunitario (ID Externo):",
            "codigo_externo",
        ),
        ("ID SISOC:", "id_sisoc"),
        ("ID Relevamiento:", "id_relevamiento"),
    ]
    for indice, (etiqueta, variable) in enumerate(identificacion):
        parrafo(
            d,
            [negrita(etiqueta), " {{ " + variable + " }}"],
            izquierda=1.2,
            antes=62 if indice == 0 else 0,
            despues=52 if indice == len(identificacion) - 1 else 0,
        )
    tabla(
        d,
        [17.25],
        [
            [
                [
                    (
                        [
                            "Fecha y horario de la visita ",
                            ("(Día/ mes/ año) (hh:mm)", {"i": True}),
                            " {{ fecha_hora }}",
                        ],
                        {},
                    )
                ]
            ]
        ],
        sangria=0.35,
    )
    seccion_numerada(d, "1.", "DATOS DE LA PERSONA ENTREVISTADA", antes=84, despues=56)
    etiquetas = [
        ("Nombre y Apellido", "ent_nombre_apellido"),
        ("DNI del entrevistado", "ent_dni"),
        ("Cargo o Función", "ent_cargo"),
    ]
    tabla(
        d,
        [4.02, 13.23],
        [
            [
                [([negrita(etiqueta, t=10)], {"izquierda": 0.4})],
                [(["{{ " + variable + " }}"], {"izquierda": 0.1})],
            ]
            for etiqueta, variable in etiquetas
        ],
        sangria=0.49,
        alto=0.86,
    )
    seccion_numerada(
        d, "2.", "ACTIVIDADES DE SERVICIOS INTEGRALES DE PROMOCIÓN HUMANA", antes=38
    )
    parrafo(
        d,
        [negrita("2.1.Nombre de la actividad: "), "{{ actividad_nombre }}"],
        izquierda=0.64,
        antes=36,
        despues=29,
        punteado=ancho,
    )
    encabezados = [
        "Tipo de actividad",
        "Subtipo de actividad",
        "Días de funcionamiento de la actividad",
        "Horario de funcionamiento de la actividad",
    ]
    tabla(
        d,
        [4.00, 4.25, 4.25, 4.75],
        [
            [
                [
                    (
                        [negrita(texto, t=12)],
                        {"alinear": WD_ALIGN_PARAGRAPH.CENTER},
                    )
                ]
                for texto in encabezados
            ],
            [
                [(["{{ tipo }}"], {})],
                [(["{{ subtipo }}"], {})],
                [(["{{ dias }}"], {})],
                [(["{{ horario }}"], {})],
            ],
        ],
        sangria=0.49,
    )
    parrafo(
        d,
        [
            negrita(
                "2.2.¿La actividad mencionada se realiza en el espacio comunitario?"
            ),
            "  SÍ {{ cb_actividad_si }} NO {{ cb_actividad_no }}",
        ],
        izquierda=0.64,
        antes=32,
    )
    parrafo(
        d,
        [
            negrita("En caso de responder NO, especificar el motivo "),
            "{{ actividad_en_espacio_motivo }}",
        ],
        antes=33,
        punteado=ancho,
    )
    parrafo(
        d,
        [negrita("2.3.Datos del domicilio del Espacio donde se brinda la actividad:")],
        izquierda=0.64,
        antes=26,
        despues=34,
        junto_al_siguiente=True,
    )
    domicilio = [
        ("Calle", "calle"),
        ("Número", "numero"),
        ("Manzana", "manzana"),
        ("Lote", "lote"),
        ("Barrio", "barrio"),
        ("Localidad", "localidad"),
        ("Municipio", "municipio"),
        ("Provincia", "provincia"),
    ]

    def filas_domicilio(items):
        return [
            [
                [([etiqueta], {"izquierda": 0.1})],
                [(["{{ " + variable + " }}"], {"izquierda": 0.1})],
            ]
            for etiqueta, variable in items
        ]

    # Una sola tabla: el salto a la página 2 lo decide el flujo (con respuestas
    # cargadas las filas de arriba crecen y el corte cae en otra fila).
    tabla(d, [5.07, 12.19], filas_domicilio(domicilio), sangria=0.49, alto=0.86)

    seccion_numerada(
        d, "3.", "DETALLE DEL FINANCIAMIENTO DE LA ACTIVIDAD", antes=37, despues=0
    )
    parrafo(
        d,
        [
            negrita(
                "3.1.En los últimos tres meses, ¿el financiamiento recibido fue "
                "utilizado según lo planificado?:"
            ),
            " Sí {{ cb_fin_si }}  No {{ cb_fin_no }}",
        ],
        izquierda=0.64,
        antes=35,
    )
    parrafo(
        d,
        [
            negrita(
                "3.2.En caso de responder SÍ ¿En qué componente se utilizó dicho "
                "financiamiento en los últimos tres meses?"
            )
        ],
        izquierda=0.64,
        antes=32,
    )
    componentes = [
        (
            "cb_comp_talleristas",
            "Retribución talleristas. Detallar cuántos: ",
            "financiamiento_talleristas_cantidad",
        ),
        (
            "cb_comp_materiales",
            "Materiales/insumos/equipamiento. Detallar cuáles: ",
            "financiamiento_materiales_detalle",
        ),
        (
            "cb_comp_adecuacion",
            "Adecuación mínima de servicios básicos. Detallar cuáles: ",
            "financiamiento_adecuacion_detalle",
        ),
    ]
    for marca, texto, variable in componentes:
        parrafo(
            d,
            [casilla(marca) + " " + texto + "{{ " + variable + " }}"],
            izquierda=0.64,
            punteado=ancho,
        )
    parrafo(
        d,
        [
            negrita("3.2.1. En caso de responder NO, justificar "),
            "{{ financiamiento_justificacion }}",
        ],
        izquierda=0.76,
        antes=24,
        punteado=ancho,
    )
    parrafo(
        d,
        [
            negrita(
                "3.3. Además de lo financiado por Abordaje Comunitario, ¿reciben "
                "otros recursos para esta actividad?"
            )
        ],
        izquierda=0.76,
        antes=28,
    )
    parrafo(
        d,
        [
            "{{ cb_otros_si }} Si\t{{ cb_otros_no }} No    "
            "(En caso de respuesta negativa pasa a pregunta 3.4)"
        ],
        izquierda=0.76,
        antes=15,
        tabs=(3.2,),
    )
    parrafo(
        d,
        [negrita("3.3.1 ¿Cuál es el origen?"), " (opción múltiple)"],
        izquierda=0.76,
        antes=17,
    )
    for variable, texto in (
        ("cb_origen_nacional", "Estado Nacional"),
        ("cb_origen_provincial", "Estado Provincial"),
        ("cb_origen_municipal", "Estado Municipal"),
        ("cb_origen_donaciones", "Donaciones"),
        ("cb_origen_otros", "Otros"),
    ):
        parrafo(d, [casilla(variable) + " " + texto], izquierda=0.76)
    parrafo(
        d,
        [negrita("3.3.2 ¿En qué consisten o a qué se destinan estos recursos?")],
        izquierda=0.64,
        antes=32,
        despues=31,
    )
    bloque_respuesta(d, "otros_recursos_destino", 4, ancho, izquierda=0.76)

    parrafo(
        d,
        [
            negrita(
                "3.4 ¿Qué mejoras percibieron a partir de la implementación de los "
                "fondos SIPH? (Respuesta múltiple)"
            )
        ],
        izquierda=0.64,
        antes=30,
    )
    textos_mejoras = [
        "Reconocimiento económico a talleristas",
        "Incorporación de nuevos talleristas",
        "Ampliación de días y horarios de las actividades o de su carga horaria",
        "Incorporación de nuevas actividades",
        "Mayor participación de los asistentes a las actividades",
        "Calidad de los insumos/materiales/equipamiento para el desarrollo de las actividades",
        "Otras. Especificar:",
        "Ninguna",
    ]
    for indice, texto in enumerate(textos_mejoras, start=1):
        extra = " {{ mejoras_otras }}" if texto.startswith("Otras") else ""
        parrafo(
            d, [casilla(f"cb_mejora_{indice}") + " " + texto + extra], izquierda=0.76
        )
    parrafo(
        d,
        [
            negrita(
                "3.5.¿Qué dificultades surgieron desde la recepción de los fondos? "
                "(Respuesta múltiple)"
            )
        ],
        izquierda=0.64,
        antes=31,
    )
    textos_dificultades = [
        "Problemas con la retribución/facturación de los talleristas",
        "Problemas con la facturación de los insumos/materiales/equipamiento",
        "Problemas con las rendiciones de cuentas",
        "Otras. Especificar:",
        "Ninguna",
    ]
    for indice, texto in enumerate(textos_dificultades, start=1):
        extra = " {{ dificultades_otras }}" if texto.startswith("Otras") else ""
        parrafo(d, [casilla(f"cb_dif_{indice}") + " " + texto + extra], izquierda=0.76)
    parrafo(
        d,
        [
            negrita("3.6. ¿Reciben demandas para realizar otras actividades?  "),
            negrita("No "),
            "{{ cb_dem_no }} ",
            negrita("Sí "),
            "{{ cb_dem_si }} ",
            negrita("Cuál/es? "),
            "{{ demandas_cuales }}",
        ],
        izquierda=0.64,
        antes=35,
        punteado=ancho,
    )
    parrafo(
        d,
        [negrita("4. COMENTARIOS FINALES")],
        izquierda=0.64,
        antes=30,
        junto_al_siguiente=True,
    )
    parrafo(
        d,
        [
            "Incorporar en este apartado toda aquella información que refiera a la "
            "actividad brindada por el espacio comunitario, así como una ampliación "
            "de lo consignado en las preguntas previas. Es decir, todo lo que aporte "
            "información pertinente sobre el funcionamiento de la actividad de "
            "Servicios Integrales de Promoción Humana (por ejemplo, modificaciones "
            "en cuanto a los días y horarios de la actividad, etc.)."
        ],
        alinear=WD_ALIGN_PARAGRAPH.JUSTIFY,
        izquierda=0.64,
    )
    bloque_respuesta(d, "comentarios_finales", 4, ancho, izquierda=0.76)
    parrafo(
        d,
        [negrita("5. LA ENTREVISTA SE REALIZÓ DE FORMA:")],
        izquierda=0.76,
        antes=28,
        junto_al_siguiente=True,
    )
    parrafo(d, ["{{ cb_presencial }} Presencial"], izquierda=1.2)
    parrafo(d, ["{{ cb_virtual }} Virtual"], izquierda=1.2, despues=62)
    tabla(
        d,
        [8.88, 8.56],
        [
            [
                [
                    (
                        [
                            negrita("Firma del entrevistado"),
                            " (en caso de ser presencial)",
                        ],
                        {"izquierda": 0.4},
                    )
                ],
                [(["{{ firma }}"], {})],
            ],
            [
                [([negrita("Nombre y apellido del técnico")], {"izquierda": 0.4})],
                [(["{{ tecnico_nombre }}"], {"izquierda": 0.1})],
            ],
        ],
        sangria=0.49,
        alto=0.96,
        centrar=False,
    )
    return d


# ------------------------------------------------------------------ Acta

ANCHO_PUNTOS_ACTA = 17.15


def armar_acta():
    """ACTA de Seguimiento de SIPH."""
    d = documento_base(
        ancho=21.00,
        superior=0.25,
        inferior=2.54,
        lateral=1.91,
        ancho_imagen=14.94,
        numero_pagina=False,
    )
    ancho = ANCHO_PUNTOS_ACTA
    titulos_centrados(
        d,
        [
            "ABORDAJE COMUNITARIO",
            "ACTA DE SEGUIMIENTO DE ESPACIOS COMUNITARIOS",
            "SERVICIOS INTEGRALES DE PROMOCIÓN HUMANA",
            "LÍNEA TRADICIONAL y MÓDULOS SECOS",
            "-Responsable Actividad SIPH-",
        ],
        antes=20,
    )
    identificacion = [
        ("Código Proyecto:", "codigo_proyecto"),
        ("Nombre del Punto de Entrega/Espacio Comunitario:", "comedor_nombre"),
        (
            "Código del Punto de Entrega/Espacio Comunitario (ID Externo):",
            "codigo_externo",
        ),
        ("ID SISOC:", "id_sisoc"),
        ("ID Relevamiento:", "id_relevamiento"),
        ("Nombre de la Actividad:", "actividad_nombre_encabezado"),
    ]
    for indice, (etiqueta, variable) in enumerate(identificacion):
        parrafo(
            d,
            [negrita(etiqueta), " {{ " + variable + " }}"],
            antes=62 if indice == 0 else 0,
            despues=23 if indice == len(identificacion) - 1 else 0,
        )
    tabla(
        d,
        [17.25],
        [
            [
                [
                    (
                        [
                            negrita(
                                "Fecha y horario de la visita (Día/ mes/ año) (hh:mm)"
                            ),
                            " {{ fecha_hora }}",
                        ],
                        {"izquierda": 0.1},
                    )
                ]
            ]
        ],
    )
    seccion_numerada(d, "1.", "FUNCIONAMIENTO", antes=32, izquierda=0.62)
    parrafo(
        d,
        [
            "Dado que el objetivo de la entrevista es constatar el funcionamiento de "
            "las actividades del Servicio Integral de Promoción Humana del Espacio "
            "Comunitario de referencia, marcar con una X según corresponda. En caso "
            "de no funcionar o encontrarse cerrado, indicar el motivo."
        ],
        despues=31,
    )
    centrado = {"alinear": WD_ALIGN_PARAGRAPH.CENTER}
    tabla(
        d,
        [5.50, 1.05, 4.95, 1.24, 3.31, 1.20],
        [
            [
                [([negrita("Abierto, con actividad")], centrado)],
                [(["{{ x_abierto_con }}"], centrado)],
                [([negrita("Abierto, sin actividad")], centrado)],
                [(["{{ x_abierto_sin }}"], centrado)],
                [([negrita("Cerrado")], centrado)],
                [(["{{ x_cerrado }}"], centrado)],
            ]
        ],
    )
    parrafo(
        d,
        [negrita("Motivo: "), "{{ motivo }}"],
        antes=36,
        punteado=ancho,
    )
    seccion_numerada(
        d,
        "2.",
        "DATOS DE LA PERSONA ENTREVISTADA",
        antes=30,
        despues=36,
        izquierda=0.62,
    )
    etiquetas = [
        ("Nombre y Apellido", "ent_nombre_apellido"),
        ("DNI del entrevistado", "ent_dni"),
        ("Cargo o función", "ent_cargo"),
    ]
    tabla(
        d,
        [4.02, 12.23],
        [
            [
                [([negrita(etiqueta)], {"izquierda": 0.1})],
                [(["{{ " + variable + " }}"], {"izquierda": 0.1})],
            ]
            for etiqueta, variable in etiquetas
        ],
        sangria=0.49,
        alto=0.86,
    )
    seccion_numerada(
        d,
        "3.",
        "ACTIVIDADES DE SERVICIOS INTEGRALES DE PROMOCIÓN HUMANA",
        antes=65,
        izquierda=0.62,
    )
    parrafo(
        d,
        [negrita("3.1. Nombre de la actividad: "), "{{ actividad_nombre }}"],
        izquierda=0.74,
        antes=37,
        despues=36,
        punteado=ancho,
    )
    encabezados = [
        "Tipo de actividad",
        "Subtipo de actividad",
        "Días de funcionamiento de la actividad",
        "Horario de funcionamiento de la actividad",
        "Cantidad de personas observadas",
    ]
    tabla(
        d,
        [3.98, 4.25, 3.50, 3.75, 2.50],
        [
            [[([negrita(texto)], centrado)] for texto in encabezados],
            [
                [(["{{ tipo }}"], {})],
                [(["{{ subtipo }}"], {})],
                [(["{{ dias }}"], {})],
                [(["{{ horario }}"], {})],
                [(["{{ personas }}"], {})],
            ],
        ],
        alto=1.26,
        centrar=False,
    )
    parrafo(
        d,
        [
            negrita(
                "3.2.  ¿Percibieron mejoras en el desarrollo de la actividad desde la "
                "implementación de los fondos SIPH? ¿Cuáles?"
            )
        ],
        izquierda=0.74,
        antes=32,
        saltar_pagina=True,
        junto_al_siguiente=True,
    )
    bloque_respuesta(d, "mejoras_percibidas", 5, ancho)
    parrafo(
        d,
        [
            negrita(
                "3.2.  ¿Surgieron dificultades en el desarrollo de la actividad desde "
                "la recepción de los fondos SIPH? ¿Cuáles?"
            )
        ],
        izquierda=0.74,
        antes=28,
        junto_al_siguiente=True,
    )
    bloque_respuesta(d, "dificultades_surgidas", 5, ancho)
    seccion_numerada(d, "4.", "COMENTARIOS FINALES", antes=31, izquierda=0)
    bloque_respuesta(d, "comentarios_finales", 5, ancho)
    seccion_numerada(
        d, "5.", "LA ENTREVISTA SE REALIZÓ DE FORMA:", antes=34, izquierda=0
    )
    parrafo(d, [negrita("{{ cb_presencial }} Presencial")], izquierda=1.38)
    parrafo(d, [negrita("{{ cb_virtual }} Virtual")], izquierda=1.38, despues=65)
    tabla(
        d,
        [8.88, 8.56],
        [
            [
                [([negrita("Firma del entrevistado")], {"izquierda": 0.6})],
                [(["{{ firma }}"], {})],
            ],
            [
                [([negrita("Nombre y apellido del técnico")], {"izquierda": 0.6})],
                [(["{{ tecnico_nombre }}"], {"izquierda": 0.1})],
            ],
        ],
        sangria=0.49,
        alto=0.96,
        centrar=False,
    )
    return d


def main(destino):
    destino = Path(destino)
    destino.mkdir(parents=True, exist_ok=True)
    armar_iv().save(str(destino / "seguimiento_siph_v2.docx"))
    armar_acta().save(str(destino / "acta_seguimiento_siph.docx"))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else DESTINO)
