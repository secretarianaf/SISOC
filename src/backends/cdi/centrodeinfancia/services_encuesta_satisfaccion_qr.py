"""QR y URL acortada de la Encuesta de satisfacción de CDI (RF-02 y RF-03).

Un único QR y una única URL acortada de alcance nacional (sección 3): los dos
llevan a la misma página y se distinguen solo por el canal (``canal=qr`` o
``canal=url``). La URL acortada es una ruta propia de SISOC (``/encuesta-cdi/``)
y no un acortador externo, que podría rastrear a las familias.

Las direcciones se arman con el dominio del pedido, así el QR generado en cada
ambiente apunta a ese mismo ambiente. Solo Administrador SIMEPI (y el
superusuario) los obtiene (RF-03).
"""

import io

import segno
from django.urls import reverse

from core.constants import UserGroups

TITULO = "Encuesta de satisfacción de familias"
FORMATOS = {"png": "image/png", "svg": "image/svg+xml"}


def puede_obtener_qr(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if user.is_superuser:
        return True
    return user.groups.filter(name=UserGroups.SIMEPI_ADMINISTRADOR).exists()


def url_qr(request):
    """Dirección que codifica el QR (canal QR)."""
    return request.build_absolute_uri(
        f"{reverse('cdi_encuesta_satisfaccion')}?canal=qr"
    )


def url_corta(request):
    """URL acortada para difundir por escrito; redirige con canal URL."""
    return request.build_absolute_uri(reverse("cdi_encuesta_satisfaccion_corta"))


def qr(url, formato):
    """El QR de ``url`` en PNG o SVG, con borde y tamaño aptos para imprimir."""
    codigo = segno.make(url, error="m")
    salida = io.BytesIO()
    if formato == "svg":
        codigo.save(salida, kind="svg", scale=10, border=4, title=TITULO)
    else:
        codigo.save(salida, kind="png", scale=16, border=4)
    return salida.getvalue()
