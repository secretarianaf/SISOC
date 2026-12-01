"""Tablero de DataCalle: agregados de los operativos y casos, ya recortados al alcance.

Devuelve solo cantidades (nada que identifique a una persona): una fila por
provincia × municipio × lugar × día, los operativos con sus fechas y la ubicación
promedio de cada municipio. Los filtros de la pantalla (fecha, provincia,
municipio, lugar) se aplican en el navegador sobre estos datos.

Reglas de conteo (las mismas de ``encuestas.resumen_de_casos``):

- personas observadas = suma de ``personas_observadas`` de las cabeceras de grupo;
- entrevistadas = ``realiza_entrevista == "si"``; ``""`` = menor de 14 (la app no
  entrevista); otro valor = el motivo por el que no se entrevistó;
- sin encuesta abierta = personas del grupo sin caso cargado (pasa en
  dispositivos, donde un grupo puede ser todo el lugar).

Cada grupo cuenta en el día en que se observó (fecha de su cabecera, en hora de
Argentina) con todos sus casos, para que un grupo relevado cerca de la
medianoche no quede partido en dos días. Si la fecha de la encuesta es posterior
al día en que se cargó, cuenta el día de carga.
"""

from collections import Counter, defaultdict

from django.utils import timezone

from datacalle.models import Encuesta, Relevamiento
from datacalle.services.instrumento import get_catalogos

FRANJAS = ("r0a5", "r6a13", "r14a17", "r18a29", "r30a45", "r46a64", "r65mas")
FRANJAS_ENTREVISTA = FRANJAS[2:]
SEXOS = ("varon", "mujer", "noSeObserva")
ESTADOS = tuple(Relevamiento.Estado.values)
SIN_MUNICIPIO = "(sin municipio)"

# Respuesta única: pregunta -> (pregunta previa, respuesta que la habilita) o None
SIMPLES = {
    "identidadGenero": None,
    "tieneDocumento": None,
    "documentoTipo": ("tieneDocumento", "si"),
    "motivoNoTieneDocumento": ("tieneDocumento", "no"),
    "tieneDiscapacidad": None,
    "certificadoDiscapacidad": ("tieneDiscapacidad", "si"),
    "motivoNoTieneCertificado": ("certificadoDiscapacidad", "no"),
    "tieneHijos": None,
    "desdeCuandoCalle": None,
    "primeraVezCalle": None,
    "dondeDuermeEstaNoche": None,
    "asisteComedor": None,
    "vivioSiempreLocalidad": None,
    "dondeViviaAntes": ("vivioSiempreLocalidad", "no"),
    "nivelEducativo": None,
    "actividadDineroUltimoMes": None,
    "ingresoAdicional": None,
}
# Respuesta múltiple: pregunta -> condición. ("M", previa, código) = la previa es
# múltiple y tiene que incluir ese código.
MULTIPLES = {
    "motivosCalle": None,
    "conQuienesVive": None,
    "queActividad": ("actividadDineroUltimoMes", "si"),
    "tipoIngresoAdicional": ("ingresoAdicional", "si"),
    "programaSocialCual": ("M", "tipoIngresoAdicional", "programaSocial"),
    "programaSocialHijosCual": ("M", "tipoIngresoAdicional", "programaSocialHijos"),
}
ASENTAMIENTO = {
    "asentamientoMuebles": "muebles",
    "asentamientoMascotas": "mascotas",
    "asentamientoConstruccionPrecaria": "construccionPrecaria",
    "asentamientoMaterialTrabajo": "materialTrabajo",
    "asentamientoConsumoProblematico": "consumoProblematico",
    "asentamientoSaludMental": "saludMental",
}
# Pregunta -> catálogo del instrumento, para las etiquetas de opciones nuevas o
# retiradas que la pantalla no tenga escritas.
CATALOGO_DE = {
    "identidadGenero": "identidadGenero",
    "tieneDocumento": "siNoNsnc",
    "documentoTipo": "tipoDocumento",
    "motivoNoTieneDocumento": "motivoNoTieneDni",
    "tieneDiscapacidad": "siNoNsnc",
    "certificadoDiscapacidad": "siNoNsnc",
    "motivoNoTieneCertificado": "motivoNoTieneCertificado",
    "tieneHijos": "siNo",
    "desdeCuandoCalle": "desdeCuandoCalle",
    "primeraVezCalle": "primeraVezCalle",
    "dondeDuermeEstaNoche": "dondeDuermeNoche",
    "asisteComedor": "asisteComedor",
    "dondeViviaAntes": "lugarProviene",
    "nivelEducativo": "nivelEducativo",
    "actividadDineroUltimoMes": "siNoNsnc",
    "ingresoAdicional": "ingresoAdicional",
    "motivosCalle": "motivosVivirCalle",
    "conQuienesVive": "conQuienesVive",
    "queActividad": "actividadEconomica",
    "tipoIngresoAdicional": "tipoIngreso",
    "programaSocialCual": "programaSocialPropio",
    "programaSocialHijosCual": "programaSocialHijos",
    "noEntrevista": "realizaEntrevista",
}
# Rango válido para ubicar un municipio en el mapa (Argentina continental e islas)
LAT_ARGENTINA = (-56, -21)
LON_ARGENTINA = (-74, -53)


def _codigo(valor):
    """Respuesta única como código; vacía o ausente = ``sinDato``."""
    if valor is None or valor in ("", []):
        return "sinDato"
    if isinstance(valor, bool):
        return "si" if valor else "no"
    return str(valor)


def _lista(valor):
    if not valor:
        return []
    if isinstance(valor, str):
        return [valor]
    return [str(v) for v in valor]


def _dia(fecha_inicio, creado):
    """Día del caso en hora de Argentina (SISOC guarda en UTC).

    Una encuesta no puede ser posterior a su carga: si la fecha cae después del
    día en que se cargó (año mal tipeado, reloj del celular), cuenta el día de
    carga. Si no, una sola fecha lejana estira el eje del avance por siglos.
    """
    dia_carga = timezone.localtime(creado).date() if creado else None
    if not fecha_inicio:
        return dia_carga
    dia = timezone.localtime(fecha_inicio).date()
    if dia_carga and dia > dia_carga:
        return dia_carga
    return dia


def _fila_vacia(clave):
    provincia, municipio, fase, dia = clave
    return {
        "p": provincia,
        "m": municipio,
        "f": fase,
        "dia": dia,
        "obs": 0,
        "ent": 0,
        "fr": {franja: {sexo: 0 for sexo in SEXOS} for franja in FRANJAS},
        "entFr": Counter(),
        "noent": Counter(),
        "cat": defaultdict(Counter),
        "multi": defaultdict(Counter),
        "base": Counter(),
        "grupos": 0,
        "solas": 0,
        "gruposEP": 0,
        "asent": dict.fromkeys(ASENTAMIENTO.values(), 0),
        "hijos": {"total": 0, "conviven": 0},
    }


def _sumar_respuestas(fila, respuestas):
    """Suma las respuestas de una persona entrevistada a su fila."""
    valores = {}
    for pregunta, condicion in SIMPLES.items():
        if condicion and valores.get(condicion[0]) != condicion[1]:
            continue
        valores[pregunta] = _codigo(respuestas.get(pregunta))
        fila["cat"][pregunta][valores[pregunta]] += 1
        fila["base"][pregunta] += 1
    multiples = {}
    for pregunta, condicion in MULTIPLES.items():
        if condicion and condicion[0] == "M":
            if condicion[2] not in multiples.get(condicion[1], []):
                continue
        elif condicion and valores.get(condicion[0]) != condicion[1]:
            continue
        opciones = _lista(respuestas.get(pregunta))
        multiples[pregunta] = opciones
        fila["base"][pregunta] += 1
        for opcion in opciones or ["sinDato"]:
            fila["multi"][pregunta][opcion] += 1
    if valores.get("tieneHijos") == "si":
        try:
            fila["hijos"]["total"] += int(respuestas.get("cantidadHijos") or 0)
            conviven = int(respuestas.get("cantidadHijosConviven") or 0)
        except (TypeError, ValueError):
            conviven = 0
        fila["hijos"]["conviven"] += int(conviven > 0)


def _sumar_cabecera(fila, caso, casos_del_grupo):
    observadas = int(caso["personas_observadas"] or 0)
    fila["obs"] += observadas
    fila["grupos"] += 1
    fila["solas"] += int(observadas == 1)
    fila["noent"]["sinCaso"] += max(0, observadas - casos_del_grupo)
    respuestas = caso["respuestas"] or {}
    for celda, cantidad in (respuestas.get("grupoObservado") or {}).items():
        franja, _, sexo = str(celda).partition("_")
        if franja in FRANJAS and sexo in SEXOS:
            fila["fr"][franja][sexo] += int(cantidad or 0)
    if fila["f"] == Relevamiento.Fase.ESPACIO_PUBLICO:
        fila["gruposEP"] += 1
        for clave, nombre in ASENTAMIENTO.items():
            fila["asent"][nombre] += int(respuestas.get(clave) == "si")


def _sumar_caso(fila, caso):
    realiza = caso["realiza_entrevista"] or ""
    if realiza == "si":
        fila["ent"] += 1
        franja = (caso["persona_entrevistada"] or "").split("_")[0]
        fila["entFr"][franja if franja in FRANJAS_ENTREVISTA else "sinDato"] += 1
        _sumar_respuestas(fila, caso["respuestas"] or {})
    elif realiza == "":
        fila["noent"]["menorEdad"] += 1
    else:
        fila["noent"][realiza] += 1


def _forma_comun(filas):
    """Todas las filas con las mismas claves (en 0 donde no hay): la pantalla suma
    filas sin tener que adivinar qué opciones existen."""
    claves_cat = {p: set() for p in SIMPLES}
    claves_multi = {p: set() for p in MULTIPLES}
    claves_noent = {"sinCaso", "menorEdad"}
    for fila in filas:
        for pregunta in SIMPLES:
            claves_cat[pregunta] |= set(fila["cat"][pregunta])
        for pregunta in MULTIPLES:
            claves_multi[pregunta] |= set(fila["multi"][pregunta])
        claves_noent |= set(fila["noent"])
    salida = []
    for fila in filas:
        salida.append(
            {
                **{k: fila[k] for k in ("p", "m", "f", "dia", "obs", "ent", "fr")},
                "entFr": {
                    f: fila["entFr"].get(f, 0) for f in (*FRANJAS_ENTREVISTA, "sinDato")
                },
                "noent": {c: fila["noent"].get(c, 0) for c in sorted(claves_noent)},
                "cat": {
                    p: {c: fila["cat"][p].get(c, 0) for c in sorted(claves_cat[p])}
                    for p in SIMPLES
                },
                "multi": {
                    p: {c: fila["multi"][p].get(c, 0) for c in sorted(claves_multi[p])}
                    for p in MULTIPLES
                },
                "base": {p: fila["base"].get(p, 0) for p in (*SIMPLES, *MULTIPLES)},
                **{
                    k: fila[k]
                    for k in ("grupos", "solas", "gruposEP", "asent", "hijos")
                },
            }
        )
    return salida, claves_cat, claves_multi, claves_noent


def _etiquetas(claves_cat, claves_multi, claves_noent):
    """Etiquetas del catálogo para los códigos que aparecen."""
    catalogos = get_catalogos()
    etiquetas = {}
    for pregunta, catalogo in CATALOGO_DE.items():
        definicion = catalogos.get(catalogo) or {}
        opciones = (
            definicion.get("opciones", []) if isinstance(definicion, dict) else []
        )
        por_codigo = {
            o.get("codigo"): o.get("etiqueta") for o in opciones if isinstance(o, dict)
        }
        if pregunta == "noEntrevista":
            usados = claves_noent
        else:
            usados = claves_cat.get(pregunta) or claves_multi.get(pregunta) or set()
        etiquetas[pregunta] = {
            c: por_codigo[c] for c in sorted(usados) if c in por_codigo
        }
    return etiquetas


def _leer(provincia_ids):
    """Operativos y casos del alcance (los borrados los excluyen los managers)."""
    relevamientos = Relevamiento.objects.all()
    casos = Encuesta.objects.filter(relevamiento__deleted_at__isnull=True)
    if provincia_ids is not None:
        relevamientos = relevamientos.filter(provincia_id__in=list(provincia_ids))
        casos = casos.filter(relevamiento__provincia_id__in=list(provincia_ids))
    relevamientos = list(
        relevamientos.order_by().values(
            "id",
            "provincia__nombre",
            "municipio__nombre",
            "fase",
            "estado",
            "fecha_inicio",
            "fecha_fin",
        )
    )
    casos = list(
        casos.order_by().values(
            "relevamiento_id",
            "grupo_id",
            "es_cabecera_grupo",
            "personas_observadas",
            "realiza_entrevista",
            "persona_entrevistada",
            "lat",
            "lon",
            "fecha_inicio",
            "created_at",
            "respuestas",
        )
    )
    return relevamientos, casos


def _en_argentina(lat, lon):
    return (
        lat is not None
        and lon is not None
        and LAT_ARGENTINA[0] <= lat <= LAT_ARGENTINA[1]
        and LON_ARGENTINA[0] <= lon <= LON_ARGENTINA[1]
    )


def _agregar_casos(relevamientos, casos):
    """Filas por provincia × municipio × lugar × día y GPS por municipio."""
    por_id = {r["id"]: r for r in relevamientos}
    dia_del_grupo = {}
    for caso in casos:
        if caso["es_cabecera_grupo"]:
            dia_del_grupo[(caso["relevamiento_id"], caso["grupo_id"])] = _dia(
                caso["fecha_inicio"], caso["created_at"]
            )
    casos_por_grupo = Counter((c["relevamiento_id"], c["grupo_id"]) for c in casos)

    filas, gps = {}, defaultdict(list)
    for caso in casos:
        relevamiento = por_id.get(caso["relevamiento_id"])
        if relevamiento is None:
            continue
        grupo = (caso["relevamiento_id"], caso["grupo_id"])
        dia = dia_del_grupo.get(grupo) or _dia(caso["fecha_inicio"], caso["created_at"])
        municipio = relevamiento["municipio__nombre"] or SIN_MUNICIPIO
        clave = (
            relevamiento["provincia__nombre"],
            municipio,
            relevamiento["fase"],
            dia.isoformat() if dia else "",
        )
        fila = filas.setdefault(clave, _fila_vacia(clave))
        if _en_argentina(caso["lat"], caso["lon"]):
            gps[(relevamiento["provincia__nombre"], municipio)].append(
                (caso["lat"], caso["lon"])
            )
        if caso["es_cabecera_grupo"]:
            _sumar_cabecera(fila, caso, casos_por_grupo[grupo])
        _sumar_caso(fila, caso)
    return [filas[k] for k in sorted(filas)], gps


def _operativos(relevamientos):
    return [
        {
            "p": r["provincia__nombre"],
            "m": r["municipio__nombre"] or SIN_MUNICIPIO,
            "f": r["fase"],
            "estado": r["estado"],
            "desde": r["fecha_inicio"].isoformat(),
            "hasta": r["fecha_fin"].isoformat(),
        }
        for r in sorted(
            relevamientos,
            key=lambda r: (
                r["provincia__nombre"],
                r["municipio__nombre"] or "",
                r["fecha_inicio"],
            ),
        )
    ]


def _coords(gps):
    """Ubicación de cada municipio: promedio de los GPS de sus casos, redondeado a
    dos decimales (~1 km): ubica el municipio, no a una persona."""
    return {
        f"{p}|{m}": [
            round(sum(a for a, _ in puntos) / len(puntos), 2),
            round(sum(b for _, b in puntos) / len(puntos), 2),
        ]
        for (p, m), puntos in gps.items()
    }


def construir_tablero(provincia_ids=None):
    """Datos del tablero para un alcance.

    ``provincia_ids``: ``None`` = todo el país; lista = solo esas provincias
    (vacía = nada). El alcance se aplica acá, en la consulta: el navegador nunca
    recibe datos de otras provincias.
    """
    relevamientos, casos = _leer(provincia_ids)
    filas, gps = _agregar_casos(relevamientos, casos)
    salida, claves_cat, claves_multi, claves_noent = _forma_comun(filas)
    operativos = _operativos(relevamientos)
    fechas = [f["dia"] for f in salida if f["dia"]]
    fechas += [o["desde"] for o in operativos] + [o["hasta"] for o in operativos]
    return {
        "generado": timezone.localtime().strftime("%Y-%m-%d %H:%M"),
        "dias": [min(fechas), max(fechas)] if fechas else [],
        "filas": salida,
        "operativos": operativos,
        "coords": _coords(gps),
        "etiquetas": _etiquetas(claves_cat, claves_multi, claves_noent),
    }
