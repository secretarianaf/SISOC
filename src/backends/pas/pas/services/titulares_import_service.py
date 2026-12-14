import csv
import difflib
import io
import re
import unicodedata
from collections import defaultdict
from contextlib import closing, contextmanager
from datetime import date, datetime
from io import SEEK_END, BytesIO
from zipfile import ZipFile

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Max, OuterRef, Q, Subquery
from django.urls import reverse
from django.utils import timezone
from openpyxl import Workbook, load_workbook
from openpyxl.utils import get_column_letter

from core.models import Municipio, Provincia
from pas.models import (
    PasEstado,
    PasExportacionTokens,
    PasHistorialEstado,
    PasInvitacionDDJJ,
    PasAviso,
    PasPersona,
)

COLUMNAS_REQUERIDAS = {
    "apellidos": "Apellidos",
    "nombres": "Nombres",
    "dni": "DNI",
    "cuit": "CUIT",
    "provincia": "Provincia",
    "municipio": "Municipio",
}

COLUMNAS_OPCIONALES = {
    "fecha_nacimiento": "Fecha de nacimiento",
    "genero": "Género",
    "calle": "Calle",
    "altura": "Altura",
    "correo_electronico": "Email",
    "ultimo_estado_pas": "UltimoEstadoPas",
    "aviso_liquidacion": "AvisoLiquidacion",
}

ALIASES_COLUMNAS = {
    "apellido": "apellidos",
    "nombre": "nombres",
    "cuil": "cuit",
    "fecha de nacimiento": "fecha_nacimiento",
    "fecha nacimiento": "fecha_nacimiento",
    "email": "correo_electronico",
    "correo electronico": "correo_electronico",
    "ciudadano_genero": "genero",
    "ciudadano_genero_cod": "genero",
    "ultimoestadopas": "ultimo_estado_pas",
    "ultimo estado pas": "ultimo_estado_pas",
    "avisoliquidacion": "aviso_liquidacion",
    "aviso liquidacion": "aviso_liquidacion",
}


# El padrón contempla lotes de 250.000 titulares más el encabezado.
MAX_FILAS_XLSX = 250_001
MAX_COLUMNAS_XLSX = 64
# Los límites de archivo siguen el orden de magnitud usado por Inspecciones.
MAX_BYTES_XLSX = 25 * 1024 * 1024
MAX_BYTES_XLSX_DESCOMPRIMIDO = 300 * 1024 * 1024
MAX_CARACTERES_XLSX = 64 * 1024 * 1024


def _limite_xlsx(detalle):
    return ValidationError(f"El archivo XLSX supera el límite de {detalle}.")


def _normalizar_texto(valor):
    texto = unicodedata.normalize("NFKD", str(valor or "").strip())
    return " ".join(
        "".join(caracter for caracter in texto if not unicodedata.combining(caracter))
        .casefold()
        .split()
    )


def _normalizar_documento(valor):
    return re.sub(r"\D", "", str(valor or ""))


def _normalizar_aviso(valor):
    texto = _normalizar_texto(valor)
    texto = re.sub(r"\b(?:el\s+)?\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b", " ", texto)
    return " ".join(re.sub(r"[^a-z0-9%]+", " ", texto).split())


def _resolver_aviso(valor, avisos):
    """Resuelve etiquetas externas sin adivinar entre avisos ambiguos."""

    buscado = _normalizar_aviso(valor)
    if not buscado:
        return None

    candidatos = [(aviso, _normalizar_aviso(aviso.descripcion)) for aviso in avisos]
    exactos = [aviso for aviso, etiqueta in candidatos if etiqueta == buscado]
    if len(exactos) == 1:
        return exactos[0]

    contenidos = [
        (len(etiqueta), aviso)
        for aviso, etiqueta in candidatos
        if etiqueta and len(etiqueta) >= 4 and etiqueta in buscado
    ]
    if contenidos:
        mayor_longitud = max(longitud for longitud, _aviso in contenidos)
        mejores = [
            aviso for longitud, aviso in contenidos if longitud == mayor_longitud
        ]
        if len(mejores) == 1:
            return mejores[0]

    palabras_buscadas = set(buscado.split())
    puntuados = []
    for aviso, etiqueta in candidatos:
        palabras_etiqueta = set(etiqueta.split())
        if not palabras_etiqueta:
            continue
        coincidencia_texto = difflib.SequenceMatcher(None, buscado, etiqueta).ratio()
        coincidencia_palabras = len(palabras_buscadas & palabras_etiqueta) / len(
            palabras_buscadas | palabras_etiqueta
        )
        puntuados.append(
            (0.65 * coincidencia_texto + 0.35 * coincidencia_palabras, aviso)
        )
    puntuados.sort(key=lambda item: item[0], reverse=True)
    if not puntuados or puntuados[0][0] < 0.72:
        return None
    if len(puntuados) > 1 and puntuados[0][0] - puntuados[1][0] < 0.08:
        return None
    return puntuados[0][1]


def _decodificar(archivo):
    contenido = archivo.read()
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            return contenido.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise ValidationError("El CSV debe estar codificado en UTF-8 o Windows-1252.")


def _filas_csv(archivo):
    texto = _decodificar(archivo)
    try:
        dialecto = csv.Sniffer().sniff(texto[:4096], delimiters=",;|")
    except csv.Error:
        dialecto = csv.excel
    yield from csv.reader(io.StringIO(texto), dialect=dialecto)


def _validar_tamano_xlsx(archivo):
    archivo.seek(0, SEEK_END)
    if archivo.tell() > MAX_BYTES_XLSX:
        raise _limite_xlsx("25 MiB de archivo")
    archivo.seek(0)
    with ZipFile(archivo) as paquete:
        if (
            sum(parte.file_size for parte in paquete.infolist())
            > MAX_BYTES_XLSX_DESCOMPRIMIDO
        ):
            raise _limite_xlsx("300 MiB descomprimidos")
    archivo.seek(0)


def _filas_excel(archivo):
    try:
        _validar_tamano_xlsx(archivo)
        with closing(
            load_workbook(archivo, read_only=True, data_only=True, keep_links=False)
        ) as workbook:
            hoja = workbook.active
            if hoja is None:
                return
            if (hoja.max_row or 0) > MAX_FILAS_XLSX:
                raise _limite_xlsx(f"{MAX_FILAS_XLSX} filas incluyendo el encabezado")
            if (hoja.max_column or 0) > MAX_COLUMNAS_XLSX:
                raise _limite_xlsx(f"{MAX_COLUMNAS_XLSX} columnas")
            # La dimensión declarada puede no coincidir con las filas reales.
            hoja.reset_dimensions()
            with closing(hoja.iter_rows(values_only=True)) as filas:
                for numero_fila, fila in enumerate(filas, start=1):
                    if numero_fila > MAX_FILAS_XLSX:
                        raise _limite_xlsx(
                            f"{MAX_FILAS_XLSX} filas incluyendo el encabezado"
                        )
                    if len(fila) > MAX_COLUMNAS_XLSX:
                        raise _limite_xlsx(f"{MAX_COLUMNAS_XLSX} columnas")
                    yield fila
    except ValidationError:
        raise
    # openpyxl puede lanzar distintas excepciones ante un XLSX dañado.
    except Exception as exc:  # pylint: disable=broad-exception-caught
        raise ValidationError("No se pudo leer el archivo XLSX de titulares.") from exc


@contextmanager
def _leer_filas(archivo, es_excel):
    with closing(_filas_excel(archivo) if es_excel else _filas_csv(archivo)) as filas:
        encabezados = {
            ALIASES_COLUMNAS.get(nombre, nombre): indice
            for indice, valor in enumerate(next(filas, ()))
            if (nombre := _normalizar_texto(valor))
        }
        if not encabezados:
            raise ValidationError("El archivo está vacío o no tiene encabezados.")
        faltantes = [
            etiqueta
            for clave, etiqueta in COLUMNAS_REQUERIDAS.items()
            if clave not in encabezados
        ]
        if faltantes:
            raise ValidationError(
                "Faltan columnas obligatorias: " + ", ".join(faltantes) + "."
            )
        yield _normalizar_filas(filas, encabezados, es_excel)


def _normalizar_documento_excel(valor, campo):
    if valor is None or isinstance(valor, str):
        return valor
    # Excel solo garantiza 15 dígitos significativos en celdas numéricas.
    # El DNI además debe caber en un PositiveIntegerField portable.
    limite = 2_147_483_647 if campo == "dni" else 999_999_999_999_999
    if (
        isinstance(valor, (int, float))
        and not isinstance(valor, bool)
        and 0 < valor <= limite
        and valor == int(valor)
    ):
        return str(int(valor))
    raise ValidationError(
        f"{campo.upper()} debe ser un entero positivo exacto o cargarse como texto."
    )


def _normalizar_filas(filas, encabezados, es_excel):
    columnas = (*COLUMNAS_REQUERIDAS, *COLUMNAS_OPCIONALES)
    numero_csv = 1
    for numero_fisico, fila in enumerate(filas, start=2):
        if not any(
            str(valor if es_excel and valor is not None else valor or "").strip()
            for valor in fila
        ):
            continue
        # El CSV conserva su numeración histórica y su tratamiento de texto.
        numero_csv += 1
        numero_fila = numero_fisico if es_excel else numero_csv
        valores = {
            clave: fila[indice]
            for clave, indice in encabezados.items()
            if indice < len(fila)
        }
        if es_excel:
            try:
                for campo in ("dni", "cuit"):
                    valores[campo] = _normalizar_documento_excel(
                        valores.get(campo), campo
                    )
            except ValidationError as error:
                yield numero_fila, {}, error.messages[0]
                continue
        yield (
            numero_fila,
            {
                clave: (
                    valores.get(clave)
                    if clave == "fecha_nacimiento"
                    else str(valores.get(clave) or "").strip()
                )
                for clave in columnas
            },
            None,
        )


def _validar_fecha_nacimiento(valor):
    if isinstance(valor, datetime):
        return valor.date()
    if isinstance(valor, date):
        return valor
    texto = "" if valor is None else str(valor).strip()
    if not texto:
        return None
    if re.fullmatch(r"[0-9]{2}([/-])[0-9]{2}\1[0-9]{4}", texto):
        try:
            return datetime.strptime(texto.replace("/", "-"), "%d-%m-%Y").date()
        except ValueError:
            pass
    raise ValidationError(
        "La fecha de nacimiento debe ser válida y tener formato dd-mm-aaaa o dd/mm/aaaa."
    )


def _limitar_texto_excel(filas):
    caracteres = 0
    for numero_fila, fila, error_documento in filas:
        # También se limita el texto proyectado: una cadena de Excel puede
        # estar almacenada una vez en el ZIP y referenciada en muchas celdas.
        caracteres += sum(
            len(valor) for valor in fila.values() if isinstance(valor, str)
        )
        if caracteres > MAX_CARACTERES_XLSX:
            raise _limite_xlsx("texto acumulado; divida el padrón en varios archivos")
        yield numero_fila, fila, error_documento


def _preparar_filas(filas):
    for numero_fila, fila, error_documento in filas:
        error_fecha = None
        if not error_documento:
            dni = _normalizar_documento(fila["dni"])
            cuit = _normalizar_documento(fila["cuit"])
            if not dni or not cuit:
                error_documento = "DNI y CUIT deben contener números."
            else:
                fila["dni"], fila["cuit"] = int(dni), cuit
                try:
                    fila["fecha_nacimiento"] = _validar_fecha_nacimiento(
                        fila["fecha_nacimiento"]
                    )
                except ValidationError as error:
                    error_fecha = error.messages[0]
        yield numero_fila, fila, error_documento, error_fecha


def generar_plantilla_titulares():
    workbook = Workbook()
    hoja = workbook.active
    hoja.title = "Titulares PAS"
    columnas = (*COLUMNAS_REQUERIDAS.values(), *COLUMNAS_OPCIONALES.values())
    hoja.append(columnas)
    hoja.freeze_panes = "A2"
    for indice, encabezado in enumerate(columnas, start=1):
        columna = hoja.column_dimensions[get_column_letter(indice)]
        columna.width = max(14, len(encabezado) + 3)
        if encabezado in {"DNI", "CUIT", COLUMNAS_OPCIONALES["fecha_nacimiento"]}:
            columna.number_format = "@"
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _objetos_relacion(modelo, campo, relaciones):
    """Construye filas para una M2M sin consultas individuales."""

    relacion = modelo._meta.get_field(campo)
    origen = relacion.m2m_field_name()
    destino = relacion.m2m_reverse_field_name()
    return [
        relacion.remote_field.through(
            **{f"{origen}_id": origen_id, f"{destino}_id": destino_id}
        )
        for origen_id, destino_id in relaciones
    ]


def _resolver_datos_opcionales(
    fila,
    estados,
    estado_activo,
    avisos_por_estado,
):
    estado = estado_activo
    if fila["ultimo_estado_pas"]:
        estado = estados.get(_normalizar_texto(fila["ultimo_estado_pas"]))
        if not estado:
            raise ValidationError(
                f"estado PAS '{fila['ultimo_estado_pas']}' inexistente."
            )

    aviso = None
    if fila["aviso_liquidacion"]:
        aviso = _resolver_aviso(fila["aviso_liquidacion"], avisos_por_estado[estado.pk])
        if not aviso:
            raise ValidationError(
                f"el aviso '{fila['aviso_liquidacion']}' no coincide de forma "
                f"unívoca con un aviso disponible para {estado.nombre}."
            )

    correo_electronico = fila["correo_electronico"]
    if correo_electronico:
        try:
            validate_email(correo_electronico)
        except ValidationError as error:
            raise ValidationError(f"email '{correo_electronico}' inválido.") from error

    genero = fila["genero"].upper()
    if genero not in {"", *PasPersona.Genero.values}:
        raise ValidationError("género debe ser M, F o X.")

    calle = fila["calle"]
    altura = fila["altura"]
    if len(calle) > PasPersona._meta.get_field("calle").max_length:
        raise ValidationError("Calle supera el máximo permitido.")
    if len(altura) > PasPersona._meta.get_field("altura").max_length:
        raise ValidationError("Altura supera el máximo permitido.")
    domicilio = " ".join(parte for parte in (calle, altura) if parte)
    if len(domicilio) > PasPersona._meta.get_field("domicilio").max_length:
        raise ValidationError("Calle y Altura superan el máximo permitido.")
    return estado, aviso, genero, calle, altura, domicilio, correo_electronico


def _resolver_ubicacion(fila, provincias, municipios):
    provincia = provincias.get(_normalizar_texto(fila["provincia"]))
    if not provincia:
        raise ValidationError(f"provincia '{fila['provincia']}' inexistente.")
    municipio = municipios.get((provincia.pk, _normalizar_texto(fila["municipio"])))
    if not municipio:
        raise ValidationError(
            f"municipio '{fila['municipio']}' no pertenece a {provincia.nombre}."
        )
    return provincia, municipio


def bloquear_catalogo_pas_para_importacion():
    """Serializa la asignación de IdPersona entre importaciones simultáneas."""

    return {
        _normalizar_texto(estado.nombre): estado
        for estado in PasEstado.objects.select_for_update().order_by("id")
    }


def _guardar_lote(personas, usuario):
    if not personas:
        return
    avisos_por_dni = {
        persona.dni: getattr(persona, "aviso_importado_id", None)
        for persona in personas
    }
    PasPersona.objects.bulk_create(personas, batch_size=1000)
    creadas = {
        persona.dni: persona
        for persona in PasPersona.objects.filter(
            dni__in=[persona.dni for persona in personas]
        ).only("id", "dni", "estado_id")
    }
    PasInvitacionDDJJ.objects.bulk_create(
        [
            PasInvitacionDDJJ(persona=persona, creada_por=usuario)
            for persona in creadas.values()
        ],
        batch_size=1000,
    )
    PasHistorialEstado.objects.bulk_create(
        [
            PasHistorialEstado(
                persona=persona,
                estado_nuevo_id=persona.estado_id,
                usuario=usuario,
            )
            for persona in creadas.values()
        ],
        batch_size=1000,
    )
    relaciones_persona = [
        (creadas[dni].pk, aviso_id)
        for dni, aviso_id in avisos_por_dni.items()
        if aviso_id
    ]
    if not relaciones_persona:
        return
    PasPersona.avisos.through.objects.bulk_create(
        _objetos_relacion(PasPersona, "avisos", relaciones_persona),
        batch_size=1000,
    )
    historiales = {
        historial.persona_id: historial
        for historial in PasHistorialEstado.objects.filter(
            persona_id__in=[persona.pk for persona in creadas.values()]
        ).only("id", "persona_id")
    }
    relaciones_historial = [
        (historiales[persona_id].pk, aviso_id)
        for persona_id, aviso_id in relaciones_persona
    ]
    PasHistorialEstado.avisos_nuevos.through.objects.bulk_create(
        _objetos_relacion(
            PasHistorialEstado,
            "avisos_nuevos",
            relaciones_historial,
        ),
        batch_size=1000,
    )


def importar_titulares(archivo, usuario=None):
    es_excel = archivo.name.lower().endswith(".xlsx")
    with _leer_filas(archivo, es_excel) as filas:
        if not es_excel:
            return _importar_filas(_preparar_filas(filas), usuario)
        preparadas = list(_preparar_filas(_limitar_texto_excel(filas)))
    return _importar_filas(preparadas, usuario)


@transaction.atomic
# El proceso conserva catálogos y conjuntos de duplicados en memoria para resolver
# 250.000 filas sin consultas por registro.
# pylint: disable=too-many-locals
def _importar_filas(filas, usuario):
    estados = bloquear_catalogo_pas_para_importacion()
    estado_activo = estados.get("activo")
    if not estado_activo:
        raise ValidationError(
            "No existe el estado PAS 'Activo'; debe configurarse antes de importar."
        )

    avisos_por_estado = defaultdict(list)
    for aviso in PasAviso.objects.prefetch_related("estados").order_by("codigo"):
        for estado in aviso.estados.all():
            avisos_por_estado[estado.pk].append(aviso)

    provincias = {
        _normalizar_texto(item.nombre): item
        for item in Provincia.objects.order_by("id")
    }
    municipios = {
        (item.provincia_id, _normalizar_texto(item.nombre)): item
        for item in Municipio.objects.select_related("provincia").order_by("id")
    }
    dnis_existentes = set(PasPersona.objects.values_list("dni", flat=True))
    cuits_existentes = {
        _normalizar_documento(cuit)
        for cuit in PasPersona.objects.exclude(cuit="").values_list("cuit", flat=True)
    }
    siguiente_id = (
        PasPersona.objects.aggregate(maximo=Max("id_persona"))["maximo"] or 0
    ) + 1
    resultado = {"creados": 0, "duplicados": 0, "errores": [], "total": 0}
    lote = []

    for numero_fila, fila, error_documento, error_fecha in filas:
        resultado["total"] += 1
        if error_documento:
            resultado["errores"].append(f"Fila {numero_fila}: {error_documento}")
            continue
        dni_numero, cuit = fila["dni"], fila["cuit"]
        if dni_numero in dnis_existentes or cuit in cuits_existentes:
            resultado["duplicados"] += 1
            continue

        try:
            if error_fecha:
                raise ValidationError(error_fecha)
            provincia, municipio = _resolver_ubicacion(fila, provincias, municipios)
            if not fila["apellidos"] or not fila["nombres"]:
                raise ValidationError("Apellidos y Nombres son obligatorios.")
            (
                estado,
                aviso,
                genero,
                calle,
                altura,
                domicilio,
                correo_electronico,
            ) = _resolver_datos_opcionales(
                fila,
                estados,
                estado_activo,
                avisos_por_estado,
            )
        except ValidationError as error:
            resultado["errores"].append(f"Fila {numero_fila}: {error.messages[0]}")
            continue

        persona = PasPersona(
            id_persona=siguiente_id,
            apellidos=fila["apellidos"],
            nombres=fila["nombres"],
            dni=dni_numero,
            cuit=cuit,
            fecha_nacimiento=fila["fecha_nacimiento"],
            provincia=provincia,
            municipio=municipio,
            genero=genero,
            calle=calle,
            altura=altura,
            domicilio=domicilio,
            correo_electronico=correo_electronico,
            estado=estado,
        )
        persona.aviso_importado_id = aviso.pk if aviso else None
        lote.append(persona)
        if len(lote) == 1000:
            _guardar_lote(lote, usuario)
            lote = []
        siguiente_id += 1
        dnis_existentes.add(dni_numero)
        cuits_existentes.add(cuit)
        resultado["creados"] += 1

    _guardar_lote(lote, usuario)
    return resultado


def generar_excel_tokens_vigentes(usuario=None):
    invitacion = (
        PasInvitacionDDJJ.objects.filter(
            persona_id=OuterRef("pk"),
            utilizada__isnull=True,
            revocada__isnull=True,
        )
        .filter(Q(vence__isnull=True) | Q(vence__gt=timezone.now()))
        .order_by("-creada", "-id")
    )
    personas = (
        PasPersona.objects.annotate(token_ddjj=Subquery(invitacion.values("token")[:1]))
        .exclude(token_ddjj__isnull=True)
        .order_by("id")
        .values_list("cuit", "token_ddjj")
    )

    workbook = Workbook(write_only=True)
    hoja = workbook.create_sheet("Tokens DDJJ")
    hoja.append(["CUIL", "TOKEN"])
    dominio = settings.DOMINIO.strip().rstrip("/")
    cantidad = 0
    for cuit, token in personas.iterator(chunk_size=2000):
        formulario_path = reverse("pas_ddjj_formulario", args=[token])
        hoja.append([cuit, f"{dominio}{formulario_path}"])
        cantidad += 1
    buffer = BytesIO()
    workbook.save(buffer)
    if usuario is not None:
        PasExportacionTokens.objects.create(usuario=usuario, cantidad=cantidad)
    return buffer.getvalue()
