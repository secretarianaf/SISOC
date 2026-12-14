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
        "municipio": ciudadano.municipio_id or getattr(localidad, "municipio_id", "") or "",
        "localidad": ciudadano.localidad_id or "",
    }


def _validar_localidad(legajo, localidad_id, municipio_id, usuario, exigir_municipio):
    if exigir_municipio and not municipio_id:
        raise ValidationError("Municipio y Localidad son obligatorios.")
    try:
        localidad = Localidad.objects.select_related("municipio").get(pk=localidad_id)
    except (Localidad.DoesNotExist, ValueError, TypeError):
        raise ValidationError("Municipio o Localidad inválido.") from None
    if municipio_id and str(localidad.municipio_id) != str(municipio_id):
        raise ValidationError("La localidad no pertenece al municipio indicado.")
    ciudadano = legajo.ciudadano
    if ciudadano.provincia_id and localidad.municipio.provincia_id != ciudadano.provincia_id:
        raise ValidationError("La localidad está fuera del alcance territorial del legajo.")
    if usuario is not None and is_territorial_user(usuario):
        if not user_can_access_territory(
            usuario,
            provincia_id=localidad.municipio.provincia_id,
            municipio_id=localidad.municipio_id,
            localidad_id=localidad.pk,
            owner=legajo.expediente.usuario_provincia,
        ):
            raise ValidationError("La localidad está fuera del alcance territorial del usuario.")
    return localidad


def _objeto_catalogo(modelo, identificador, etiqueta):
    try:
        return modelo.objects.get(pk=identificador)
    except (modelo.DoesNotExist, ValueError, TypeError):
        raise ValidationError(f"{etiqueta} inválido.") from None


def actualizar_datos_legajo(legajo, datos, *, usuario=None, exigir_municipio=False):
    """Valida todos los campos existentes y persiste datos de identidad/domicilio."""
    apellido = str(datos.get("apellido", "")).strip()
    nombre = str(datos.get("nombre", "")).strip()
    documento = str(datos.get("documento") or "").strip()
    fecha_nacimiento = datos.get("fecha_nacimiento")
    obligatorios = {
        "Apellido": apellido,
        "nombre": nombre,
        "documento": documento,
        "fecha de nacimiento": fecha_nacimiento,
        "sexo": datos.get("sexo"),
        "nacionalidad": datos.get("nacionalidad"),
        "Municipio y Localidad": datos.get("localidad"),
    }
    if exigir_municipio:
        obligatorios["Municipio"] = datos.get("municipio")

    faltantes = [
        etiqueta for etiqueta, valor in obligatorios.items() if not valor
    ]
    if faltantes:
        raise ValidationError(f"Faltan campos obligatorios: {', '.join(faltantes)}.")
    validar_cuil_importacion(documento, "CUIL")

    if isinstance(fecha_nacimiento, str):
        try:
            fecha_nacimiento = datetime.strptime(fecha_nacimiento, "%Y-%m-%d").date()
        except ValueError:
            raise ValidationError("Formato de fecha inválido.") from None
    if not isinstance(fecha_nacimiento, date):
        raise ValidationError("Fecha de nacimiento es obligatoria.")

    sexo = _objeto_catalogo(Sexo, datos.get("sexo"), "Sexo")
    nacionalidad = _objeto_catalogo(Nacionalidad, datos.get("nacionalidad"), "Nacionalidad")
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
