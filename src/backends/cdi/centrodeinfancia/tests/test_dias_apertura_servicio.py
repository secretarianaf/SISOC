"""Días de apertura del CDI declarados por mes (#3013): modelo y servicio."""

from datetime import date

import pytest
from auditlog.models import LogEntry
from django.contrib.auth.models import User
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from centrodeinfancia.models import CentroDeInfancia, DiasAperturaCDI
from centrodeinfancia.services_dias_apertura import (
    declarar_dias_apertura,
    historial_dias_apertura,
    normalizar_periodo,
    ultimo_dias_apertura,
)

pytestmark = pytest.mark.django_db


def _mes(desplazamiento=0):
    """Primer día del mes actual corrido ``desplazamiento`` meses."""
    hoy = timezone.localdate()
    total = hoy.year * 12 + (hoy.month - 1) + desplazamiento
    return date(total // 12, total % 12 + 1, 1)


@pytest.fixture
def centro():
    return CentroDeInfancia.objects.create(nombre="CDI Días de apertura")


@pytest.fixture
def actor():
    return User.objects.create_user(username="declara", is_superuser=True)


@pytest.fixture
def otro_actor():
    return User.objects.create_user(username="corrige", is_superuser=True)


def test_declarar_un_mes_nuevo_lo_guarda_en_el_primer_dia(centro, actor):
    periodo = _mes(-1)
    registro, cambiado = declarar_dias_apertura(
        actor=actor, centro=centro, periodo=periodo.replace(day=20), abrio_90="si"
    )

    assert cambiado is True
    assert registro.periodo == periodo
    assert registro.abrio_90 is True
    assert registro.registrado_por == actor
    assert registro.actualizado_por == actor


def test_acepta_el_periodo_como_texto_anio_mes(centro, actor):
    periodo = _mes(-2)
    registro, _ = declarar_dias_apertura(
        actor=actor, centro=centro, periodo=f"{periodo:%Y-%m}", abrio_90="no"
    )

    assert registro.periodo == periodo
    assert registro.abrio_90 is False


def test_redeclarar_el_mismo_valor_no_cambia_nada(centro, actor, otro_actor):
    declarar_dias_apertura(actor=actor, centro=centro, periodo=_mes(), abrio_90="si")

    registro, cambiado = declarar_dias_apertura(
        actor=otro_actor, centro=centro, periodo=_mes(), abrio_90=True
    )

    assert cambiado is False
    assert registro.actualizado_por == actor


def test_modificar_un_mes_actualiza_la_misma_fila(centro, actor, otro_actor):
    original, _ = declarar_dias_apertura(
        actor=actor, centro=centro, periodo=_mes(), abrio_90="si"
    )

    registro, cambiado = declarar_dias_apertura(
        actor=otro_actor, centro=centro, periodo=_mes(), abrio_90="no"
    )

    assert cambiado is True
    assert registro.pk == original.pk
    assert DiasAperturaCDI.objects.filter(centro=centro).count() == 1
    registro.refresh_from_db()
    assert registro.abrio_90 is False
    assert registro.registrado_por == actor
    assert registro.actualizado_por == otro_actor


def test_la_modificacion_queda_en_el_audittrail(centro, actor, otro_actor):
    registro, _ = declarar_dias_apertura(
        actor=actor, centro=centro, periodo=_mes(), abrio_90="si"
    )
    declarar_dias_apertura(
        actor=otro_actor, centro=centro, periodo=_mes(), abrio_90="no"
    )

    cambio = LogEntry.objects.get_for_object(registro).filter(
        action=LogEntry.Action.UPDATE
    )
    assert cambio.count() == 1
    assert cambio.get().changes_dict["abrio_90"] == ["True", "False"]


def test_no_se_pueden_declarar_meses_futuros(centro, actor):
    with pytest.raises(ValidationError, match="meses futuros"):
        declarar_dias_apertura(
            actor=actor, centro=centro, periodo=_mes(1), abrio_90="si"
        )
    assert not DiasAperturaCDI.objects.exists()


def test_no_se_pueden_declarar_meses_anteriores_al_inicio(centro, actor):
    centro.fecha_inicio = _mes(-3)
    centro.save(update_fields=["fecha_inicio"])

    with pytest.raises(ValidationError, match="inicio de actividades"):
        declarar_dias_apertura(
            actor=actor, centro=centro, periodo=_mes(-4), abrio_90="si"
        )
    registro, _ = declarar_dias_apertura(
        actor=actor, centro=centro, periodo=_mes(-3), abrio_90="si"
    )
    assert registro.periodo == _mes(-3)


@pytest.mark.parametrize("periodo", ["2026-13", "2026-00", "abril", "", None])
def test_periodo_invalido(periodo):
    with pytest.raises(ValidationError, match="mes elegido no es válido"):
        normalizar_periodo(periodo)


@pytest.mark.parametrize("valor", ["", "tal vez", None, 1])
def test_valor_invalido(centro, actor, valor):
    with pytest.raises(ValidationError, match="Sí"):
        declarar_dias_apertura(
            actor=actor, centro=centro, periodo=_mes(), abrio_90=valor
        )
    assert not DiasAperturaCDI.objects.exists()


def test_sin_permiso_no_se_guarda(centro):
    sin_permiso = User.objects.create_user(username="sin_permiso")

    with pytest.raises(PermissionDenied):
        declarar_dias_apertura(
            actor=sin_permiso, centro=centro, periodo=_mes(), abrio_90="si"
        )
    assert not DiasAperturaCDI.objects.exists()


def test_sin_meses_declarados_no_hay_ultimo_ni_historial(centro):
    assert ultimo_dias_apertura(centro) is None
    assert list(historial_dias_apertura(centro)) == []


def test_ultimo_e_historial_van_del_mes_mas_reciente_al_mas_antiguo(centro, actor):
    for desplazamiento, valor in ((-2, "si"), (0, "no"), (-1, "si")):
        declarar_dias_apertura(
            actor=actor, centro=centro, periodo=_mes(desplazamiento), abrio_90=valor
        )
    otro_centro = CentroDeInfancia.objects.create(nombre="Otro CDI")
    declarar_dias_apertura(
        actor=actor, centro=otro_centro, periodo=_mes(), abrio_90="si"
    )

    assert ultimo_dias_apertura(centro).periodo == _mes()
    assert [r.periodo for r in historial_dias_apertura(centro)] == [
        _mes(),
        _mes(-1),
        _mes(-2),
    ]


def test_la_base_rechaza_un_mes_repetido_o_un_dia_distinto_de_1(centro, actor):
    DiasAperturaCDI.objects.create(
        centro=centro,
        periodo=_mes(),
        abrio_90=True,
        registrado_por=actor,
        actualizado_por=actor,
    )
    with pytest.raises(IntegrityError), transaction.atomic():
        DiasAperturaCDI.objects.create(
            centro=centro,
            periodo=_mes(),
            abrio_90=False,
            registrado_por=actor,
            actualizado_por=actor,
        )
    with pytest.raises(IntegrityError), transaction.atomic():
        DiasAperturaCDI.objects.create(
            centro=centro,
            periodo=_mes(-1).replace(day=15),
            abrio_90=False,
            registrado_por=actor,
            actualizado_por=actor,
        )
