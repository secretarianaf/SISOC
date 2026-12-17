"""Domicilio del comedor de solo lectura para el territorial (#3052, REQ-03).

El territorial ve el domicilio en la app pero no lo cambia: se corrige desde
SISOC. Las API keys de integración no pasan por esta regla.
"""

CAMPOS_DOMICILIO = (
    "provincia",
    "municipio",
    "localidad",
    "calle",
    "numero",
    "entre_calle_1",
    "entre_calle_2",
    "barrio",
    "codigo_postal",
    "partido",
    "manzana",
    "piso",
    "departamento",
    "lote",
)

MENSAJE_DOMICILIO_SOLO_LECTURA = (
    "El domicilio del comedor no se edita desde la app: se corrige desde SISOC."
)


def es_usuario(request):
    user = getattr(request, "user", None)
    return bool(user and user.is_authenticated)


def campos_de_domicilio(datos):
    return [campo for campo in CAMPOS_DOMICILIO if campo in datos]


def sin_domicilio(datos):
    return {
        campo: valor for campo, valor in datos.items() if campo not in CAMPOS_DOMICILIO
    }
