"""Operaciones aditivas sobre concesiones individuales de tableros.

La vista llamante debe autorizar al actor antes de invocar estas funciones.
"""

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import transaction

from core.models import Provincia
from dashboard.models import AudienciaTableros, ConcesionTablero
from dashboard.services.selector_cdi import validar_centros


def territorios_del_lote(request, datos):
    """Provincias o CDI del formulario (los CDI se validan en el servicio dueño)."""
    tipo = datos["tipo"]
    if tipo == ConcesionTablero.Tipo.CDI:
        return [
            {"cdi_id": pk} for pk in sorted(validar_centros(request, datos["cdis"]))
        ]
    if tipo == ConcesionTablero.Tipo.PROVINCIA:
        return [{"provincia_id": provincia.pk} for provincia in datos["provincias"]]
    return [{}]


def asignar_a_varias_personas(request, datos):
    """H2 · Mismo lote para varias personas, todo o nada. Devuelve (creadas, existentes)."""
    territorios = territorios_del_lote(request, datos)
    creadas = existentes = 0
    with transaction.atomic():
        for usuario in datos["usuarios"]:
            nuevas, ya = agregar_lote_concesiones(
                request, datos, usuario=usuario, territorios=territorios
            )
            creadas += nuevas
            existentes += ya
    return creadas, existentes


def agregar_lote_concesiones(
    request, datos, *, usuario=None, audiencia=None, territorios=None
):
    """Agrega las combinaciones del formulario que faltan, sin reemplazar concesiones.

    Las que ya existen se saltean (no hacen fallar el lote). Devuelve (creadas, existentes).
    """
    tipo = datos["tipo"]
    if territorios is None:
        territorios = territorios_del_lote(request, datos)
    tableros = list(datos["tableros"])
    if len(tableros) * len(territorios) > 100:
        raise ValidationError("No se pueden agregar más de 100 asignaciones por lote.")
    with transaction.atomic():
        if usuario is not None:
            get_user_model().objects.select_for_update().get(pk=usuario.pk)
        else:
            AudienciaTableros.objects.select_for_update().get(pk=audiencia.pk)
        creadas = existentes = 0
        for tablero in tableros:
            for territorio in territorios:
                filtro = {
                    "tablero": tablero,
                    "tipo": tipo,
                    "usuario": usuario,
                    "audiencia": audiencia,
                    **territorio,
                }
                if ConcesionTablero.objects.filter(**filtro).exists():
                    existentes += 1
                    continue
                ConcesionTablero.objects.create(**filtro)
                creadas += 1
    return creadas, existentes


def agregar_cdis_usuario(request, usuario, tablero, ids):
    """Valida en el dueño CDI antes de guardar el lote individual."""
    validados = validar_centros(request, ids)
    _guardar_cdis(usuario, None, tablero, validados)


def agregar_cdis_audiencia(request, audiencia, tablero, ids):
    """Valida en el dueño CDI antes de guardar el lote de audiencia."""
    validados = validar_centros(request, ids)
    _guardar_cdis(None, audiencia, tablero, validados)


@transaction.atomic
def _guardar_cdis(usuario, audiencia, tablero, ids):
    if usuario is not None:
        get_user_model().objects.select_for_update().get(pk=usuario.pk)
    else:
        AudienciaTableros.objects.select_for_update().get(pk=audiencia.pk)
    for cdi_id in sorted(ids):
        ConcesionTablero.objects.create(
            tablero=tablero,
            usuario=usuario,
            audiencia=audiencia,
            tipo=ConcesionTablero.Tipo.CDI,
            cdi_id=cdi_id,
        )


@transaction.atomic
def agregar_concesiones(usuario, tablero, tipo, provincias):
    """Agrega un alcance nacional o un lote completo de provincias válidas."""
    get_user_model().objects.select_for_update().get(pk=usuario.pk)
    _agregar({"usuario": usuario}, tablero, tipo, provincias)


@transaction.atomic
def agregar_concesiones_audiencia(audiencia, tablero, tipo, provincias):
    """Agrega concesiones de una audiencia sin tocar asignaciones individuales."""
    AudienciaTableros.objects.select_for_update().get(pk=audiencia.pk)
    _agregar({"audiencia": audiencia}, tablero, tipo, provincias)


def _agregar(sujeto, tablero, tipo, provincias):
    if tipo == ConcesionTablero.Tipo.NACIONAL:
        if provincias:
            raise ValidationError("El alcance nacional no admite provincias.")
        ConcesionTablero.objects.create(tablero=tablero, tipo=tipo, **sujeto)
        return
    if tipo != ConcesionTablero.Tipo.PROVINCIA:
        raise ValidationError("El alcance seleccionado no está disponible.")
    valores = list(provincias)
    if (
        not valores
        or len(valores) > 100
        or any(
            isinstance(valor, bool) or not isinstance(valor, int) or valor <= 0
            for valor in valores
        )
    ):
        raise ValidationError("Seleccione provincias válidas.")
    ids = set(valores)
    if len(ids) != len(valores):
        raise ValidationError("No repita provincias.")
    validas = set(Provincia.objects.filter(pk__in=ids).values_list("pk", flat=True))
    if ids != validas:
        raise ValidationError("Una o más provincias no existen.")
    for provincia_id in sorted(ids):
        ConcesionTablero.objects.create(
            tablero=tablero, tipo=tipo, provincia_id=provincia_id, **sujeto
        )


@transaction.atomic
def revocar_concesion(usuario, tablero, concesion_id):
    """Revoca una asignación individual sin modificar concesiones de audiencias."""
    get_user_model().objects.select_for_update().get(pk=usuario.pk)
    _revocar({"usuario": usuario, "audiencia__isnull": True}, tablero, concesion_id)


@transaction.atomic
def revocar_concesion_audiencia(audiencia, tablero, concesion_id):
    """Revoca solo una concesión perteneciente a la audiencia indicada."""
    AudienciaTableros.objects.select_for_update().get(pk=audiencia.pk)
    _revocar({"audiencia": audiencia, "usuario__isnull": True}, tablero, concesion_id)


def _concesiones_deseadas(request, alcance, cdis_actuales):
    """Claves ``alcance_key`` pedidas con los campos de cada una, ya validadas.

    Solo se validan los CDI nuevos: los que ya tenía quedan como estaban.
    """
    deseadas = {}
    if alcance["nacional"]:
        deseadas["nacional"] = {"tipo": ConcesionTablero.Tipo.NACIONAL}
    provincias = set(alcance["provincias"])
    if len(provincias) > 100:
        raise ValidationError("Seleccione hasta 100 provincias.")
    validas = set(
        Provincia.objects.filter(pk__in=provincias).values_list("pk", flat=True)
    )
    if provincias != validas:
        raise ValidationError("Una o más provincias no existen.")
    for pk in provincias:
        deseadas[f"provincia:{pk}"] = {
            "tipo": ConcesionTablero.Tipo.PROVINCIA,
            "provincia_id": pk,
        }
    cdis = set(alcance["cdis"])
    nuevos = sorted(cdis - cdis_actuales)
    if nuevos:
        validar_centros(request, nuevos)
    for pk in cdis:
        deseadas[f"cdi:{pk}"] = {"tipo": ConcesionTablero.Tipo.CDI, "cdi_id": pk}
    return deseadas


def editar_alcance(request, tablero, alcance, *, usuario=None, audiencia=None):
    """Deja en ``tablero`` lo que muestra la ventana Editar, cambiando solo lo distinto.

    ``alcance`` es ``{"nacional": bool, "provincias": [ids], "cdis": [ids]}`` con todo
    lo que el sujeto tiene que tener en ese tablero. Se compara con sus concesiones
    propias (nunca las de una audiencia al editar una persona, ni al revés): lo que
    no cambió no se toca. Altas y bajas van en una transacción, de a una (``create`` /
    ``delete`` por objeto) para que queden en la auditoría. Todo vacío = se quita el
    acceso a ese tablero. Devuelve ``(altas, bajas)``.
    """
    if (usuario is None) == (audiencia is None):
        raise ValueError("Indique una persona o una audiencia.")
    with transaction.atomic():
        if usuario is not None:
            get_user_model().objects.select_for_update().get(pk=usuario.pk)
            sujeto = {"usuario": usuario, "audiencia__isnull": True}
        else:
            AudienciaTableros.objects.select_for_update().get(pk=audiencia.pk)
            sujeto = {"audiencia": audiencia, "usuario__isnull": True}
        actuales = {
            concesion.alcance_key: concesion
            for concesion in ConcesionTablero.objects.filter(tablero=tablero, **sujeto)
        }
        cdis_actuales = {c.cdi_id for c in actuales.values() if c.cdi_id is not None}
        deseadas = _concesiones_deseadas(request, alcance, cdis_actuales)
        bajas = [actuales[k] for k in sorted(set(actuales) - set(deseadas))]
        for concesion in bajas:
            concesion.delete()
        altas = 0
        for clave in sorted(set(deseadas) - set(actuales)):
            ConcesionTablero.objects.create(
                tablero=tablero,
                usuario=usuario,
                audiencia=audiencia,
                **deseadas[clave],
            )
            altas += 1
    return altas, len(bajas)


def quitar_tablero(tablero, *, usuario=None, audiencia=None):
    """Quita todo lo propio del sujeto en ``tablero``, de a una. Devuelve cuántas."""
    if (usuario is None) == (audiencia is None):
        raise ValueError("Indique una persona o una audiencia.")
    with transaction.atomic():
        if usuario is not None:
            get_user_model().objects.select_for_update().get(pk=usuario.pk)
            sujeto = {"usuario": usuario, "audiencia__isnull": True}
        else:
            AudienciaTableros.objects.select_for_update().get(pk=audiencia.pk)
            sujeto = {"audiencia": audiencia, "usuario__isnull": True}
        concesiones = list(ConcesionTablero.objects.filter(tablero=tablero, **sujeto))
        if not concesiones:
            raise ValidationError("La asignación no existe.")
        for concesion in concesiones:
            concesion.delete()
    return len(concesiones)


def _revocar(sujeto, tablero, concesion_id):
    concesion = ConcesionTablero.objects.filter(
        pk=concesion_id, tablero=tablero, **sujeto
    ).first()
    if concesion is None:
        raise ValidationError("La asignación no existe.")
    concesion.delete()
