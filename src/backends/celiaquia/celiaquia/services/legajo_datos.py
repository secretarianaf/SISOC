"""Lectura y actualización de datos personales de un legajo.

El editor Django y la API v2 comparten esta validación y escritura para no
divergir en CUIL, catálogos ni geografía.
"""

from django.core.exceptions import ValidationError

from datetime import date, datetime
from celiaquia.validators import validar_cuil_importacion
from core.models import Localidad, Nacionalidad, Sexo
from users.territorial_scope import is_territorial_user, user_can_access_territory


def nacionalidad_argentina():
    return Nacionalidad.objects.filter(nacionalidad__iexact="Argentina").first()


def datos_editables_legajo(legajo, nacionalidad_por_defecto=None):
    ciudadano = legajo.ciudadano
    localidad = ciudadano.localidad
    return {
        "apellido": ciudadano.apellido or "",
        "nombre": ciudadano.nombre or "",
        "documento": ciudadano.documento or "",
        "fecha_nacimiento": (
            ciudadano.fecha_nacimiento.isoformat() if ciudadano.fecha_nacimiento else ""
        ),
        "sexo": ciudadano.sexo_id or "",
        "nacionalidad": ciudadano.nacionalidad_id
        or getattr(nacionalidad_por_defecto, "pk", "")
        or "",
        "telefono": ciudadano.telefono or "",
        "email": ciudadano.email or "",
        "calle": ciudadano.calle or "",
        "altura": ciudadano.altura or "",
        "codigo_postal": ciudadano.codigo_postal or "",
        "municipio": ciudadano.municipio_id
        or getattr(localidad, "municipio_id", "")
        or "",
        "localidad": ciudadano.localidad_id or "",
    }


def _validar_localidad(legajo, localidad_id, municipio_id, usuario, exigir_municipio):
    if not localidad_id or (exigir_municipio and not municipio_id):
        raise ValidationError("Municipio y Localidad son obligatorios.")
    try:
        localidad = Localidad.objects.select_related("municipio").get(pk=localidad_id)
    except (Localidad.DoesNotExist, ValueError, TypeError):
        raise ValidationError("Municipio o Localidad inválido.") from None
    if municipio_id and str(localidad.municipio_id) != str(municipio_id):
        raise ValidationError("La localidad no pertenece al municipio indicado.")
    ciudadano = legajo.ciudadano
    if (
        ciudadano.provincia_id
        and localidad.municipio.provincia_id != ciudadano.provincia_id
    ):
        raise ValidationError(
            "La localidad está fuera del alcance territorial del legajo."
        )
    if usuario is not None and is_territorial_user(usuario):
        if not user_can_access_territory(
            usuario,
            provincia_id=localidad.municipio.provincia_id,
            municipio_id=localidad.municipio_id,
            localidad_id=localidad.pk,
            owner=legajo.expediente.usuario_provincia,
        ):
            raise ValidationError(
                "La localidad está fuera del alcance territorial del usuario."
            )
    return localidad


def _objeto_catalogo(modelo, identificador, obligatorio, invalido):
    if not identificador:
        raise ValidationError(obligatorio)
    try:
        return modelo.objects.get(pk=identificador)
    except (modelo.DoesNotExist, ValueError, TypeError):
        raise ValidationError(invalido) from None


def _fecha_nacimiento(valor):
    if isinstance(valor, str) and valor:
        try:
            return datetime.strptime(valor, "%Y-%m-%d").date()
        except ValueError:
            raise ValidationError("Formato de fecha inválido.") from None
    if isinstance(valor, date):
        return valor
    raise ValidationError("Fecha de nacimiento es obligatoria.")


def actualizar_datos_legajo(legajo, datos, *, usuario=None, exigir_municipio=False):
    """Valida todos los campos existentes y persiste datos de identidad/domicilio."""
    apellido = str(datos.get("apellido") or "").strip()
    nombre = str(datos.get("nombre") or "").strip()
    documento = str(datos.get("documento") or "").strip()
    if not (apellido and nombre and documento):
        raise ValidationError("Apellido, nombre y documento son obligatorios.")
    validar_cuil_importacion(documento, "CUIL")
    fecha_nacimiento = _fecha_nacimiento(datos.get("fecha_nacimiento"))
    sexo = _objeto_catalogo(
        Sexo, datos.get("sexo"), "Sexo es obligatorio.", "Sexo inválido."
    )
    nacionalidad = _objeto_catalogo(
        Nacionalidad,
        datos.get("nacionalidad"),
        "Nacionalidad es obligatoria.",
        "Nacionalidad inválida.",
    )
    ciudadano = legajo.ciudadano
    localidad = _validar_localidad(
        legajo,
        datos.get("localidad"),
        datos.get("municipio"),
        usuario,
        exigir_municipio,
    )

    ciudadano.apellido = apellido
    ciudadano.nombre = nombre
    ciudadano.documento = documento
    ciudadano.fecha_nacimiento = fecha_nacimiento
    ciudadano.sexo = sexo
    ciudadano.nacionalidad = nacionalidad
    ciudadano.telefono = str(datos.get("telefono") or "").strip() or None
    ciudadano.email = str(datos.get("email") or "").strip() or None
    ciudadano.calle = str(datos.get("calle") or "").strip() or None
    ciudadano.altura = str(datos.get("altura") or "").strip() or None
    ciudadano.codigo_postal = str(datos.get("codigo_postal") or "").strip() or None
    ciudadano.localidad = localidad
    ciudadano.municipio = localidad.municipio
    ciudadano.save()
    return ciudadano
