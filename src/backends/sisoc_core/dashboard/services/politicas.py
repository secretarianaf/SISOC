"""Políticas explícitas para el catálogo de tableros."""

import posixpath
from dataclasses import dataclass
from urllib.parse import unquote, urlsplit

from django.apps import apps
from django.urls import Resolver404, resolve

from dashboard.services.alcance import (
    AlcanceTablero,
    alcance_efectivo,
    concesiones_nacionales,
)

CODIGO_PROGRESAR = "progresar_curso"
NOMBRE_RUTA_PROGRESAR = "dashboard_tablero_progresar_curso"


@dataclass(frozen=True)
class TableroRemoto:
    """Tablero interno servido por otro proceso que consulta su alcance al núcleo.

    ``ruta`` es la única ruta canónica aceptada; ``nombre_ruta`` es su nombre en el
    proceso que la sirve y ``nombre_proxy`` el del proxy que la expone en el núcleo.
    """

    codigo: str
    ruta: str
    nombre_ruta: str
    nombre_proxy: str


# Para sumar un tablero: agregarlo acá, a la restricción de
# ``ConfiguracionTableroInterno`` (con su migración) y consumir el alcance desde
# su vista con ``core.services.alcance_tablero_remoto``.
TABLEROS_REMOTOS = {
    remoto.codigo: remoto
    for remoto in (
        TableroRemoto(
            "celiaquia",
            "/celiaquia/tablero/",
            "celiaquia_tablero",
            "backend_proxy_celiaquia_celiaquia",
        ),
        TableroRemoto(
            "datacalle",
            "/datacalle/tablero/",
            "datacalle_tablero",
            "backend_proxy_dispositivos_datacalle",
        ),
    )
}
CODIGOS_INTERNOS = (CODIGO_PROGRESAR, *TABLEROS_REMOTOS)

CODIGO_CELIAQUIA = "celiaquia"
RUTA_CELIAQUIA = TABLEROS_REMOTOS[CODIGO_CELIAQUIA].ruta
NOMBRE_RUTA_CELIAQUIA = TABLEROS_REMOTOS[CODIGO_CELIAQUIA].nombre_ruta
NOMBRE_PROXY_CELIAQUIA = TABLEROS_REMOTOS[CODIGO_CELIAQUIA].nombre_proxy


def es_embed_externo(tablero):
    if tablero.ruta_interna or not tablero.url:
        return False
    try:
        destino = urlsplit(tablero.url)
        return destino.scheme in ("http", "https") and bool(destino.hostname)
    except ValueError:
        return False


def acceso_explicito_embed(usuario, tablero, *, tableros_nacionales=None):
    if not tablero.activo or not es_embed_externo(tablero):
        return False
    if tableros_nacionales is not None:
        return tablero.pk in tableros_nacionales
    return concesiones_nacionales(usuario).filter(tablero=tablero).exists()


def ids_embeds_nacionales(usuario, tableros):
    embeds = [tablero.pk for tablero in tableros if es_embed_externo(tablero)]
    return set(
        concesiones_nacionales(usuario)
        .filter(tablero_id__in=embeds)
        .values_list("tablero_id", flat=True)
        .distinct()
    )


def es_ruta_progresar(ruta):
    if not ruta:
        return False
    try:
        camino = unquote(urlsplit(ruta).path)
        normalizado = posixpath.normpath(camino)
        if camino.endswith("/") and not normalizado.endswith("/"):
            normalizado += "/"
        return resolve(normalizado).url_name == NOMBRE_RUTA_PROGRESAR
    except Resolver404:
        return False


def es_ruta_remota(remoto, ruta):
    """Si ``ruta`` lleva al tablero remoto (por su nombre o por su proxy canónico)."""
    if not ruta:
        return False
    try:
        camino = unquote(urlsplit(ruta).path)
        normalizado = posixpath.normpath(camino)
        if camino.endswith("/") and not normalizado.endswith("/"):
            normalizado += "/"
        nombre = resolve(normalizado).url_name
        return nombre == remoto.nombre_ruta or (
            normalizado == remoto.ruta and nombre == remoto.nombre_proxy
        )
    except (Resolver404, ValueError):
        return False


def es_ruta_celiaquia(ruta):
    return es_ruta_remota(TABLEROS_REMOTOS[CODIGO_CELIAQUIA], ruta)


def ruta_interna_segura(ruta):
    try:
        partes = urlsplit(ruta)
    except ValueError:
        return False
    return bool(
        ruta.startswith("/")
        and not ruta.startswith("//")
        and not partes.scheme
        and not partes.netloc
        and not partes.query
        and not partes.fragment
    )


ruta_celiaquia_interna_segura = ruta_interna_segura


def configuracion_progresar():
    modelo = apps.get_model("dashboard", "ConfiguracionTableroInterno")
    return (
        modelo.objects.select_related("tablero")
        .filter(codigo=CODIGO_PROGRESAR, activa=True)
        .first()
    )


def configuracion_remota(codigo):
    modelo = apps.get_model("dashboard", "ConfiguracionTableroInterno")
    return (
        modelo.objects.select_related("tablero")
        .filter(codigo=codigo, activa=True)
        .first()
    )


def configuracion_celiaquia():
    return configuracion_remota(CODIGO_CELIAQUIA)


def configuraciones_remotas_activas():
    """Configuraciones activas de todos los tableros remotos, en una consulta."""
    modelo = apps.get_model("dashboard", "ConfiguracionTableroInterno")
    return {
        configuracion.codigo: configuracion
        for configuracion in modelo.objects.select_related("tablero").filter(
            codigo__in=list(TABLEROS_REMOTOS), activa=True
        )
    }


def remoto_de_concesion(concesion, configuraciones):
    """Tablero remoto cuya política activa aplica a esa concesión, o None."""
    for codigo, remoto in TABLEROS_REMOTOS.items():
        configuracion = configuraciones.get(codigo)
        if (
            configuracion
            and configuracion.tablero_id == concesion.tablero_id
            and concesion.tablero.ruta_interna == remoto.ruta
        ):
            return remoto
    return None


def alcance_progresar_explicito(usuario, configuracion):
    if not configuracion.tablero.activo or not es_ruta_progresar(
        configuracion.tablero.ruta_interna
    ):
        return AlcanceTablero()
    return alcance_efectivo(usuario, configuracion.tablero)


def visibilidad_tablero_interno(
    usuario,
    tablero,
    *,
    configuracion=...,
    configuraciones_remotas=...,
):
    """True/False si una política explícita decide; None si rige la política legacy.

    ``configuraciones_remotas`` (codigo -> configuración activa, ver
    ``configuraciones_remotas_activas``) evita una consulta por tablero al armar
    el menú.
    """
    if configuracion is ...:
        configuracion = configuracion_progresar()
    if configuracion and (
        tablero.pk == configuracion.tablero_id
        or es_ruta_progresar(tablero.ruta_interna)
    ):
        alcance = alcance_progresar_explicito(usuario, configuracion)
        return bool(alcance.nacional or alcance.provincias)
    if configuraciones_remotas is ...:
        configuraciones_remotas = configuraciones_remotas_activas()
    for codigo, remoto in TABLEROS_REMOTOS.items():
        politica = configuraciones_remotas.get(codigo)
        if not politica or not (
            tablero.pk == politica.tablero_id
            or es_ruta_remota(remoto, tablero.ruta_interna)
        ):
            continue
        if (
            not politica.tablero.activo
            or politica.tablero.ruta_interna != remoto.ruta
            or not ruta_interna_segura(tablero.ruta_interna)
        ):
            return False
        alcance = alcance_efectivo(usuario, politica.tablero)
        return bool(alcance.nacional or alcance.provincias)
    return None
