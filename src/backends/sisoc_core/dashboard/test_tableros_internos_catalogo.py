"""Fichas de Celiaquía (seguimiento) y Becas Progresar en todos los ambientes (#2912)."""

import importlib

import pytest
from django.apps import apps
from django.contrib.auth.models import User
from django.db import connection

from dashboard.forms_asignaciones import SIN_GRUPO, AsignacionLoteForm
from dashboard.models import ConcesionTablero, ConfiguracionTableroInterno, Tablero

MIGRACION = "dashboard.migrations.0012_tableros_internos_celiaquia_progresar"
FICHAS = {
    "celiaquia": ("celiaquia-seguimiento", 44, "/celiaquia/tablero/"),
    "progresar_curso": (
        "becas-progresar-curso-obligatorio",
        291203,
        "/dashboard/progresar-curso-obligatorio/",
    ),
}


def correr_migracion():
    migracion = importlib.import_module(MIGRACION)
    migracion.crear_fichas_y_politicas(apps, connection.schema_editor())


def borrar_fichas():
    ConfiguracionTableroInterno.objects.filter(codigo__in=FICHAS).delete()
    Tablero.objects.filter(slug__in=[slug for slug, _, _ in FICHAS.values()]).delete()


@pytest.mark.django_db
def test_migracion_crea_las_fichas_sueltas_con_politica_activa():
    borrar_fichas()
    correr_migracion()
    for codigo, (slug, pk, ruta) in FICHAS.items():
        tablero = Tablero.objects.get(slug=slug)
        config = ConfiguracionTableroInterno.objects.get(codigo=codigo)
        assert (tablero.pk, tablero.ruta_interna, tablero.grupo_menu) == (pk, ruta, "")
        assert tablero.activo is True
        assert config.tablero_id == tablero.pk and config.activa is True


@pytest.mark.django_db
def test_migracion_completa_la_ruta_y_conserva_lo_cargado_a_mano():
    borrar_fichas()
    existente = Tablero.objects.create(
        pk=44,
        slug="celiaquia-seguimiento",
        nombre="Nombre elegido por Datos",
        ruta_interna="",
        orden=7,
        activo=False,
        permisos=["auth.role_existente"],
    )
    correr_migracion()
    existente.refresh_from_db()
    assert existente.ruta_interna == "/celiaquia/tablero/"
    assert (
        existente.nombre,
        existente.orden,
        existente.activo,
        existente.permisos,
    ) == ("Nombre elegido por Datos", 7, False, ["auth.role_existente"])
    assert Tablero.objects.filter(slug="celiaquia-seguimiento").count() == 1


@pytest.mark.django_db
def test_migracion_no_vuelve_a_prender_una_politica_apagada():
    borrar_fichas()
    correr_migracion()
    ConfiguracionTableroInterno.objects.filter(codigo__in=FICHAS).update(activa=False)
    correr_migracion()
    assert not ConfiguracionTableroInterno.objects.filter(
        codigo__in=FICHAS, activa=True
    ).exists()
    assert ConfiguracionTableroInterno.objects.filter(codigo__in=FICHAS).count() == 2


@pytest.mark.django_db
def test_migracion_usa_otra_clave_si_la_de_produccion_esta_ocupada():
    borrar_fichas()
    Tablero.objects.filter(pk=44).delete()
    Tablero.objects.create(pk=44, slug="otro-tablero", nombre="Otro")
    correr_migracion()
    ficha = Tablero.objects.get(slug="celiaquia-seguimiento")
    assert ficha.pk != 44
    assert Tablero.objects.get(pk=44).slug == "otro-tablero"


@pytest.mark.django_db
def test_las_dos_fichas_aparecen_en_el_selector_de_tableros():
    borrar_fichas()
    correr_migracion()
    grupos = AsignacionLoteForm().grupos_tableros()
    sueltos = next(g for g in grupos if g["nombre"] == SIN_GRUPO)
    slugs = {
        fila["tablero"].slug
        for subgrupo in sueltos["subgrupos"]
        for fila in subgrupo["tableros"]
    }
    assert {"celiaquia-seguimiento", "becas-progresar-curso-obligatorio"} <= slugs


@pytest.mark.django_db
@pytest.mark.parametrize("slug", [slug for slug, _, _ in FICHAS.values()])
def test_con_la_politica_activa_lo_ve_quien_tiene_asignacion(slug):
    borrar_fichas()
    correr_migracion()
    tablero = Tablero.objects.get(slug=slug)
    sin = User.objects.create_user(username=f"sin_{tablero.pk}")
    con = User.objects.create_user(username=f"con_{tablero.pk}")
    ConcesionTablero.objects.create(usuario=con, tablero=tablero, tipo="nacional")
    assert tablero.usuario_puede_ver(sin) is False
    assert tablero.usuario_puede_ver(con) is True
