"""Buscadores de la pantalla de audiencias y del detalle de una audiencia."""

import re

import pytest
from django.contrib.auth.models import Group, User
from django.core.management import call_command
from django.test import Client
from django.urls import reverse

from dashboard.models import AudienciaTableros, ConcesionTablero, Tablero
from dashboard.services.administracion import detalle_audiencia, resumen_audiencias

pytestmark = pytest.mark.django_db


@pytest.fixture
def datos():
    alfa = Tablero.objects.create(nombre="Celiaquía Seguimiento", slug="alfa")
    beta = Tablero.objects.create(nombre="Mapa General", slug="beta")
    norte = AudienciaTableros.objects.create(nombre="DataCalle 2da - Norte")
    sur = AudienciaTableros.objects.create(nombre="Equipo Sur")
    ConcesionTablero.objects.create(
        tablero=alfa, audiencia=sur, tipo=ConcesionTablero.Tipo.NACIONAL
    )
    ConcesionTablero.objects.create(
        tablero=beta, audiencia=sur, tipo=ConcesionTablero.Tipo.NACIONAL
    )
    ana = User.objects.create_user(
        username="aperez", first_name="Ana", last_name="Pérez", email="ana@ejemplo.test"
    )
    beto = User.objects.create_user(username="bgomez", first_name="Beto")
    norte.agregar_miembro(ana)
    sur.agregar_miembro(beto)
    return {"norte": norte, "sur": sur, "ana": ana, "beto": beto}


def nombres(audiencias):
    return [a.nombre for a in audiencias]


def test_lista_filtra_por_nombre_de_audiencia(datos):
    assert nombres(resumen_audiencias("datacalle 2da")) == ["DataCalle 2da - Norte"]


def test_lista_filtra_por_tablero_que_da(datos):
    assert nombres(resumen_audiencias("mapa")) == ["Equipo Sur"]


def test_lista_sin_filtro_y_conteos(datos):
    audiencias = resumen_audiencias()
    assert nombres(audiencias) == ["DataCalle 2da - Norte", "Equipo Sur"]
    sur = audiencias[1]
    assert sur.n_personas == 1
    assert len(sur.tableros_que_da) == 2


def test_detalle_filtra_tableros_sin_tildes_y_mantiene_totales(datos):
    tableros, miembros, n_tableros, n_personas = detalle_audiencia(
        datos["sur"], texto_tableros="celiaquia"
    )
    assert [t.tablero.nombre for t in tableros] == ["Celiaquía Seguimiento"]
    assert n_tableros == 2
    assert n_personas == 1
    assert len(miembros) == 1


def test_detalle_filtra_personas(datos):
    datos["sur"].agregar_miembro(datos["ana"])
    _, miembros, _, n_personas = detalle_audiencia(datos["sur"], texto_personas="pérez")
    assert [m.usuario.username for m in miembros] == ["aperez"]
    assert n_personas == 2


def test_pantallas_responden_con_busqueda(datos):
    call_command("create_groups", verbosity=0)
    actor = User.objects.create_user(username="datos")
    actor.groups.add(Group.objects.get(name="Equipo de Datos"))
    client = Client()
    client.force_login(actor)

    lista = client.get(reverse("dashboard_audiencias_datos"), {"q": "zzz"})
    assert lista.status_code == 200
    assert "Ninguna audiencia coincide" in lista.content.decode()

    url = reverse("dashboard_audiencia_detalle", args=[datos["sur"].pk])
    detalle = client.get(url, {"qt": "mapa", "qp": "zzz"})
    contenido = detalle.content.decode()
    assert detalle.status_code == 200
    assert "Mapa General" in contenido
    assert "Ningún usuario de la audiencia coincide" in contenido
    # el total del encabezado no cambia con el filtro
    assert "da acceso a 2 tableros" in contenido


def test_buscadores_conservan_filas_por_pagina(datos):
    call_command("create_groups", verbosity=0)
    actor = User.objects.create_user(username="datos")
    actor.groups.add(Group.objects.get(name="Equipo de Datos"))
    client = Client()
    client.force_login(actor)

    url = reverse("dashboard_audiencia_detalle", args=[datos["sur"].pk])
    contenido = client.get(
        url, {"tableros_filas": "100", "personas_filas": "50"}
    ).content.decode()

    buscadores = re.findall(r'<form[^>]*role="search"[^>]*>.*?</form>', contenido, re.S)
    assert len(buscadores) == 2
    # cada buscador reenvía las filas elegidas de ambas tablas
    for buscador in buscadores:
        assert re.search(r'name="tableros_filas"\s+value="100"', buscador)
        assert re.search(r'name="personas_filas"\s+value="50"', buscador)
