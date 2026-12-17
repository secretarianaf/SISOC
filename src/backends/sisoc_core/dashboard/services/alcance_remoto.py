"""Alcance del usuario autenticado para la política de un tablero remoto."""

from dashboard.models import ConfiguracionTableroInterno
from dashboard.services.alcance import alcance_efectivo
from dashboard.services.politicas import TABLEROS_REMOTOS


def alcance_remoto(usuario, codigo):
    """Estado del alcance para ``codigo`` (ver ``TABLEROS_REMOTOS``).

    Devuelve ``{"estado": "inactiva" | "nacional" | "denegado"}``,
    ``{"estado": "provincial", "provincias": [...]}`` o None si la política está
    mal configurada (el tablero remoto responde entonces "no disponible").
    """
    remoto = TABLEROS_REMOTOS[codigo]
    configuracion = (
        ConfiguracionTableroInterno.objects.select_related("tablero")
        .filter(codigo=codigo, activa=True)
        .first()
    )
    if configuracion is None:
        return {"estado": "inactiva"}
    tablero = configuracion.tablero
    # Solo se admite la ruta canónica: ni orígenes ni aliases controlados por cliente.
    if not tablero.activo or tablero.ruta_interna != remoto.ruta:
        return None
    alcance = alcance_efectivo(usuario, tablero)
    if alcance.nacional:
        return {"estado": "nacional"}
    if alcance.provincias:
        return {"estado": "provincial", "provincias": sorted(alcance.provincias)}
    return {"estado": "denegado"}
