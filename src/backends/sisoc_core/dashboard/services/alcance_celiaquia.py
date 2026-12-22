"""Alcance del usuario autenticado para la política de Celiaquía."""

from dashboard.services.alcance_remoto import alcance_remoto


def alcance_celiaquia(usuario):
    return alcance_remoto(usuario, "celiaquia")
