"""Días de apertura del CDI declarados por mes (#3013): modelo y servicio.

Reglas del área: una sola carga por mes y sin edición; solo el mes anterior y
el mes en curso; solo los meses de funcionamiento del CDI.
"""

from datetime import date

import pytest
from django.contrib.auth.models import User
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from centrodeinfancia.models import CentroDeInfancia, DiasAperturaCDI
from centrodeinfancia.services_dias_apertura import (
    NOMBRES_MESES,
    declarar_dias_apertura,
    historial_dias_apertura,
    meses_pendientes,
    meses_ventana,
    normalizar_periodo,
    resumen_dias_apertura,
)

pytestmark = pytest.mark.django_db

TODOS_LOS_MESES = [clave for clave, _ in NOMBRES_MESES]


def _mes(desplazamiento=0):
    """Primer día del mes actual corrido ``desplazamiento`` meses."""
    hoy = timezone.localdate()
    total = hoy.year * 12 + (hoy.month - 1) + desplazamiento
    return date(total // 12, total % 12 + 1, 1)


def _clave(periodo):
    return NOMBRES_MESES[periodo.month - 1][0]


@pytest.fixture
def centro():
    return CentroDeInfancia.objects.create(
        nombre="CDI Días de apertura", meses_funcionamiento=TODOS_LOS_MESES
    )


@pytest.fixture
def actor():
    return User.objects.create_user(username="declara", is_superuser=True)


def _declarar(actor, centro, periodo, valor="si"):
    return declarar_dias_apertura(
        actor=actor, centro=centro, periodo=periodo, abrio_90=valor
    )


def test_la_ventana_es_el_mes_anterior_y_el_actual():
    assert meses_ventana(date(2026, 12, 9)) == [date(2026, 11, 1), date(2026, 12, 1)]
    assert meses_ventana(date(2027, 1, 31)) == [date(2026, 12, 1), date(2027, 1, 1)]


def test_cargar_un_mes_lo_guarda_en_el_primer_dia(centro, actor):
    registro = _declarar(actor, centro, _mes(-1).replace(day=20))

    assert registro.periodo == _mes(-1)
    assert registro.abrio_90 is True
    assert registro.registrado_por == actor
    assert registro.actualizado_por == actor


def test_acepta_el_periodo_como_texto_anio_mes(centro, actor):
    registro = _declarar(actor, centro, f"{_mes():%Y-%m}", "no")

    assert registro.periodo == _mes()
    assert registro.abrio_90 is False


@pytest.mark.parametrize("valor", ["si", "no"])
def test_un_mes_cargado_no_se_puede_modificar(centro, actor, valor):
    _declarar(actor, centro, _mes(), "si")
    otro = User.objects.create_user(username="otro", is_superuser=True)

    with pytest.raises(ValidationError, match="ya fueron cargados"):
        _declarar(otro, centro, _mes(), valor)
    registro = DiasAperturaCDI.objects.get(centro=centro)
    assert registro.abrio_90 is True
    assert registro.registrado_por == actor


@pytest.mark.parametrize("desplazamiento", [1, -2, -12])
def test_solo_se_carga_el_mes_anterior_o_el_actual(centro, actor, desplazamiento):
    with pytest.raises(ValidationError, match="mes anterior o el mes en curso"):
        _declarar(actor, centro, _mes(desplazamiento))
    assert not DiasAperturaCDI.objects.exists()


def test_no_se_carga_un_mes_en_que_el_cdi_no_funciona(centro, actor):
    centro.meses_funcionamiento = [
        clave for clave in TODOS_LOS_MESES if clave != _clave(_mes(-1))
    ]
    centro.save(update_fields=["meses_funcionamiento"])

    with pytest.raises(ValidationError, match="no funciona en"):
        _declarar(actor, centro, _mes(-1))
    assert _declarar(actor, centro, _mes()).periodo == _mes()


def test_sin_meses_de_funcionamiento_no_se_puede_declarar(centro, actor):
    centro.meses_funcionamiento = []
    centro.save(update_fields=["meses_funcionamiento"])

    assert meses_pendientes(centro) == []
    with pytest.raises(ValidationError, match="no tiene cargados sus meses"):
        _declarar(actor, centro, _mes(-1))
    assert historial_dias_apertura(centro).count() == 0


def test_no_se_carga_un_mes_anterior_al_inicio_de_actividades(centro, actor):
    centro.fecha_inicio = _mes()
    centro.save(update_fields=["fecha_inicio"])

    with pytest.raises(ValidationError, match="inicio de actividades"):
        _declarar(actor, centro, _mes(-1))
    assert meses_pendientes(centro) == [_mes()]


@pytest.mark.parametrize("periodo", ["2026-13", "2026-00", "abril", "", None])
def test_periodo_invalido(periodo):
    with pytest.raises(ValidationError, match="mes elegido no es válido"):
        normalizar_periodo(periodo)


@pytest.mark.parametrize("valor", ["", "tal vez", None, 1])
def test_valor_invalido(centro, actor, valor):
    with pytest.raises(ValidationError, match="Sí"):
        _declarar(actor, centro, _mes(), valor)
    assert not DiasAperturaCDI.objects.exists()


def test_sin_permiso_no_se_guarda(centro):
    sin_permiso = User.objects.create_user(username="sin_permiso")

    with pytest.raises(PermissionDenied):
        _declarar(sin_permiso, centro, _mes())
    assert not DiasAperturaCDI.objects.exists()


def test_los_pendientes_son_los_meses_abiertos_sin_cargar(centro, actor):
    assert meses_pendientes(centro) == [_mes(-1), _mes()]

    _declarar(actor, centro, _mes(-1))
    assert meses_pendientes(centro) == [_mes()]

    _declarar(actor, centro, _mes())
    assert meses_pendientes(centro) == []


def test_los_pendientes_no_incluyen_meses_en_que_el_cdi_no_funciona(centro):
    centro.meses_funcionamiento = [_clave(_mes(-1))]
    centro.save(update_fields=["meses_funcionamiento"])

    assert meses_pendientes(centro) == [_mes(-1)]


def test_el_resumen_trae_ultimo_historial_y_pendientes(centro, actor):
    vacio = resumen_dias_apertura(centro)
    assert vacio["ultimo"] is None
    assert vacio["historial"] == []
    assert [m["periodo"] for m in vacio["pendientes"]] == [
        f"{_mes(-1):%Y-%m}",
        f"{_mes():%Y-%m}",
    ]
    assert vacio["sin_meses_funcionamiento"] is False

    _declarar(actor, centro, _mes(-1), "no")
    resumen = resumen_dias_apertura(centro)

    assert resumen["ultimo"] == {
        "periodo": f"{_mes(-1):%Y-%m}",
        "periodo_display": f"{_mes(-1):%m/%Y}",
        "valor": "no",
        "valor_display": "No",
        "registrado_por": "declara",
        "fecha_registro": timezone.localdate().strftime("%d/%m/%Y"),
        "correccion": None,
    }
    assert resumen["historial"] == [resumen["ultimo"]]
    nombre_actual = f"{NOMBRES_MESES[_mes().month - 1][1]} {_mes().year}"
    assert resumen["pendientes"] == [
        {"periodo": f"{_mes():%Y-%m}", "nombre": nombre_actual}
    ]


def test_el_historial_va_del_mes_mas_reciente_al_mas_antiguo(centro, actor):
    _declarar(actor, centro, _mes())
    _declarar(actor, centro, _mes(-1), "no")
    otro_centro = CentroDeInfancia.objects.create(
        nombre="Otro CDI", meses_funcionamiento=TODOS_LOS_MESES
    )
    _declarar(actor, otro_centro, _mes())

    assert [r.periodo for r in historial_dias_apertura(centro)] == [
        _mes(),
        _mes(-1),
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
