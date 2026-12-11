"""Registry of soft-delete models and domain-provided side effects."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from django.apps import apps
from django.conf import settings

from .state_sync import is_soft_delete_model

SoftDeleteSideEffectHandler = Callable[..., Any]

_BACKFILL_SIDE_EFFECT_HANDLERS: dict[str, SoftDeleteSideEffectHandler] = {}


def iter_soft_delete_models():
    """Modelos con borrado lógico instalados en este proceso.

    Se descubren, como en ``iter_soft_delete_models_with_operational_updates``:
    un modelo nuevo entra en la Papelera sin anotarlo en una lista del kernel.
    Cada proceso desplegado instala solo sus apps (``config/backends.json``).
    """
    for model in apps.get_models():
        if is_soft_delete_model(model):
            yield model


def iter_modelos_propios():
    """Modelos con borrado lógico que este proceso le aporta a la Papelera.

    Un backend por vertical informa solo los de sus apps: los del kernel están
    instalados en todos los procesos y los lista el core.
    """
    nombre = getattr(settings, "SISOC_BACKEND", None)
    if not nombre:
        yield from iter_soft_delete_models()
        return
    from config.backends import (  # pylint: disable=import-outside-toplevel
        load_backends_registry,
    )

    propias = set(load_backends_registry()[nombre]["apps"])
    for model in iter_soft_delete_models():
        if model._meta.app_label in propias:  # pylint: disable=protected-access
            yield model


def get_soft_delete_model_choices(models=None):
    """Build UI-friendly choices for Trash listing."""
    choices = []
    for model in iter_soft_delete_models() if models is None else models:
        key = f"{model._meta.app_label}.{model.__name__}"
        label = f"{model._meta.verbose_name_plural.title()} ({model._meta.app_label})"
        choices.append((key, label))
    return sorted(choices, key=lambda item: item[1].lower())


def registrar_backfill_side_effect_handler(
    nombre: str,
    handler: SoftDeleteSideEffectHandler,
) -> None:
    """Registra un efecto lateral idempotente con orden estable por nombre."""
    existente = _BACKFILL_SIDE_EFFECT_HANDLERS.get(nombre)
    if existente is None or existente is handler:
        _BACKFILL_SIDE_EFFECT_HANDLERS[nombre] = handler
        return
    raise ValueError(f"Ya existe un efecto de backfill registrado para '{nombre}'.")


def obtener_backfill_side_effect_handlers() -> tuple[SoftDeleteSideEffectHandler, ...]:
    return tuple(
        _BACKFILL_SIDE_EFFECT_HANDLERS[nombre]
        for nombre in sorted(_BACKFILL_SIDE_EFFECT_HANDLERS)
    )
