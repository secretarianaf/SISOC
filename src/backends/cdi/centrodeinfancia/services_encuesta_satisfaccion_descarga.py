"""Descarga de la Encuesta de satisfacción de CDI desde Reportes (sección 10).

Mismas columnas que la vista ``v_210SatisfaccionCDI_descarga`` (código y
etiqueta de cada variable, sin token, IP ni captcha), armadas en Python para
que la descarga funcione igual en cualquier base. El alcance es el de Reportes:
los perfiles nacionales ven todo el país y EGP, solo su jurisdicción.

Formatos: CSV (UTF-8 con BOM, separado por punto y coma, para abrirlo en
Excel) y XLSX (hojas de datos, Metadatos y Diccionario). El CSV sale de a
partes desde el primer segundo y cubre las 200.000 filas de la especificación.
El XLSX se arma entero antes de mandarse y el proxy del core corta a los 25 s
sin datos: se sirve hasta ``ENCUESTA_CDI_XLSX_MAX_FILAS`` (30.000, unos 15 s);
más que eso, se pide el CSV o acotar con los filtros. Cada descarga queda
registrada (RF-23).
"""

import csv
import io
from dataclasses import dataclass
from datetime import date

from django.conf import settings
from django.utils import timezone
from django.utils.text import slugify
from openpyxl import Workbook

from centrodeinfancia.access import (
    aplicar_scope_centros_cdi,
    get_provincias_completas_egp_ids,
    tiene_alcance_simepi_nacional,
)
from centrodeinfancia.encuesta_satisfaccion_schema import (
    CAMPOS_PREGUNTAS,
    PREGUNTAS,
    VERSION_INSTRUMENTO,
    Canal,
    Dispositivo,
    Escala,
    EstadoRegistro,
    Sala,
    SalaOrigen,
)
from centrodeinfancia.models import (
    DepartamentoIpi,
    EncuestaSatisfaccionDescarga,
    EncuestaSatisfaccionRespuesta,
)
from centrodeinfancia.services_reportes import centros_en_alcance
from core.models import Provincia
from core.services.csv_export import neutralize_csv_formula, prepend_utf8_bom

PREFIJO_ARCHIVO = "210SatisfaccionCDI"
HOJA_DATOS = "210SatisfaccionCDI"
FORMATOS = ("xlsx", "csv")
TAMANIO_LOTE = 2000


def xlsx_max_filas():
    return getattr(settings, "ENCUESTA_CDI_XLSX_MAX_FILAS", 30000)


_ETIQUETAS = {
    "canal": dict(Canal.choices),
    "sala": dict(Sala.choices),
    "sala_origen": dict(SalaOrigen.choices),
    "escala": dict(Escala.choices),
    "dispositivo": dict(Dispositivo.choices),
    "estado": dict(EstadoRegistro.choices),
}

# Campos que se leen de la base, en el orden en que los usa ``_fila``.
_CAMPOS_BASE = (
    "id",
    "uuid_respuesta",
    "version_instrumento",
    "fecha_carga",
    "canal_ingreso",
    "jurisdiccion",
    "departamento",
    "centro_id",
    "institucion",
    "codigo_institucion",
    "sala",
    "sala_origen",
    *CAMPOS_PREGUNTAS,
    "comentarios",
    "duracion_seg",
    "dispositivo_tipo",
    "estado_registro",
    "motivo_anulacion",
)

COLUMNAS = (
    "id_respuesta",
    "comprobante",
    "version_instrumento",
    "fecha_carga",
    "canal_ingreso",
    "canal_ingreso_etiqueta",
    "jurisdiccion",
    "departamento",
    "cdi_id",
    "institucion",
    "codigo_institucion",
    "sala",
    "sala_etiqueta",
    "sala_origen",
    "sala_origen_etiqueta",
    *(c for campo in CAMPOS_PREGUNTAS for c in (campo, f"{campo}_etiqueta")),
    "comentarios",
    "duracion_seg",
    "dispositivo",
    "estado_registro",
    "estado_registro_etiqueta",
    "motivo_anulacion",
)


def _valores(catalogo):
    return "; ".join(f"{codigo} = {etiqueta}" for codigo, etiqueta in catalogo.items())


def _valores_pregunta(admite_no_brinda):
    escala = _ETIQUETAS["escala"]
    if not admite_no_brinda:
        escala = {k: v for k, v in escala.items() if k != Escala.NO_BRINDA_ALIMENTACION}
    return _valores(escala)


DICCIONARIO = (
    ("id_respuesta", "Identificador interno de la respuesta", ""),
    ("comprobante", "Comprobante que vio la familia (8 caracteres)", ""),
    ("version_instrumento", "Versión del instrumento respondida", ""),
    ("fecha_carga", "Fecha y hora de carga (hora Argentina)", "AAAA-MM-DD hh:mm:ss"),
    ("canal_ingreso", "Canal de ingreso", _valores(_ETIQUETAS["canal"])),
    ("jurisdiccion", "Jurisdicción del CDI al momento del envío", ""),
    ("departamento", "Departamento del CDI al momento del envío", ""),
    ("cdi_id", "Identificador del CDI en SISOC", ""),
    ("institucion", "Nombre del CDI al momento del envío", ""),
    ("codigo_institucion", "Código del CDI al momento del envío", ""),
    ("sala", "Sala", _valores(_ETIQUETAS["sala"])),
    (
        "sala_origen",
        "De dónde salió la lista de salas ofrecida",
        _valores(_ETIQUETAS["sala_origen"]),
    ),
    *(
        (campo, f"{codigo}. {enunciado}", _valores_pregunta(admite))
        for codigo, campo, _, enunciado, admite in PREGUNTAS
    ),
    ("comentarios", "Comentarios (texto libre)", ""),
    ("duracion_seg", "Duración de la respuesta en segundos", ""),
    (
        "dispositivo",
        "Tipo de dispositivo",
        "; ".join(_ETIQUETAS["dispositivo"].values()),
    ),
    ("estado_registro", "Estado del registro", _valores(_ETIQUETAS["estado"])),
    ("motivo_anulacion", "Motivo de la anulación", ""),
)


# --------------------------------------------------------------- filtros


def _entero(valor):
    try:
        numero = int(valor)
    except (TypeError, ValueError):
        return None
    return numero if numero > 0 else None


def _fecha(valor):
    try:
        return date.fromisoformat(str(valor))
    except ValueError:
        return None


@dataclass
class Filtros:
    desde: date | None = None
    hasta: date | None = None
    provincia: int | None = None
    departamento: int | None = None
    centro: int | None = None
    sala: int | None = None
    canal: int | None = None

    @classmethod
    def desde_request(cls, parametros):
        filtros = cls(
            desde=_fecha(parametros.get("desde")),
            hasta=_fecha(parametros.get("hasta")),
            provincia=_entero(parametros.get("provincia")),
            departamento=_entero(parametros.get("departamento")),
            centro=_entero(parametros.get("centro")),
            sala=_entero(parametros.get("sala")),
            canal=_entero(parametros.get("canal")),
        )
        if filtros.sala not in Sala.values:
            filtros.sala = None
        if filtros.canal not in Canal.values:
            filtros.canal = None
        return filtros

    def como_dict(self):
        """Los filtros aplicados, para Metadatos y el registro de la descarga."""
        valores = {
            "desde": self.desde.isoformat() if self.desde else None,
            "hasta": self.hasta.isoformat() if self.hasta else None,
            "provincia": self.provincia,
            "departamento": self.departamento,
            "centro": self.centro,
            "sala": self.sala,
            "canal": self.canal,
        }
        return {clave: valor for clave, valor in valores.items() if valor is not None}


def respuestas(user, filtros):
    """Respuestas que el usuario puede descargar, con los filtros aplicados."""
    consulta = aplicar_scope_centros_cdi(
        EncuestaSatisfaccionRespuesta.objects.all(),
        user,
        id_lookup="centro_id",
        provincia_lookup="centro__provincia",
    )
    if filtros.desde:
        consulta = consulta.filter(fecha_carga__date__gte=filtros.desde)
    if filtros.hasta:
        consulta = consulta.filter(fecha_carga__date__lte=filtros.hasta)
    if filtros.provincia:
        consulta = consulta.filter(centro__provincia_id=filtros.provincia)
    if filtros.departamento:
        consulta = consulta.filter(centro__departamento_id=filtros.departamento)
    if filtros.centro:
        consulta = consulta.filter(centro_id=filtros.centro)
    if filtros.sala:
        consulta = consulta.filter(sala=filtros.sala)
    if filtros.canal:
        consulta = consulta.filter(canal_ingreso=filtros.canal)
    return consulta.order_by("id")


# --------------------------------------------------------------- opciones de la pantalla


def opciones_filtros(user, provincia_id=None):
    """Departamentos y CDI de la provincia elegida, siempre dentro del alcance."""
    centros = centros_en_alcance(user, provincia_id) if provincia_id else None
    return {
        "departamentos": (
            list(
                DepartamentoIpi.objects.filter(
                    pk__in=centros.order_by().values("departamento_id")
                )
                .order_by("nombre")
                .values("id", "nombre")
            )
            if centros is not None
            else []
        ),
        "centros": (
            list(centros.order_by("nombre").values("id", "nombre"))
            if centros is not None
            else []
        ),
        "salas": [{"id": int(v), "nombre": e} for v, e in Sala.choices],
        "canales": [{"id": int(v), "nombre": e} for v, e in Canal.choices],
    }


# --------------------------------------------------------------- filas


def _fila(valores):
    datos = dict(zip(_CAMPOS_BASE, valores))
    fecha = timezone.localtime(datos["fecha_carga"]).replace(tzinfo=None)
    fila = [
        datos["id"],
        datos["uuid_respuesta"].hex[:8],
        datos["version_instrumento"],
        fecha,
        datos["canal_ingreso"],
        _ETIQUETAS["canal"].get(datos["canal_ingreso"]),
        datos["jurisdiccion"],
        datos["departamento"],
        datos["centro_id"],
        datos["institucion"],
        datos["codigo_institucion"],
        datos["sala"],
        _ETIQUETAS["sala"].get(datos["sala"]),
        datos["sala_origen"],
        _ETIQUETAS["sala_origen"].get(datos["sala_origen"]),
    ]
    for campo in CAMPOS_PREGUNTAS:
        fila += [datos[campo], _ETIQUETAS["escala"].get(datos[campo])]
    fila += [
        datos["comentarios"],
        datos["duracion_seg"],
        _ETIQUETAS["dispositivo"].get(datos["dispositivo_tipo"]),
        datos["estado_registro"],
        _ETIQUETAS["estado"].get(datos["estado_registro"]),
        datos["motivo_anulacion"],
    ]
    return fila


def filas(consulta):
    """Las filas de a lotes: 200.000 respuestas no se cargan juntas en memoria.

    Los textos se neutralizan como fórmula: los comentarios los escribe
    cualquiera desde la encuesta pública y un "=..." no debe ejecutarse al
    abrir el archivo en una planilla.
    """
    for valores in consulta.values_list(*_CAMPOS_BASE).iterator(
        chunk_size=TAMANIO_LOTE
    ):
        yield [neutralize_csv_formula(valor) for valor in _fila(valores)]


# --------------------------------------------------------------- quién descarga


def alcance(user):
    if user.is_superuser or tiene_alcance_simepi_nacional(user):
        return "nacional"
    nombres = list(
        Provincia.objects.filter(pk__in=get_provincias_completas_egp_ids(user))
        .order_by("nombre")
        .values_list("nombre", flat=True)
    )
    return ", ".join(nombres) or "provincial"


def perfil(user):
    if user.is_superuser:
        return "Superusuario"
    return ", ".join(user.groups.order_by("name").values_list("name", flat=True))[:255]


def nombre_archivo(user, formato, ahora=None):
    ahora = timezone.localtime(ahora or timezone.now())
    etiqueta = slugify(alcance(user)).replace("-", "_") or "provincial"
    return f"{PREFIJO_ARCHIVO}_{etiqueta}_{ahora:%Y%m%d_%H%M}.{formato}"


def registrar_descarga(user, filtros, formato, cantidad):
    return EncuestaSatisfaccionDescarga.objects.create(
        usuario=user,
        perfil=perfil(user) or "Sin perfil",
        alcance=alcance(user)[:100],
        filtros=filtros.como_dict(),
        formato=formato,
        filas=cantidad,
        version_instrumento=VERSION_INSTRUMENTO,
    )


# --------------------------------------------------------------- archivos


class _Eco:
    """Buffer mínimo para que ``csv.writer`` devuelva cada línea."""

    def write(self, valor):
        return valor


def csv_en_partes(consulta):
    """CSV UTF-8 con BOM y punto y coma, de a una línea (sección 10)."""
    escritor = csv.writer(_Eco(), delimiter=";")

    def lineas():
        yield escritor.writerow(COLUMNAS)
        for fila in filas(consulta):
            yield escritor.writerow(
                [
                    f"{v:%Y-%m-%d %H:%M:%S}" if hasattr(v, "strftime") else v
                    for v in fila
                ]
            )

    return prepend_utf8_bom(lineas())


def xlsx(consulta, *, user, filtros, cantidad):
    """XLSX en modo de solo escritura: datos, Metadatos y Diccionario."""
    libro = Workbook(write_only=True)
    datos = libro.create_sheet(HOJA_DATOS)
    datos.append(list(COLUMNAS))
    for fila in filas(consulta):
        datos.append(fila)

    metadatos = libro.create_sheet("Metadatos")
    for clave, valor in (
        ("Fecha de descarga", f"{timezone.localtime():%Y-%m-%d %H:%M}"),
        ("Usuario", user.get_username()),
        ("Perfil", perfil(user)),
        ("Alcance", alcance(user)),
        (
            "Filtros",
            ", ".join(f"{k}: {v}" for k, v in filtros.como_dict().items())
            or "Sin filtros",
        ),
        ("Versión del instrumento", VERSION_INSTRUMENTO),
        ("Filas", cantidad),
    ):
        metadatos.append([clave, valor])

    diccionario = libro.create_sheet("Diccionario")
    diccionario.append(["Variable", "Descripción", "Valores"])
    for fila in DICCIONARIO:
        diccionario.append(list(fila))

    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()
