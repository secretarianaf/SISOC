import csv
import io
import os
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional, Tuple

# pylint: disable=too-many-locals,too-many-branches,too-many-arguments

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from openpyxl import load_workbook

from comedores.models import (
    DURACION_CONVENIO_CHOICES,
    DURACION_CONVENIO_DEFAULT,
    Comedor,
    EstadoActividad,
    EstadoDetalle,
    EstadoHistorial,
    EstadoProceso,
)
from comedores.services.estado_manager import registrar_cambio_estado
from expedientespagos.models import ExpedientePago
from importarexpediente.models import (
    ArchivosImportados,
    BloqueoImportacion,
    CambioEstadoImportacion,
    ErroresImportacion,
    ExitoImportacion,
    PeriodoPago,
    RegistroImportado,
    TIPO_LOTE_PRINCIPAL,
)
from importarexpediente.periodos import (
    filtro_periodos_anteriores,
    motivo_rechazo_lote,
    periodo_ids_desde,
    periodo_tiene_carga,
    periodos_previos_con_carga,
    presencia_por_periodo,
)

# Formatos de fecha aceptados
DATE_FORMATS = ["%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"]
ALIMENTAR_COMUNIDAD_PROGRAMA_ID = 2
DURACIONES_CONVENIO = tuple(valor for valor, _etiqueta in DURACION_CONVENIO_CHOICES)
# Los ultimos 3 meses de cada convenio quedan "En plazo de renovacion".
MESES_PLAZO_RENOVACION = 3
ACTIVO = "Activo"
INACTIVO = "Inactivo"
EN_EJECUCION = "En ejecuci\u00f3n"
EN_PROCESO_RENOVACION = "En proceso - Renovaci\u00f3n"
BAJA = "Baja"
EN_PLAZO_RENOVACION = "En plazo de renovaci\u00f3n"
NO_RENOVACION_COMEDOR = "No renovaci\u00f3n (Comedor)"

# Mapeo de cabeceras posibles -> campo de modelo
HEADER_MAP = {
    # Expedientes
    "expediente de pago": "expediente_pago",
    # El modelo usa 'expediente_convenio' en lugar de 'resolucion_pago'
    "expediente del convenio": "expediente_convenio",
    # Comedor identificacion: SIEMPRE por ID del CSV/XLSX
    "anexo": "anexo",
    "id": "comedor_id",
    # Fechas
    "fecha de pago al banco": "fecha_pago_al_banco",
    "fecha de acreditacion": "fecha_acreditacion",
    "fecha de acreditaci\u00f3n": "fecha_acreditacion",
    # Organizacion creadora (variantes con y sin acento)
    "organizaci\u00f3n": "organizacion_creacion",
    "organizacion": "organizacion_creacion",
    # Total
    "total prestaciones": "total_prestaciones",
    "gastos accesorios 6%": "gastos_accesorios",
    "total": "total",
    # Mes y anio
    "mes de pago": "mes_pago",
    "mes de convenio": "mes_convenio",
    "duraci\u00f3n convenio": "duracion_convenio",
    "duracion convenio": "duracion_convenio",
    "duraci\u00f3n del convenio": "duracion_convenio",
    "duracion del convenio": "duracion_convenio",
    "a\u00f1o": "ano",
    "a\u00f1o de pago": "ano",
    # Prestaciones mensuales
    "prestaciones mensuales desayuno": "prestaciones_mensuales_desayuno",
    "prestaciones mensuales almuerzo": "prestaciones_mensuales_almuerzo",
    "prestaciones mensuales merienda": "prestaciones_mensuales_merienda",
    "prestaciones mensuales cena": "prestaciones_mensuales_cena",
    # Montos mensuales (singular)
    "monto mensual desayuno": "monto_mensual_desayuno",
    "monto mensual almuerzo": "monto_mensual_almuerzo",
    "monto mensual merienda": "monto_mensual_merienda",
    "monto mensual cena": "monto_mensual_cena",
    # Montos mensuales (plural variantes del CSV)
    "monto mensuales desayuno": "monto_mensual_desayuno",
    "monto mensuales almuerzo": "monto_mensual_almuerzo",
    "monto mensuales merienda": "monto_mensual_merienda",
    "monto mensuales cena": "monto_mensual_cena",
}

# Etiquetas amigables para usuarios no tecnicos
FIELD_LABELS = {
    "expediente_pago": "Expediente de pago",
    "expediente_convenio": "Expediente del convenio",
    "anexo": "Comedor (anexo)",
    "organizacion_creacion": "Organizaci\u00f3n",
    "total_prestaciones": "Total Prestaciones",
    "gastos_accesorios": "Gastos Accesorios 6%",
    "total": "Total",
    "mes_pago": "Mes de pago",
    "mes_convenio": "Mes de convenio",
    "duracion_convenio": "Duraci\u00f3n convenio",
    "ano": "A\u00f1o",
    "comedor_id": "ID",
    "fecha_pago_al_banco": "Fecha de pago al banco",
    "fecha_acreditacion": "Fecha de acreditaci\u00f3n",
    "prestaciones_mensuales_desayuno": "Prestaciones mensuales desayuno",
    "prestaciones_mensuales_almuerzo": "Prestaciones mensuales almuerzo",
    "prestaciones_mensuales_merienda": "Prestaciones mensuales merienda",
    "prestaciones_mensuales_cena": "Prestaciones mensuales cena",
    "monto_mensual_desayuno": "Monto mensual desayuno",
    "monto_mensual_almuerzo": "Monto mensual almuerzo",
    "monto_mensual_merienda": "Monto mensual merienda",
    "monto_mensual_cena": "Monto mensual cena",
}


@dataclass
class ParsedImportFile:
    headers: List[str]
    mapped_headers: List[Optional[str]]
    rows: List[Tuple[int, List]]
    detected_delimiter: Optional[str]
    file_format: str


class EmptyImportFileError(ValueError):
    pass


class HeaderlessImportFileError(ValueError):
    pass


@dataclass
class AcreditacionImportResult:
    filas_procesadas: int
    comedores_actualizados: int
    expedientes_actualizados: int


def _cell_text(value):
    if value is None:
        return ""
    return str(value).strip()


def normalize_header(value):
    return _cell_text(value).replace('"', "").replace("'", "").lower()


def _file_extension(filename):
    return os.path.splitext(filename or "")[1].lower()


def _read_csv(data, delimiter):
    try:
        decoded = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = data.decode("latin-1")

    first_line = decoded.splitlines()[0] if decoded else ""
    detected_delimiter = ";" if ";" in first_line else ","
    reader = csv.reader(io.StringIO(decoded), delimiter=detected_delimiter or delimiter)
    return reader, detected_delimiter


def _read_xlsx(data):
    workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    worksheet = workbook.active
    return worksheet.iter_rows(values_only=True)


def parse_import_file(  # pylint: disable=too-many-locals
    data, filename, delimiter=",", has_header=True
):
    extension = _file_extension(filename)
    file_format = "xlsx" if extension == ".xlsx" else "csv"

    if file_format == "xlsx":
        raw_rows = _read_xlsx(data)
        detected_delimiter = None
    else:
        raw_rows, detected_delimiter = _read_csv(data, delimiter)

    try:
        first_row = next(raw_rows)
    except StopIteration as exc:
        raise EmptyImportFileError("El archivo est\u00e1 vac\u00edo.") from exc

    if not has_header:
        raise HeaderlessImportFileError(
            "Archivo sin cabecera no soportado por defecto."
        )

    headers = [normalize_header(cell) for cell in first_row]
    mapped_headers = [HEADER_MAP.get(header) for header in headers]
    expected_cols = len(headers)
    rows = []
    for row_number, row in enumerate(raw_rows, start=2):
        values = list(row)
        if file_format == "xlsx" and not any(_cell_text(value) for value in values):
            continue
        if len(values) < expected_cols:
            values += [""] * (expected_cols - len(values))
        elif len(values) > expected_cols:
            values = values[:expected_cols]
        rows.append((row_number, values))

    return ParsedImportFile(
        headers=headers,
        mapped_headers=mapped_headers,
        rows=rows,
        detected_delimiter=detected_delimiter,
        file_format=file_format,
    )


def parse_date(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    s = str(value).strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date()
        except Exception:
            continue
    try:
        return datetime.fromisoformat(s).date()
    except Exception:
        return None


def parse_decimal(value):
    if value is None or value == "":
        return None
    if isinstance(value, Decimal):
        return value
    if isinstance(value, (int, float)):
        return Decimal(str(value))

    s = str(value).replace("$", "").replace(" ", "").replace("\u00a0", "").strip()
    if "." in s and "," in s:
        if s.rfind(".") > s.rfind(","):
            s = s.replace(",", "")
        else:
            s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(".", "").replace(",", ".")
    elif "." in s:
        integer_part, decimal_part = s.rsplit(".", 1)
        if decimal_part.isdigit() and len(decimal_part) in (1, 2):
            s = integer_part.replace(".", "") + "." + decimal_part
        else:
            s = s.replace(".", "")
    try:
        return Decimal(s)
    except Exception:
        return None


def parse_int(value):
    if value is None or value == "":
        return None
    s = str(value).replace(".", "").replace(",", "").replace(" ", "")
    s = s.strip()
    if not s:
        return None
    try:
        return int(s)
    except Exception:
        return None


def _column_warning(label, warning):
    return f'Error en validaci\u00f3n columna "{label}": ' f'Advertencia "{warning}"'


def _field_warning(field, warning):
    return _column_warning(FIELD_LABELS.get(field, field), warning)


def _required_column_indexes(parsed_file, required_fields):
    indexes = {}
    for index, field in enumerate(parsed_file.mapped_headers):
        if field in required_fields and field not in indexes:
            indexes[field] = index

    missing = [
        FIELD_LABELS.get(field, field)
        for field in required_fields
        if field not in indexes
    ]
    if missing:
        raise ValidationError(
            "El archivo debe incluir las columnas: " + ", ".join(missing)
        )
    return indexes


def _parse_acreditacion_updates(parsed_file):
    indexes = _required_column_indexes(
        parsed_file,
        ("comedor_id", "fecha_acreditacion"),
    )
    updates_by_comedor = {}
    errors = []

    for row_number, row in parsed_file.rows:
        raw_id = row[indexes["comedor_id"]]
        raw_fecha = row[indexes["fecha_acreditacion"]]
        id_text = _cell_text(raw_id)
        fecha_text = _cell_text(raw_fecha)

        if not id_text and not fecha_text:
            continue

        comedor_id = parse_int(raw_id)
        if comedor_id is None:
            errors.append(f"Fila {row_number}: ID debe ser num\u00e9rico.")
            continue

        fecha_acreditacion = parse_date(raw_fecha)
        if not fecha_text or fecha_acreditacion is None:
            errors.append(
                f"Fila {row_number}: Fecha de acreditaci\u00f3n debe tener formato DD/MM/AAAA."
            )
            continue

        previous_date = updates_by_comedor.get(comedor_id)
        if previous_date and previous_date != fecha_acreditacion:
            errors.append(
                f"Fila {row_number}: ID {comedor_id} aparece repetido con fechas distintas."
            )
            continue

        updates_by_comedor[comedor_id] = fecha_acreditacion

    if errors:
        raise ValidationError(errors)
    if not updates_by_comedor:
        raise ValidationError(
            "No se encontraron fechas de acreditaci\u00f3n para procesar."
        )
    if len(set(updates_by_comedor.values())) != 1:
        raise ValidationError(
            "El archivo debe informar una \u00fanica fecha de acreditaci\u00f3n "
            "para el lote."
        )
    return updates_by_comedor


def actualizar_fechas_acreditacion_por_lote(
    batch,
    data,
    filename,
    delimiter=",",
):
    if not getattr(batch, "importacion_completada", False):
        raise ValidationError("Primero se debe completar la importaci\u00f3n del lote.")

    parsed_file = parse_import_file(
        data,
        filename,
        delimiter,
        has_header=True,
    )
    updates_by_comedor = _parse_acreditacion_updates(parsed_file)

    expediente_rows = list(
        ExpedientePago.objects.filter(
            registros_importados__exito_importacion__archivo_importado=batch,
        ).values_list("id", "comedor_id")
    )
    expediente_ids_by_comedor = {}
    for expediente_id, comedor_id in expediente_rows:
        expediente_ids_by_comedor.setdefault(comedor_id, set()).add(expediente_id)

    matched_comedor_ids = set(expediente_ids_by_comedor)
    missing_ids = sorted(set(updates_by_comedor) - matched_comedor_ids)
    if missing_ids:
        missing = ", ".join(str(comedor_id) for comedor_id in missing_ids)
        raise ValidationError(
            "Los siguientes ID no corresponden a expedientes importados en este lote: "
            + missing
        )

    fecha_acreditacion = next(iter(set(updates_by_comedor.values())))
    expediente_ids_a_actualizar = {
        expediente_id
        for comedor_id in updates_by_comedor
        for expediente_id in expediente_ids_by_comedor[comedor_id]
    }
    with transaction.atomic():
        expedientes_actualizados = (
            ExpedientePago.objects.select_for_update()
            .filter(id__in=expediente_ids_a_actualizar)
            .update(fecha_acreditacion=fecha_acreditacion)
        )

    return AcreditacionImportResult(
        filas_procesadas=len(updates_by_comedor),
        comedores_actualizados=len(updates_by_comedor),
        expedientes_actualizados=expedientes_actualizados,
    )


def expediente_pago_from_row(parsed_file, row):  # pylint: disable=too-many-branches
    kwargs = {}
    specific_errors = []
    for col_idx, cell in enumerate(row):
        field = parsed_file.mapped_headers[col_idx]
        if not field:
            continue
        val = _cell_text(cell)
        if field in ("total", "total_prestaciones", "gastos_accesorios"):
            parsed = parse_decimal(cell)
            if val and parsed is None:
                specific_errors.append(
                    _field_warning(field, "El campo debe ser num\u00e9rico")
                )
            kwargs[field] = parsed
        elif field.startswith("monto_mensual_"):
            parsed = parse_decimal(cell)
            if val and parsed is None:
                specific_errors.append(
                    _field_warning(field, "El campo debe ser num\u00e9rico")
                )
            kwargs[field] = parsed
        elif field in ("fecha_pago_al_banco", "fecha_acreditacion"):
            kwargs[field] = parse_date(val)
        elif field == "comedor_id":
            parsed_id = parse_int(val)
            if val and parsed_id is None:
                specific_errors.append(
                    _column_warning("ID", "El campo debe ser num\u00e9rico")
                )
            kwargs["comedor_id"] = parsed_id
        elif field.startswith("prestaciones_mensuales_"):
            parsed_int = parse_int(val)
            if val and parsed_int is None:
                specific_errors.append(
                    _field_warning(field, "El campo debe ser num\u00e9rico")
                )
            kwargs[field] = parsed_int
        elif field == "mes_convenio":
            # Se valida al final, contra la duracion de la misma fila.
            kwargs[field] = parse_int(val)
        elif field == "duracion_convenio":
            parsed_int = parse_int(val)
            if parsed_int not in DURACIONES_CONVENIO:
                specific_errors.append(_field_warning(field, "Debe ser 6 o 12"))
            kwargs[field] = parsed_int
        elif field == "ano":
            val_digits = val.replace(" ", "")
            if val and not val_digits.isdigit():
                specific_errors.append(
                    _field_warning(field, "El campo debe ser num\u00e9rico")
                )
            kwargs[field] = val or None
        else:
            kwargs[field] = val or None
    if "mes_convenio" in kwargs:
        error_mes = _error_mes_convenio(
            kwargs["mes_convenio"], kwargs.get("duracion_convenio")
        )
        if error_mes:
            specific_errors.append(_field_warning("mes_convenio", error_mes))
    return kwargs, specific_errors


def _error_mes_convenio(mes_convenio, duracion_convenio):
    """El mes debe ir de 1 a la duracion de la fila (6 si la fila no la informa)."""
    if duracion_convenio not in DURACIONES_CONVENIO:
        duracion_convenio = (
            max(DURACIONES_CONVENIO)
            if duracion_convenio is not None
            else DURACION_CONVENIO_DEFAULT
        )
    if mes_convenio is None or not 1 <= mes_convenio <= duracion_convenio:
        return f"Debe ser un número entre 1 y {duracion_convenio}"
    return None


def validar_columnas_convenio(parsed_file):
    """Un archivo con "Mes de convenio" debe traer tambien "Duracion convenio"."""
    columnas = set(parsed_file.mapped_headers)
    if "mes_convenio" in columnas and "duracion_convenio" not in columnas:
        raise ValidationError(
            'El archivo debe incluir la columna "Duración convenio" '
            '(6 o 12) junto con "Mes de convenio".'
        )


def extract_numero_expediente_pago(parsed_file, row):
    for col_idx, field in enumerate(parsed_file.mapped_headers):
        if field == "expediente_pago":
            value = _cell_text(row[col_idx])
            if value:
                return value
    return None


def extract_periodo_pago(parsed_file, row):
    mes_pago = None
    ano_pago = None
    for col_idx, field in enumerate(parsed_file.mapped_headers):
        value = _cell_text(row[col_idx])
        if not value:
            continue
        if field == "mes_pago" and mes_pago is None:
            mes_pago = value
        elif field == "ano" and ano_pago is None:
            ano_pago = value
    return mes_pago, ano_pago


def ensure_import_required_defaults(kwargs):
    for field in (
        "prestaciones_mensuales_desayuno",
        "prestaciones_mensuales_almuerzo",
        "prestaciones_mensuales_merienda",
        "prestaciones_mensuales_cena",
    ):
        kwargs.setdefault(field, 0)
    for field in (
        "monto_mensual_desayuno",
        "monto_mensual_almuerzo",
        "monto_mensual_merienda",
        "monto_mensual_cena",
    ):
        kwargs.setdefault(field, Decimal("0"))


def _estado_catalogo():
    activo = EstadoActividad.objects.get(estado=ACTIVO)
    inactivo = EstadoActividad.objects.get(estado=INACTIVO)
    en_ejecucion = EstadoProceso.objects.get(
        estado=EN_EJECUCION,
        estado_actividad=activo,
    )
    en_proceso_renovacion = EstadoProceso.objects.get(
        estado=EN_PROCESO_RENOVACION,
        estado_actividad=activo,
    )
    baja = EstadoProceso.objects.get(estado=BAJA, estado_actividad=inactivo)
    en_plazo_renovacion = EstadoDetalle.objects.get(
        estado=EN_PLAZO_RENOVACION,
        estado_proceso=en_ejecucion,
    )
    no_renovacion_comedor = EstadoDetalle.objects.get(
        estado=NO_RENOVACION_COMEDOR,
        estado_proceso=baja,
    )
    return {
        "activo": activo,
        "inactivo": inactivo,
        "en_ejecucion": en_ejecucion,
        "en_proceso_renovacion": en_proceso_renovacion,
        "baja": baja,
        "en_plazo_renovacion": en_plazo_renovacion,
        "no_renovacion_comedor": no_renovacion_comedor,
    }


def _latest_execution_state_by_comedor(comedor_ids):
    latest_by_comedor = {}
    rows = (
        EstadoHistorial.objects.filter(
            comedor_id__in=comedor_ids,
            estado_general__estado_actividad__estado=ACTIVO,
            estado_general__estado_proceso__estado=EN_EJECUCION,
        )
        .order_by("comedor_id", "-fecha_cambio", "-id")
        .values_list("comedor_id", "fecha_cambio")
    )
    for comedor_id, fecha_cambio in rows:
        latest_by_comedor.setdefault(comedor_id, fecha_cambio)
    return latest_by_comedor


def _inicio_conteo_ausencias(comedor, latest_execution_at):
    fechas = []
    if getattr(comedor, "fecha_creacion", None):
        fechas.append(comedor.fecha_creacion)
    if latest_execution_at:
        fechas.append(latest_execution_at)
    if not fechas:
        return None
    return max(fechas)


def _ausencias_consecutivas(comedor_id, previous_ids, presence):
    count = 1
    for previous_id in previous_ids:
        if comedor_id in presence.get(previous_id, set()):
            break
        count += 1
    return count


def _registrar_estado(  # pylint: disable=too-many-arguments,too-many-positional-arguments
    comedor, catalogo, actividad_key, proceso_key, detalle_key, usuario
):
    detalle = catalogo[detalle_key] if detalle_key else None
    registrar_cambio_estado(
        comedor=comedor,
        actividad=catalogo[actividad_key],
        proceso=catalogo[proceso_key],
        detalle=detalle,
        usuario=usuario,
    )


def _actualizar_mes_ejecucion(comedor, mes_ejecucion, duracion_convenio=None):
    cambios = {}
    if comedor.mes_ejecucion != mes_ejecucion:
        cambios["mes_ejecucion"] = mes_ejecucion
    if duracion_convenio and comedor.duracion_convenio != duracion_convenio:
        cambios["duracion_convenio"] = duracion_convenio
    if not cambios:
        return
    Comedor.objects.filter(pk=comedor.pk).update(**cambios)
    for campo, valor in cambios.items():
        setattr(comedor, campo, valor)


def _en_plazo_renovacion(mes_convenio, duracion_convenio):
    """Meses 4-6 de un convenio de 6 y 10-12 de uno de 12."""
    return mes_convenio > duracion_convenio - MESES_PLAZO_RENOVACION


def _cambio_estado(batch, comedor, anterior):
    """Arma el registro para deshacer el lote, o None si el comedor no cambio.

    ``anterior`` es (estado, mes de ejecucion, duracion) antes de importar.
    """
    estado_anterior_id, mes_anterior, duracion_anterior = anterior
    if (
        comedor.ultimo_estado_id == estado_anterior_id
        and comedor.mes_ejecucion == mes_anterior
        and comedor.duracion_convenio == duracion_anterior
    ):
        return None
    return CambioEstadoImportacion(
        archivo_importado=batch,
        comedor_id=comedor.pk,
        estado_anterior_id=estado_anterior_id,
        estado_nuevo_id=comedor.ultimo_estado_id,
        mes_ejecucion_anterior=mes_anterior,
        mes_ejecucion_nuevo=comedor.mes_ejecucion,
        duracion_convenio_anterior=duracion_anterior,
        duracion_convenio_nuevo=comedor.duracion_convenio,
    )


def _estado_previo(comedor):
    return (comedor.ultimo_estado_id, comedor.mes_ejecucion, comedor.duracion_convenio)


def _registrar_fecha_importacion(batch):
    batch.fecha_importacion = timezone.now()
    ArchivosImportados.objects.filter(pk=batch.pk).update(
        fecha_importacion=batch.fecha_importacion
    )


def aplicar_estados_por_lote(batch, usuario=None):
    """Actualiza los estados de los comedores y guarda como estaban para deshacerlo.

    Los comedores que figuran en el lote pasan a "En ejecución". Si el lote es
    una principal, antes se cierran los períodos anteriores que seguían
    abiertos y se evalúan sus ausencias. Un complementario nunca genera
    ausencias.
    """
    tocados = {}
    updated_count = _aplicar_estados_por_lote(batch, usuario, tocados)
    CambioEstadoImportacion.objects.bulk_create(
        [
            cambio
            for cambio in (
                _cambio_estado(batch, comedor, anterior)
                for comedor, anterior in tocados.values()
            )
            if cambio is not None
        ]
    )
    _registrar_fecha_importacion(batch)
    return updated_count


def _tocar(tocados, comedor):
    """Registra el comedor a actualizar, conservando el estado previo al lote."""
    previo = tocados.get(comedor.pk)
    tocados[comedor.pk] = (
        comedor,
        previo[1] if previo else _estado_previo(comedor),
    )


def _presentes_en_lote(batch):
    registros = (
        RegistroImportado.objects.filter(
            exito_importacion__archivo_importado=batch,
            expediente_pago__mes_convenio__isnull=False,
            expediente_pago__comedor__programa_id=ALIMENTAR_COMUNIDAD_PROGRAMA_ID,
        )
        .select_related("expediente_pago")
        .order_by("id")
    )
    presentes = {}
    for registro in registros:
        expediente = registro.expediente_pago
        presentes.setdefault(
            expediente.comedor_id,
            (expediente.mes_convenio, expediente.duracion_convenio),
        )
    return presentes


def _aplicar_estados_por_lote(batch, usuario, tocados):
    presentes = _presentes_en_lote(batch)
    catalogo = {}

    def obtener_catalogo():
        # Solo se consulta si hay comedores a actualizar.
        if not catalogo:
            catalogo.update(_estado_catalogo())
        return catalogo

    if batch.tipo_lote == TIPO_LOTE_PRINCIPAL and batch.periodo_id is not None:
        _cerrar_periodos_anteriores(
            batch, usuario, obtener_catalogo, set(presentes), tocados
        )
    if presentes:
        _aplicar_presentes(presentes, usuario, obtener_catalogo(), tocados)
    return len(tocados)


def _aplicar_presentes(presentes, usuario, catalogo, tocados):
    comedores = Comedor.objects.filter(id__in=presentes).select_related(
        "ultimo_estado__estado_general__estado_actividad"
    )
    for comedor in comedores:
        _tocar(tocados, comedor)
        mes_convenio, duracion_convenio = presentes[comedor.id]
        detalle = (
            "en_plazo_renovacion"
            if _en_plazo_renovacion(mes_convenio, duracion_convenio)
            else None
        )
        _registrar_estado(comedor, catalogo, "activo", "en_ejecucion", detalle, usuario)
        _actualizar_mes_ejecucion(comedor, mes_convenio, duracion_convenio)


def _cerrar_periodos_anteriores(batch, usuario, obtener_catalogo, presentes, tocados):
    """Cierra los períodos anteriores al del lote y evalúa sus ausencias.

    Los comedores que figuran en el lote no se evalúan: igual quedan "En
    ejecución" al aplicar el lote.
    """
    periodos = (
        PeriodoPago.objects.filter(
            filtro_periodos_anteriores(batch.periodo.clave),
            cerrado_en__isnull=True,
            lotes__importacion_completada=True,
        )
        .distinct()
        .order_by("ano", "mes")
    )
    for periodo in periodos:
        if periodo_tiene_carga(periodo):
            _evaluar_ausencias(periodo, usuario, obtener_catalogo, presentes, tocados)
        periodo.cerrado_en = timezone.now()
        periodo.cerrado_por = batch
        periodo.save(update_fields=["cerrado_en", "cerrado_por"])


def _evaluar_ausencias(periodo, usuario, obtener_catalogo, presentes, tocados):
    """Ausencias de los comedores del programa que no figuran en el período."""
    en_periodo = presencia_por_periodo([periodo.pk], ALIMENTAR_COMUNIDAD_PROGRAMA_ID)[
        periodo.pk
    ]
    previous_periods = periodos_previos_con_carga(periodo)
    presence_by_period = presencia_por_periodo(
        [periodo_id for periodo_id, _fecha in previous_periods],
        ALIMENTAR_COMUNIDAD_PROGRAMA_ID,
    )
    comedores_ausentes = list(
        Comedor.objects.filter(programa_id=ALIMENTAR_COMUNIDAD_PROGRAMA_ID)
        .exclude(id__in=en_periodo | presentes)
        .select_related("ultimo_estado__estado_general__estado_actividad")
    )
    latest_execution_by_comedor = _latest_execution_state_by_comedor(
        [comedor.id for comedor in comedores_ausentes]
    )
    ultima_subida = periodo.lotes.filter(importacion_completada=True).aggregate(
        fecha=Max("fecha_subida")
    )["fecha"]
    catalogo = obtener_catalogo() if comedores_ausentes else None
    for comedor in comedores_ausentes:
        inicio_conteo = _inicio_conteo_ausencias(
            comedor,
            latest_execution_by_comedor.get(comedor.id),
        )
        if inicio_conteo and ultima_subida and ultima_subida < inicio_conteo:
            # Se dio de alta o volvió a "En ejecución" después de la carga del
            # período: ese período no cuenta como ausencia.
            continue
        _tocar(tocados, comedor)
        ultimo_estado = getattr(comedor, "ultimo_estado", None)
        actividad_actual = None
        if ultimo_estado and ultimo_estado.estado_general_id:
            actividad_actual = ultimo_estado.estado_general.estado_actividad.estado

        ausencias = _ausencias_consecutivas(
            comedor.id,
            periodo_ids_desde(previous_periods, inicio_conteo),
            presence_by_period,
        )
        if actividad_actual == INACTIVO or ausencias >= 3:
            _registrar_estado(
                comedor,
                catalogo,
                "inactivo",
                "baja",
                "no_renovacion_comedor",
                usuario,
            )
            _actualizar_mes_ejecucion(comedor, None)
        else:
            _registrar_estado(
                comedor,
                catalogo,
                "activo",
                "en_proceso_renovacion",
                None,
                usuario,
            )
            _actualizar_mes_ejecucion(comedor, -ausencias)


def ultimo_lote_deshacible():
    """Ultimo lote importado que guardo los estados previos de los comedores."""
    return (
        ArchivosImportados.objects.filter(
            importacion_completada=True,
            fecha_importacion__isnull=False,
        )
        .order_by("-fecha_importacion", "-id")
        .first()
    )


def motivo_no_deshacer_importacion(batch):
    """Explica por que no se puede deshacer la importacion del lote, o None si se puede."""
    if not batch.importacion_completada:
        return "Este lote todavía no fue importado."
    if batch.fecha_importacion is None:
        return (
            "Este lote se importó antes de que el sistema guardara cómo "
            "estaban los comedores, por eso no se puede deshacer."
        )
    if (
        batch.tipo_lote == TIPO_LOTE_PRINCIPAL
        and batch.complementarios.filter(importacion_completada=True).exists()
    ):
        return (
            "Esta principal tiene complementarios importados. Primero deshacé "
            "sus complementarios."
        )
    ultimo = ultimo_lote_deshacible()
    if ultimo is not None and ultimo.pk != batch.pk:
        return (
            "Solo se puede deshacer el último lote importado. "
            "Primero deshacé los lotes importados después de este."
        )
    if batch.tipo_lote == TIPO_LOTE_PRINCIPAL and motivo_rechazo_lote(
        batch.tipo_lote, batch.periodo, lote=batch
    ):
        return (
            "No se puede deshacer esta principal porque no se podría volver a "
            "importar con las reglas de período actuales."
        )
    return None


def bloquear_importaciones():
    """Serializa importaciones y reversiones dentro de la transaccion actual."""
    BloqueoImportacion.objects.select_for_update().get_or_create(pk=1)


def revertir_estados_por_lote(batch):
    """Devuelve los comedores al estado previo a importar el lote.

    No toca los comedores que alguien cambio despues de la importacion.
    Retorna (comedores revertidos, comedores con cambios posteriores respetados).
    """
    cambios = list(CambioEstadoImportacion.objects.filter(archivo_importado=batch))
    revertidos = 0
    respetados = 0
    historiales_a_borrar = []
    for cambio in cambios:
        filtro = {
            "pk": cambio.comedor_id,
            "ultimo_estado_id": cambio.estado_nuevo_id,
            "mes_ejecucion": cambio.mes_ejecucion_nuevo,
        }
        valores = {
            "ultimo_estado_id": cambio.estado_anterior_id,
            "mes_ejecucion": cambio.mes_ejecucion_anterior,
        }
        if cambio.duracion_convenio_nuevo is not None:
            filtro["duracion_convenio"] = cambio.duracion_convenio_nuevo
            valores["duracion_convenio"] = cambio.duracion_convenio_anterior
        actualizados = Comedor.all_objects.filter(**filtro).update(**valores)
        if not actualizados:
            respetados += 1
            continue
        if (
            cambio.estado_nuevo_id
            and cambio.estado_nuevo_id != cambio.estado_anterior_id
        ):
            historiales_a_borrar.append(cambio.estado_nuevo_id)
        revertidos += 1

    CambioEstadoImportacion.objects.filter(archivo_importado=batch).delete()
    EstadoHistorial.objects.filter(id__in=historiales_a_borrar).delete()
    return revertidos, respetados


def deshacer_importacion(batch):
    """Borra los expedientes del lote y revierte los estados de los comedores.

    El lote queda listo para volver a importarse. Debe llamarse dentro de una
    transaccion y solo si ``motivo_no_deshacer_importacion`` devuelve None.
    """
    registros_qs = RegistroImportado.objects.filter(
        exito_importacion__archivo_importado=batch
    )
    expediente_ids = list(registros_qs.values_list("expediente_pago_id", flat=True))
    registros_qs.delete()
    expedientes_eliminados, _ = ExpedientePago.all_objects.filter(
        id__in=expediente_ids
    ).hard_delete()
    revertidos, respetados = revertir_estados_por_lote(batch)
    # Los períodos que cerró esta principal vuelven a quedar abiertos: sus
    # ausencias se revirtieron junto con el resto de los estados.
    PeriodoPago.objects.filter(cerrado_por=batch).update(
        cerrado_en=None, cerrado_por=None
    )
    batch.importacion_completada = False
    batch.fecha_importacion = None
    batch.save(update_fields=["importacion_completada", "fecha_importacion"])
    return expedientes_eliminados, revertidos, respetados


def eliminar_lote(batch):
    """Borra un lote que no fue importado, con sus filas validadas y su archivo."""
    if batch.importacion_completada:
        raise ValueError("No se puede eliminar un lote importado.")
    archivo = batch.archivo
    nombre_archivo = archivo.name
    ErroresImportacion.objects.filter(archivo_importado=batch).delete()
    ExitoImportacion.objects.filter(archivo_importado=batch).delete()
    batch.delete()
    if nombre_archivo:
        storage = archivo.storage
        transaction.on_commit(lambda: storage.delete(nombre_archivo))


def friendly_error_message(exc: Exception) -> str:
    """Convierte errores tecnicos en mensajes claros para usuarios finales."""
    if isinstance(exc, ValidationError):
        if hasattr(exc, "message_dict") and exc.message_dict:
            partes = []
            for campo, mensajes in exc.message_dict.items():
                etiqueta = FIELD_LABELS.get(campo, campo)
                detalle = "; ".join(str(m) for m in mensajes)
                partes.append(f"{etiqueta}: {detalle}")
            return ". ".join(partes)
        if hasattr(exc, "messages"):
            return "; ".join(str(m) for m in exc.messages)
    return (
        "No se pudo procesar la fila. Verifica que las fechas tengan formato DD/MM/AAAA, "
        "los montos sean numericos y el comedor exista. Detalle: " + str(exc)
    )
