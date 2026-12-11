"""Presentación honesta del alcance efectivamente soportado por tablero.

Una sola fuente para el catálogo, las fichas y los avisos: ``uso_de_accesos`` dice cómo
usa las asignaciones cada tablero y ``estado_concesion`` traduce cada asignación a un
texto claro. Usa las mismas reglas que ``Tablero.usuario_puede_ver``.
"""

from dataclasses import dataclass

from dashboard.models import ConcesionTablero
from dashboard.services.politicas import (
    TABLEROS_REMOTOS,
    configuraciones_remotas_activas,
    es_embed_externo,
    es_ruta_progresar,
    remoto_de_concesion,
)

USO_FILTRA = "filtra"
USO_ENTRADA = "entrada"
USO_ANTERIOR = "anterior"
USO_SIN_URL = "sin-url"

NACIONAL = ConcesionTablero.Tipo.NACIONAL
PROVINCIA = ConcesionTablero.Tipo.PROVINCIA

ETIQUETAS_USO = {
    USO_FILTRA: "Filtra por provincia",
    USO_ENTRADA: "Power BI: solo la entrada",
    USO_ANTERIOR: "Todavía con permiso anterior",
    USO_SIN_URL: "Sin URL",
}
EXPLICACIONES_USO = {
    USO_FILTRA: "Nacional ve todo el país; Provincia ve solo esas provincias.",
    USO_ENTRADA: (
        "Nacional deja entrar desde SISOC. Power BI no recibe la provincia; "
        "el link directo no queda protegido."
    ),
    USO_ANTERIOR: (
        "Usa el grupo de permisos anterior: la asignación se guarda pero no cambia "
        "lo que ve."
    ),
    USO_SIN_URL: "Ficha sin tablero cargado (en construcción).",
}


@dataclass(frozen=True)
class UsoAccesos:
    """Cómo usa las asignaciones un tablero y qué alcances aplica de verdad."""

    codigo: str
    acepta: frozenset

    @property
    def etiqueta(self):
        return ETIQUETAS_USO[self.codigo]

    @property
    def explicacion(self):
        return EXPLICACIONES_USO[self.codigo]


@dataclass(frozen=True)
class EstadoConcesion:
    """Texto y clase visual del estado de una asignación."""

    clase: str
    texto: str
    sin_efecto: bool = False


def uso_de_accesos(tablero, configuracion, remotas):
    """Devuelve el ``UsoAccesos`` del tablero con las reglas de ``usuario_puede_ver``.

    ``configuracion`` es la de Progresar activa (o None) y ``remotas`` el diccionario
    de ``configuraciones_remotas_activas()``; se reciben para no consultar por tablero.
    """
    if not tablero.url and not tablero.ruta_interna:
        return UsoAccesos(USO_SIN_URL, frozenset())
    if (
        configuracion
        and configuracion.tablero_id == tablero.pk
        and es_ruta_progresar(tablero.ruta_interna)
    ):
        return UsoAccesos(USO_FILTRA, frozenset({NACIONAL, PROVINCIA}))
    for codigo, remoto in TABLEROS_REMOTOS.items():
        remota = remotas.get(codigo)
        if (
            remota
            and remota.tablero_id == tablero.pk
            and tablero.ruta_interna == remoto.ruta
        ):
            return UsoAccesos(USO_FILTRA, frozenset({NACIONAL, PROVINCIA}))
    if es_embed_externo(tablero):
        return UsoAccesos(USO_ENTRADA, frozenset({NACIONAL}))
    return UsoAccesos(USO_ANTERIOR, frozenset())


def estado_concesion(tipo, tablero, uso):
    """Estado de una asignación de ``tipo`` sobre ``tablero`` en lenguaje claro."""
    if not tablero.activo:
        return EstadoConcesion("sin-efecto", "Tablero inactivo: nadie lo ve", True)
    if uso.codigo in (USO_ANTERIOR, USO_SIN_URL) or tipo in uso.acepta:
        return EstadoConcesion(uso.codigo, uso.etiqueta)
    if uso.codigo == USO_ENTRADA:
        return EstadoConcesion(
            "sin-efecto", "Sin efecto: este Power BI solo acepta Nacional", True
        )
    return EstadoConcesion("sin-efecto", "Sin efecto: este tablero no aplica CDI", True)


class CalculadorUso:
    """Memoriza el uso por tablero dentro de una misma respuesta."""

    def __init__(self, configuracion):
        self.configuracion = configuracion
        self.remotas = configuraciones_remotas_activas()
        self._cache = {}

    def uso(self, tablero):
        if tablero.pk not in self._cache:
            self._cache[tablero.pk] = uso_de_accesos(
                tablero, self.configuracion, self.remotas
            )
        return self._cache[tablero.pk]

    def estado(self, tipo, tablero):
        return estado_concesion(tipo, tablero, self.uso(tablero))


def marcar_estado_concesiones(concesiones, configuracion):
    """Distingue configuración guardada de política efectivamente integrada.

    Además de los indicadores históricos deja en cada concesión ``uso`` (cómo usa
    los accesos su tablero) y ``estado`` (texto claro de esa asignación).
    """
    resultado = list(concesiones)
    calculador = CalculadorUso(configuracion)
    remotas = calculador.remotas
    tableros_internos = {
        politica.tablero_id
        for politica in (configuracion, *remotas.values())
        if politica
    }
    for concesion in resultado:
        concesion.entrada_embed_habilitada = (
            concesion.tipo == NACIONAL
            and concesion.tablero.activo
            and concesion.tablero_id not in tableros_internos
            and es_embed_externo(concesion.tablero)
        )
        concesion.politica_aplicada = bool(
            concesion.tablero.activo
            and (
                (
                    configuracion
                    and configuracion.tablero_id == concesion.tablero_id
                    and es_ruta_progresar(concesion.tablero.ruta_interna)
                )
                or remoto_de_concesion(concesion, remotas) is not None
            )
            and concesion.tipo in (NACIONAL, PROVINCIA)
        )
        concesion.uso = calculador.uso(concesion.tablero)
        concesion.estado = calculador.estado(concesion.tipo, concesion.tablero)
    return resultado
