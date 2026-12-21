"""Vinculo responsable-hijo en la lista de legajos de la API v2."""

from datetime import date

import pytest
from django.urls import reverse

from celiaquia.models import EstadoLegajo, ExpedienteCiudadano
from celiaquia.tests.test_api import (
    _coordinador,
    _expediente_con_legajo,
    _provincial,
    territorio,  # noqa: F401  (fixture)
)
from ciudadanos.models import Ciudadano, GrupoFamiliar

pytestmark = pytest.mark.django_db


def _legajo(expediente, territorio, doc, rol):
    provincia, municipio, localidad = territorio
    estado, _ = EstadoLegajo.objects.get_or_create(nombre="CARGADO")
    ciudadano = Ciudadano.objects.create(
        apellido="Gomez",
        nombre=f"P{doc}",
        documento=doc,
        fecha_nacimiento=date(2015, 1, 1),
        provincia=provincia,
        municipio=municipio,
        localidad=localidad,
    )
    return ExpedienteCiudadano.objects.create(
        expediente=expediente, ciudadano=ciudadano, estado=estado, rol=rol
    )


def _vincular(responsable, hijo, principal=True):
    return GrupoFamiliar.objects.create(
        ciudadano_1=responsable.ciudadano,
        ciudadano_2=hijo.ciudadano,
        cuidador_principal=principal,
    )


def _listar(client, expediente):
    response = client.get(
        reverse("celiaquia-expediente-legajos", kwargs={"pk": expediente.pk})
    )
    assert response.status_code == 200
    payload = response.json()
    filas = payload["results"] if isinstance(payload, dict) else payload
    return {fila["id"]: fila for fila in filas}


def _escenario(territorio):
    owner = _provincial("prov_familia", territorio[0])
    expediente, responsable = _expediente_con_legajo(owner, territorio, "30100001", "F")
    responsable.rol = ExpedienteCiudadano.ROLE_RESPONSABLE
    responsable.save()
    return owner, expediente, responsable


def test_responsable_con_un_hijo_expone_el_vinculo(client, territorio):
    owner, expediente, responsable = _escenario(territorio)
    hijo = _legajo(expediente, territorio, "50100001", "beneficiario")
    sin_familia = _legajo(expediente, territorio, "50100002", "beneficiario")
    _vincular(responsable, hijo)
    client.force_login(owner)

    filas = _listar(client, expediente)

    assert filas[responsable.pk]["hijos_a_cargo"] == 1
    assert filas[responsable.pk]["responsable_legajo_id"] is None
    assert filas[hijo.pk]["responsable_legajo_id"] == responsable.pk
    assert filas[hijo.pk]["hijos_a_cargo"] == 0
    assert filas[sin_familia.pk]["responsable_legajo_id"] is None
    assert filas[sin_familia.pk]["hijos_a_cargo"] == 0


def test_doble_rol_es_responsable_y_a_la_vez_hijo_de_otro(client, territorio):
    owner, expediente, abuela = _escenario(territorio)
    doble = _legajo(expediente, territorio, "50200001", "beneficiario_y_responsable")
    nieto = _legajo(expediente, territorio, "50200002", "beneficiario")
    _vincular(abuela, doble)
    _vincular(doble, nieto)
    client.force_login(owner)

    filas = _listar(client, expediente)

    assert filas[abuela.pk]["hijos_a_cargo"] == 1
    assert filas[doble.pk]["responsable_legajo_id"] == abuela.pk
    assert filas[doble.pk]["hijos_a_cargo"] == 1
    assert filas[nieto.pk]["responsable_legajo_id"] == doble.pk


def test_relacion_sin_cuidador_principal_o_con_rol_beneficiario_no_cuenta(
    client, territorio
):
    owner, expediente, responsable = _escenario(territorio)
    hijo = _legajo(expediente, territorio, "50300001", "beneficiario")
    solo_beneficiario = _legajo(expediente, territorio, "50300002", "beneficiario")
    otro_hijo = _legajo(expediente, territorio, "50300003", "beneficiario")
    _vincular(responsable, hijo, principal=False)
    _vincular(solo_beneficiario, otro_hijo)
    client.force_login(owner)

    filas = _listar(client, expediente)

    assert filas[responsable.pk]["hijos_a_cargo"] == 0
    assert filas[hijo.pk]["responsable_legajo_id"] is None
    assert filas[solo_beneficiario.pk]["hijos_a_cargo"] == 0
    assert filas[otro_hijo.pk]["responsable_legajo_id"] is None


def test_el_vinculo_no_cruza_expedientes(client, territorio):
    owner, expediente, responsable = _escenario(territorio)
    hijo_en_otro = _expediente_con_legajo(owner, territorio, "50400001", "G")[1]
    _vincular(responsable, hijo_en_otro)
    client.force_login(owner)

    filas = _listar(client, expediente)

    assert filas[responsable.pk]["hijos_a_cargo"] == 0


def test_agregar_legajos_no_agrega_consultas(
    client, territorio, django_assert_max_num_queries
):
    owner, expediente, responsable = _escenario(territorio)
    client.force_login(owner)
    hijo = _legajo(expediente, territorio, "50500001", "beneficiario")
    _vincular(responsable, hijo)
    _listar(client, expediente)  # calienta caches de permisos y catalogos

    with django_assert_max_num_queries(60) as chica:
        _listar(client, expediente)
    consultas_antes = len(chica.captured_queries)

    for i in range(2, 8):
        nuevo = _legajo(expediente, territorio, f"5050000{i}", "beneficiario")
        _vincular(responsable, nuevo)

    with django_assert_max_num_queries(consultas_antes + 1):
        filas = _listar(client, expediente)
    assert filas[responsable.pk]["hijos_a_cargo"] == 7


def test_el_mapa_de_varios_expedientes_no_cruza_vinculos(territorio):  # noqa: F811
    from celiaquia.services.familia_service import (  # pylint: disable=no-name-in-module
        FamiliaService,
    )

    owner = _provincial("prov_familia_multi", territorio[0])
    exp_a, resp_a = _expediente_con_legajo(owner, territorio, "30100101", "MA")
    exp_b, resp_b = _expediente_con_legajo(owner, territorio, "30100102", "MB")
    for responsable in (resp_a, resp_b):
        responsable.rol = ExpedienteCiudadano.ROLE_RESPONSABLE
        responsable.save()
    hijo_a = _legajo(exp_a, territorio, "50100101", "beneficiario")
    hijo_b = _legajo(exp_b, territorio, "50100102", "beneficiario")
    _vincular(resp_a, hijo_a)
    _vincular(resp_b, hijo_b)
    # resp_a's ciudadano is also responsible for hijo_b's ciudadano, but has no
    # legajo in exp_b: the link must not cross expedientes.
    _vincular(resp_a, hijo_b)

    vinculos = FamiliaService.vinculos_familiares_de_legajos([exp_a.pk, exp_b.pk])

    assert vinculos["responsable_de"] == {hijo_a.pk: resp_a.pk, hijo_b.pk: resp_b.pk}
    assert vinculos["hijos_a_cargo"] == {resp_a.pk: 1, resp_b.pk: 1}
