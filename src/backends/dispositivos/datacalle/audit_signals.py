"""Eventos de papelera y relaciones sin datos del instrumento."""

from django.db.models.signals import m2m_changed
from django.dispatch import receiver

from auditlog.models import LogEntry
from audittrail.api import _actor_actual
from core.soft_delete.signals import post_restore, post_soft_delete
from datacalle.models import Encuesta, Relevamiento
from dispositivos.models import Dispositivo


@receiver(post_soft_delete, sender=Relevamiento)
@receiver(post_soft_delete, sender=Encuesta)
@receiver(post_soft_delete, sender=Dispositivo)
def auditar_baja(sender, instance, user=None, **kwargs):
    LogEntry.objects.log_create(
        instance,
        action=LogEntry.Action.DELETE,
        actor=user or _actor_actual(),
        changes={"Papelera": ["activo", "eliminado"]},
    )


@receiver(post_restore, sender=Relevamiento)
@receiver(post_restore, sender=Encuesta)
@receiver(post_restore, sender=Dispositivo)
def auditar_restauracion(sender, instance, user=None, **kwargs):
    LogEntry.objects.log_create(
        instance,
        action=LogEntry.Action.UPDATE,
        actor=user or _actor_actual(),
        changes={"Papelera": ["eliminado", "activo"]},
    )


@receiver(m2m_changed, sender=Relevamiento.equipo.through)
@receiver(m2m_changed, sender=Relevamiento.localidades.through)
def auditar_relacion(sender, instance, action, reverse, pk_set, **kwargs):
    using = kwargs["using"]
    campo = "equipo" if sender is Relevamiento.equipo.through else "localidades"
    cache = f"_auditoria_{campo}_previos"
    if action in {"pre_clear", "pre_remove"}:
        if reverse:
            relacionados = instance.relevamientos_datacalle
            if action == "pre_remove":
                relacionados = relacionados.filter(pk__in=pk_set)
            ids = list(relacionados.values_list("pk", flat=True))
        else:
            relacionados = getattr(instance, campo)
            if action == "pre_remove":
                relacionados = relacionados.filter(pk__in=pk_set)
            ids = [instance.pk] if relacionados.exists() else []
        setattr(instance, cache, ids)
        return
    if action not in {"post_add", "post_remove", "post_clear"}:
        return
    if action in {"post_clear", "post_remove"}:
        ids = getattr(instance, cache, [])
        if hasattr(instance, cache):
            delattr(instance, cache)
    elif reverse:
        ids = pk_set or []
    else:
        ids = [instance.pk] if pk_set else []
    for relevamiento in Relevamiento.objects.using(using).filter(pk__in=ids):
        LogEntry.objects.db_manager(using).log_create(
            relevamiento,
            action=LogEntry.Action.UPDATE,
            actor=_actor_actual(),
            changes={campo: [None, "relación modificada"]},
        )
