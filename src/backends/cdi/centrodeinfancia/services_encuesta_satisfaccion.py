"""Reglas de la Encuesta de satisfacción de CDI (210SatisfaccionCDI).

Encuesta pública y anónima: nada de lo que se guarda identifica a quien
responde. La IP nunca se guarda en claro (HMAC con clave propia) ni se le envía
al proveedor del captcha.

Flujo: al abrir el formulario se emite un token de un solo uso (60 minutos);
los selectores ofrecen solo CDI en estado Activo o Pendiente, con provincia y
departamento cargados; al enviar se valida, en este orden, el token, el
captcha, el límite por IP, las respuestas, el CDI y la coherencia de los datos.
Cada rechazo queda registrado con su motivo, sin las respuestas.
"""

import functools
import hashlib
import hmac
import logging
import re
import secrets
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path

import requests
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.html import strip_tags

from centrodeinfancia.encuesta_satisfaccion_schema import (
    CAMPOS_CON_NO_BRINDA,
    CAMPOS_PREGUNTAS,
    COMENTARIOS_MAX,
    ESCALA_FRECUENCIA,
    PREGUNTAS,
    SALA_DESDE_NOMINA,
    VERSION_INSTRUMENTO,
    Canal,
    Dispositivo,
    Escala,
    MotivoRechazo,
    Sala,
    SalaOrigen,
)
from centrodeinfancia.models import (
    CentroDeInfancia,
    DepartamentoIpi,
    EncuestaSatisfaccionRechazo,
    EncuestaSatisfaccionRespuesta,
    EncuestaSatisfaccionToken,
    NominaCentroInfancia,
)
from core.models import Provincia

logger = logging.getLogger("django")

ESTADOS_EN_ENCUESTA = (
    CentroDeInfancia.Estado.ACTIVO,
    CentroDeInfancia.Estado.PENDIENTE,
)
TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
CAPTCHA_PROVEEDOR = "turnstile"
CANAL_DESDE_PARAMETRO = {"qr": Canal.QR, "url": Canal.URL}

# Código de error que recibe el formulario: cada uno tiene su texto aprobado
# (sección 7.8 de la especificación) y su estado HTTP.
ERROR_FALTAN_RESPUESTAS = "faltan_respuestas"  # T-07
ERROR_CAPTCHA = "captcha"  # T-08
ERROR_LIMITE = "limite"  # T-09
ERROR_TOKEN_VENCIDO = "token_vencido"  # T-10
ERROR_TOKEN_USADO = "token_usado"  # T-11
ERROR_CENTRO_NO_DISPONIBLE = "centro_no_disponible"  # T-12
ERROR_CENTRO_NO_COINCIDE = "centro_no_coincide"  # T-13
ERROR_NO_DISPONIBLE = "no_disponible"  # T-15

ESTADO_HTTP = {
    ERROR_FALTAN_RESPUESTAS: 400,
    ERROR_CAPTCHA: 403,
    ERROR_LIMITE: 429,
    ERROR_TOKEN_VENCIDO: 410,
    ERROR_TOKEN_USADO: 409,
    ERROR_CENTRO_NO_DISPONIBLE: 409,
    ERROR_CENTRO_NO_COINCIDE: 400,
    ERROR_NO_DISPONIBLE: 503,
}

_VERSION_CHANGELOG = re.compile(r"^#\s*Versi[oó]n SISOC\s+([\d.]{1,20})", re.MULTILINE)
_TABLET = re.compile(r"ipad|tablet|kindle|silk|playbook", re.IGNORECASE)
_MOVIL = re.compile(r"mobi|iphone|ipod|android|blackberry|opera mini", re.IGNORECASE)


@dataclass
class EnvioRechazado(Exception):
    """El envío no se registró. ``error`` es el código que ve el formulario."""

    error: str
    motivo: int
    detalle: str = ""
    campos: list = field(default_factory=list)

    @property
    def estado_http(self):
        return ESTADO_HTTP[self.error]


# --------------------------------------------------------------- configuración


def _config(nombre, por_defecto):
    return getattr(settings, nombre, por_defecto)


def vigencia_token():
    return timedelta(minutes=_config("ENCUESTA_CDI_TOKEN_MINUTOS", 60))


def captcha_site_key():
    return _config("ENCUESTA_CDI_TURNSTILE_SITE_KEY", "")


def captcha_configurado():
    """Sin claves de captcha la encuesta no se abre (T-15): nunca sin captcha."""
    return bool(_config("ENCUESTA_CDI_TURNSTILE_SECRET_KEY", "")) and bool(
        captcha_site_key()
    )


@functools.lru_cache(maxsize=1)
def app_version():
    """Versión de SISOC del CHANGELOG local (la del pie). Una vez por proceso."""
    try:
        contenido = (Path(settings.BASE_DIR) / "CHANGELOG.md").read_text(
            encoding="utf-8"
        )
    except OSError:
        return "desconocida"
    encontrada = _VERSION_CHANGELOG.search(contenido)
    return encontrada.group(1) if encontrada else "desconocida"


# --------------------------------------------------------------- anonimato


def ip_cliente(request):
    """IP real del navegador detrás de nginx y del core.

    Cada proxy agrega a ``X-Forwarded-For`` la IP de quien le habló, así que los
    primeros valores los puede inventar el cliente y solo los últimos son
    confiables. Con ``ENCUESTA_CDI_PROXIES_CONFIABLES`` proxies delante (nginx
    y el core en producción), la IP del navegador es esa posición contada
    desde el final. Sin el header (monolito, tests), vale ``REMOTE_ADDR``.
    """
    cadena = request.META.get("HTTP_X_FORWARDED_FOR", "")
    ips = [ip.strip() for ip in cadena.split(",") if ip.strip()]
    if not ips:
        return request.META.get("REMOTE_ADDR", "")
    saltos = max(1, int(_config("ENCUESTA_CDI_PROXIES_CONFIABLES", 2)))
    return ips[max(0, len(ips) - saltos)]


def hash_ip(ip):
    """HMAC-SHA256 de la IP con una clave que no está en la base (RNF-01)."""
    if not ip:
        return None
    clave = _config("ENCUESTA_CDI_IP_HMAC_KEY", "") or settings.SECRET_KEY
    return hmac.new(clave.encode(), ip.encode(), hashlib.sha256).hexdigest()


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def tipo_dispositivo(user_agent):
    """Solo el tipo de dispositivo: el User-Agent completo no se guarda."""
    if not user_agent:
        return Dispositivo.SIN_IDENTIFICAR
    if _TABLET.search(user_agent):
        return Dispositivo.TABLET
    if _MOVIL.search(user_agent):
        return Dispositivo.MOVIL
    return Dispositivo.ESCRITORIO


# --------------------------------------------------------------- token


def emitir_token(parametro_canal, ip):
    """Crea el token de un solo uso. Devuelve el token en claro y su registro."""
    token = secrets.token_urlsafe(32)
    ahora = timezone.now()
    registro = EncuestaSatisfaccionToken.objects.create(
        token_hash=hash_token(token),
        emitido_en=ahora,
        expira_en=ahora + vigencia_token(),
        canal_ingreso=CANAL_DESDE_PARAMETRO.get(
            (parametro_canal or "").strip().lower(), Canal.SIN_IDENTIFICAR
        ),
        ip_hash=hash_ip(ip),
    )
    return token, registro


# --------------------------------------------------------------- selectores


def centros_en_encuesta():
    """CDI que se ofrecen: Activo o Pendiente, no borrados y con geografía."""
    return CentroDeInfancia.objects.filter(
        estado__in=ESTADOS_EN_ENCUESTA,
        provincia__isnull=False,
        departamento__isnull=False,
    )


def provincias():
    ids = centros_en_encuesta().order_by().values("provincia_id")
    return list(
        Provincia.objects.filter(pk__in=ids).order_by("nombre").values("id", "nombre")
    )


def departamentos(provincia_id):
    ids = (
        centros_en_encuesta()
        .filter(provincia_id=provincia_id)
        .order_by()
        .values("departamento_id")
    )
    return list(
        DepartamentoIpi.objects.filter(pk__in=ids, provincia_id=provincia_id)
        .order_by("nombre")
        .values("id", "nombre")
    )


def centros(departamento_id):
    return [
        {"id": centro["id"], "nombre": centro["nombre"], "codigo": centro["codigo_cdi"]}
        for centro in centros_en_encuesta()
        .filter(departamento_id=departamento_id)
        .order_by("nombre")
        .values("id", "nombre", "codigo_cdi")
    ]


def salas_del_centro(centro_id):
    """Salas de los niños con ficha activa; sin nómina activa, todas (punto 4).

    Devuelve los códigos de sala, en orden, y de dónde salió la lista.
    """
    claves = (
        NominaCentroInfancia.objects.filter(
            centro_id=centro_id, estado=NominaCentroInfancia.ESTADO_ACTIVO
        )
        .order_by()
        .values_list("sala", flat=True)
        .distinct()
    )
    salas = sorted({SALA_DESDE_NOMINA[c] for c in claves if c in SALA_DESDE_NOMINA})
    if salas:
        return [Sala(codigo) for codigo in salas], SalaOrigen.NOMINA
    return list(Sala), SalaOrigen.LISTA_COMPLETA


def preguntas_para_formulario():
    """Las 15 preguntas con sus opciones, para que el formulario no las repita."""
    frecuencia = [{"valor": int(op), "etiqueta": op.label} for op in ESCALA_FRECUENCIA]
    no_brinda = Escala.NO_BRINDA_ALIMENTACION
    return [
        {
            "codigo": codigo,
            "campo": campo,
            "seccion": seccion,
            "enunciado": enunciado,
            "opciones": frecuencia
            + (
                [{"valor": int(no_brinda), "etiqueta": no_brinda.label}]
                if admite
                else []
            ),
        }
        for codigo, campo, seccion, enunciado, admite in PREGUNTAS
    ]


# --------------------------------------------------------------- envío


def verificar_captcha(respuesta_captcha):
    """Valida el captcha contra Turnstile. No se le manda la IP al proveedor."""
    if not respuesta_captcha:
        return False
    try:
        resultado = requests.post(
            TURNSTILE_URL,
            data={
                "secret": _config("ENCUESTA_CDI_TURNSTILE_SECRET_KEY", ""),
                "response": respuesta_captcha,
            },
            timeout=5,
        )
        resultado.raise_for_status()
        return bool(resultado.json().get("success"))
    except (requests.RequestException, ValueError):
        logger.warning("Encuesta CDI: no se pudo validar el captcha.", exc_info=True)
        return False


def _entero(valor):
    try:
        return int(valor)
    except (TypeError, ValueError):
        return None


def _limpiar_comentarios(texto):
    if texto is None:
        return None
    if not isinstance(texto, str):
        return False
    limpio = strip_tags(texto).strip()
    if len(limpio) > COMENTARIOS_MAX:
        return False
    return limpio or None


def _validar_respuestas(datos):
    """Devuelve (respuestas, comentarios, campos faltantes o inválidos)."""
    respuestas = datos.get("respuestas")
    if not isinstance(respuestas, dict):
        respuestas = {}
    validas = {}
    faltantes = []
    for campo in CAMPOS_PREGUNTAS:
        valor = _entero(respuestas.get(campo))
        admitidos = {int(v) for v in ESCALA_FRECUENCIA}
        if campo in CAMPOS_CON_NO_BRINDA:
            admitidos.add(int(Escala.NO_BRINDA_ALIMENTACION))
        if valor not in admitidos:
            faltantes.append(campo)
        else:
            validas[campo] = valor
    for selector in ("provincia", "departamento", "centro", "sala"):
        if _entero(datos.get(selector)) is None:
            faltantes.append(selector)
    comentarios = _limpiar_comentarios(datos.get("comentarios"))
    if comentarios is False:
        faltantes.append("comentarios")
    return validas, comentarios, faltantes


def _token_vigente(token_hash, ahora, bloquear=False):
    consulta = EncuestaSatisfaccionToken.objects.filter(token_hash=token_hash)
    if bloquear:
        consulta = consulta.select_for_update()
    token = consulta.first()
    if token is None or token.expira_en <= ahora:
        raise EnvioRechazado(ERROR_TOKEN_VENCIDO, MotivoRechazo.TOKEN, "vencido")
    if token.usado_en is not None:
        raise EnvioRechazado(ERROR_TOKEN_USADO, MotivoRechazo.TOKEN, "usado")
    return token


def _limite_ip_superado(ip_hash, ahora):
    if not ip_hash:
        return False
    enviados = EncuestaSatisfaccionRespuesta.objects.filter(
        ip_hash=ip_hash, ts_envio__gte=ahora - timedelta(hours=24)
    ).count()
    return enviados >= _config("ENCUESTA_CDI_LIMITE_IP_24H", 10)


def _centro_disponible(centro_id):
    centro = (
        centros_en_encuesta()
        .select_related("provincia", "departamento")
        .filter(pk=centro_id)
        .first()
    )
    if centro is None:
        raise EnvioRechazado(
            ERROR_CENTRO_NO_DISPONIBLE, MotivoRechazo.CDI_NO_DISPONIBLE
        )
    return centro


def hash_integridad(respuesta):
    """SHA-256 del contenido: permite verificar que no se alteró (sección 11)."""
    partes = [
        str(respuesta.centro_id),
        str(respuesta.sala),
        *(str(getattr(respuesta, campo)) for campo in CAMPOS_PREGUNTAS),
        respuesta.comentarios or "",
        respuesta.fecha_carga.isoformat(),
        str(respuesta.uuid_respuesta),
    ]
    return hashlib.sha256("|".join(partes).encode()).hexdigest()


def registrar_rechazo(rechazo, *, cdi_id=None, canal=None, ip_hash=None):
    EncuestaSatisfaccionRechazo.objects.create(
        ts=timezone.now(),
        motivo=rechazo.motivo,
        cdi_id=cdi_id if cdi_id and cdi_id > 0 else None,
        canal_ingreso=canal,
        ip_hash=ip_hash,
        detalle=(rechazo.error + (f": {rechazo.detalle}" if rechazo.detalle else ""))[
            :255
        ],
    )


@dataclass
class EnvioValido:
    """Un envío que pasó todas las validaciones, listo para guardar."""

    token_hash: str
    centro: CentroDeInfancia
    sala: int
    origen: int
    respuestas: dict
    comentarios: str | None
    ip_hash: str | None
    dispositivo: int


def _validar_centro(datos):
    """CDI disponible, coherente con provincia y departamento, y sala ofrecida."""
    centro = _centro_disponible(_entero(datos.get("centro")))
    if centro.provincia_id != _entero(
        datos.get("provincia")
    ) or centro.departamento_id != _entero(datos.get("departamento")):
        raise EnvioRechazado(
            ERROR_CENTRO_NO_COINCIDE, MotivoRechazo.VALIDACION, "geografia"
        )
    salas, origen = salas_del_centro(centro.pk)
    sala = _entero(datos.get("sala"))
    if sala not in salas:
        raise EnvioRechazado(
            ERROR_FALTAN_RESPUESTAS, MotivoRechazo.VALIDACION, "sala", campos=["sala"]
        )
    return centro, sala, origen


def _validar_envio(datos, ip_hash, user_agent, rechazo_contexto):
    if not captcha_configurado():
        raise EnvioRechazado(
            ERROR_NO_DISPONIBLE, MotivoRechazo.CAPTCHA, "sin configurar"
        )
    token_hash = hash_token(str(datos.get("token") or ""))
    rechazo_contexto["canal"] = _token_vigente(token_hash, timezone.now()).canal_ingreso
    if not verificar_captcha(datos.get("captcha")):
        raise EnvioRechazado(ERROR_CAPTCHA, MotivoRechazo.CAPTCHA)
    if _limite_ip_superado(ip_hash, timezone.now()):
        raise EnvioRechazado(ERROR_LIMITE, MotivoRechazo.LIMITE_IP)
    respuestas, comentarios, faltantes = _validar_respuestas(datos)
    if faltantes:
        raise EnvioRechazado(
            ERROR_FALTAN_RESPUESTAS,
            MotivoRechazo.VALIDACION,
            "campos",
            campos=faltantes,
        )
    centro, sala, origen = _validar_centro(datos)
    return EnvioValido(
        token_hash=token_hash,
        centro=centro,
        sala=sala,
        origen=origen,
        respuestas=respuestas,
        comentarios=comentarios,
        ip_hash=ip_hash,
        dispositivo=tipo_dispositivo(user_agent),
    )


def registrar_envio(datos, *, ip, user_agent):
    """Valida y guarda una encuesta. Devuelve la respuesta o lanza EnvioRechazado.

    El rechazo queda registrado acá mismo, fuera de la transacción del envío.
    """
    if not isinstance(datos, dict):
        datos = {}
    ip_hash = hash_ip(ip)
    contexto = {"canal": None}
    try:
        return _guardar(_validar_envio(datos, ip_hash, user_agent, contexto))
    except EnvioRechazado as rechazo:
        registrar_rechazo(
            rechazo,
            cdi_id=_entero(datos.get("centro")),
            canal=contexto["canal"],
            ip_hash=ip_hash,
        )
        raise


def _guardar(envio):
    centro = envio.centro
    with transaction.atomic():
        ahora = timezone.now()
        # Con el token bloqueado, dos envíos simultáneos con el mismo token
        # quedan en fila: el segundo ve el token usado (VAL-10).
        token = _token_vigente(envio.token_hash, ahora, bloquear=True)
        respuesta = EncuestaSatisfaccionRespuesta(
            version_instrumento=VERSION_INSTRUMENTO,
            canal_ingreso=token.canal_ingreso,
            centro=centro,
            jurisdiccion=centro.provincia.nombre,
            departamento=centro.departamento.nombre,
            institucion=centro.nombre,
            codigo_institucion=centro.codigo_cdi or "",
            sala=envio.sala,
            sala_origen=envio.origen,
            fecha_carga=ahora,
            comentarios=envio.comentarios,
            ts_inicio=token.emitido_en,
            ts_envio=ahora,
            duracion_seg=max(0, int((ahora - token.emitido_en).total_seconds())),
            token=token,
            ip_hash=envio.ip_hash,
            captcha_proveedor=CAPTCHA_PROVEEDOR,
            dispositivo_tipo=envio.dispositivo,
            app_version=app_version(),
            **envio.respuestas,
        )
        respuesta.hash_integridad = hash_integridad(respuesta)
        respuesta.save()
        token.usado_en = ahora
        token.save(update_fields=["usado_en"])
    return respuesta


# --------------------------------------------------------------- purga


def purgar_datos_tecnicos(ahora=None):
    """Purga ``ip_hash`` a los 30 días y borra tokens vencidos sin respuesta.

    Devuelve cuántas filas tocó en cada tabla.
    """
    ahora = ahora or timezone.now()
    limite = ahora - timedelta(days=_config("ENCUESTA_CDI_RETENCION_IP_DIAS", 30))
    return {
        "respuestas": EncuestaSatisfaccionRespuesta.objects.filter(
            ip_hash__isnull=False, ts_envio__lt=limite
        ).update(ip_hash=None),
        "rechazos": EncuestaSatisfaccionRechazo.objects.filter(
            ip_hash__isnull=False, ts__lt=limite
        ).update(ip_hash=None),
        "tokens_purgados": EncuestaSatisfaccionToken.objects.filter(
            ip_hash__isnull=False, emitido_en__lt=limite
        ).update(ip_hash=None),
        "tokens_borrados": EncuestaSatisfaccionToken.objects.filter(
            usado_en__isnull=True, respuesta__isnull=True, expira_en__lt=ahora
        ).delete()[0],
    }
