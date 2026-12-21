"""Neuquén y Jujuy de DataCalle dentro del submenú "1ra convocatoria" (#2912)."""

import importlib

import pytest
from django.apps import apps
from django.db import connection

from dashboard.models import Tablero

MIGRACION = "dashboard.migrations.0013_datacalle_neuquen_jujuy_primera_convocatoria"


def correr_migracion():
    migracion = importlib.import_module(MIGRACION)
    migracion.poner_en_primera_convocatoria(apps, connection.schema_editor())


def crear(slug, pk, grupo="DataCalle", subgrupo=""):
    Tablero.objects.filter(slug=slug).delete()
    return Tablero.objects.create(
        pk=pk,
        slug=slug,
        nombre=slug,
        url="https://example.com/tablero",
        grupo_menu=grupo,
        subgrupo_menu=subgrupo,
        orden=pk,
    )


@pytest.mark.django_db
def test_neuquen_y_jujuy_pasan_a_primera_convocatoria():
    neuquen = crear("data-calle-neuquen", 900035)
    jujuy = crear("data-calle-jujuy", 900036)
    correr_migracion()
    neuquen.refresh_from_db()
    jujuy.refresh_from_db()
    assert neuquen.subgrupo_menu == "1ra convocatoria"
    assert jujuy.subgrupo_menu == "1ra convocatoria"
    assert (neuquen.grupo_menu, jujuy.grupo_menu) == ("DataCalle", "DataCalle")


@pytest.mark.django_db
def test_no_pisa_un_subgrupo_cargado_ni_otro_grupo_ni_otros_tableros():
    con_subgrupo = crear("data-calle-neuquen", 900035, subgrupo="Elegido por Datos")
    otro_grupo = crear("data-calle-jujuy", 900036, grupo="Otro")
    segunda = crear("otro-tablero-datacalle", 900037)
    correr_migracion()
    for tablero in (con_subgrupo, otro_grupo, segunda):
        tablero.refresh_from_db()
    assert con_subgrupo.subgrupo_menu == "Elegido por Datos"
    assert otro_grupo.subgrupo_menu == ""
    assert segunda.subgrupo_menu == ""
