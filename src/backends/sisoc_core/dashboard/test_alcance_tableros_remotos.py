"""Alcance general de tableros remotos (``/interno/tableros/<codigo>/alcance/``)."""

import pytest
from django.contrib.auth.models import User
from django.db import IntegrityError, connection, transaction
from django.test import Client, RequestFactory
from django.test.utils import CaptureQueriesContext

from core.models import Provincia
from dashboard.models import (
    AudienciaTableros,
    ConcesionTablero,
    ConfiguracionTableroInterno,
    Tablero,
)
from dashboard.services.estado_asignaciones import marcar_estado_concesiones
from dashboard.services.politicas import TABLEROS_REMOTOS, es_ruta_remota

URL = "/interno/tableros/datacalle/alcance/"
RUTA = "/datacalle/tablero/"


def _tablero_datacalle(activa=True):
    """La ficha y la política que crea la migración 0011, en el estado pedido."""
    tablero, _ = Tablero.objects.update_or_create(
        slug="datacalle-2da-convocatoria",
        defaults={"nombre": "2da convocatoria", "ruta_interna": RUTA, "activo": True},
    )
    config, _ = ConfiguracionTableroInterno.objects.update_or_create(
        codigo="datacalle", defaults={"tablero": tablero, "activa": activa}
    )
    return tablero, config


@pytest.mark.django_db
def test_endpoint_general_responde_por_datacalle_con_la_sesion():
    client = Client()
    assert client.get(URL).status_code == 403
    usuario = User.objects.create_user(username="dc_alcance")
    client.force_login(usuario)
    tablero, config = _tablero_datacalle(activa=False)
    assert client.get(URL).json() == {"estado": "inactiva"}

    config.activa = True
    config.save(update_fields=["activa"])
    response = client.get(URL)
    assert response.json() == {"estado": "denegado"}
    assert "no-store" in response["Cache-Control"]

    provincia = Provincia.objects.create(nombre="Corrientes")
    audiencia = AudienciaTableros.objects.create(nombre="Provincias DataCalle")
    audiencia.agregar_miembro(usuario)
    ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=tablero, tipo="provincia", provincia=provincia
    )
    assert client.get(URL, {"provincia": 999}).json() == {
        "estado": "provincial",
        "provincias": [provincia.pk],
    }
    ConcesionTablero.objects.create(usuario=usuario, tablero=tablero, tipo="nacional")
    assert client.get(URL).json() == {"estado": "nacional"}
    assert client.head(URL).status_code == 200

    tablero.ruta_interna = "/datacalle/./tablero/"
    tablero.save(update_fields=["ruta_interna"])
    assert client.get(URL).status_code == 503
    usuario.is_active = False
    usuario.save(update_fields=["is_active"])
    assert client.get(URL).status_code == 403


@pytest.mark.django_db
def test_migracion_crea_la_ficha_con_la_politica_activa_sin_pisar():
    import importlib

    from django.apps import apps

    migracion = importlib.import_module(
        "dashboard.migrations.0011_datacalle_configuracion"
    )
    editor = connection.schema_editor()
    ConfiguracionTableroInterno.objects.filter(codigo="datacalle").update(activa=False)
    ConfiguracionTableroInterno.objects.filter(codigo="datacalle").delete()
    Tablero.objects.filter(slug="datacalle-2da-convocatoria").delete()

    migracion.crear_politica_datacalle(apps, editor)

    tablero = Tablero.objects.get(slug="datacalle-2da-convocatoria")
    config = ConfiguracionTableroInterno.objects.get(codigo="datacalle")
    assert (tablero.pk, tablero.ruta_interna, tablero.grupo_menu) == (
        300501,
        RUTA,
        "DataCalle",
    )
    assert config.tablero_id == tablero.pk and config.activa is True

    # Si ya existe (por ejemplo, la apagaron a mano), no se vuelve a prender
    config.activa = False
    config.save(update_fields=["activa"])
    migracion.crear_politica_datacalle(apps, editor)
    config.refresh_from_db()
    assert config.activa is False
    assert Tablero.objects.filter(slug="datacalle-2da-convocatoria").count() == 1


@pytest.mark.django_db
def test_codigo_no_registrado_no_existe():
    client = Client()
    client.force_login(User.objects.create_user(username="dc_otro"))
    assert client.get("/interno/tableros/otro/alcance/").status_code == 404
    assert client.get("/interno/tableros/progresar_curso/alcance/").status_code == 404


@pytest.mark.django_db
def test_la_ruta_de_celiaquia_sigue_respondiendo():
    client = Client()
    client.force_login(User.objects.create_user(username="dc_celiaquia"))
    respuesta = client.get("/interno/tableros/celiaquia/alcance/")
    assert respuesta.resolver_match.url_name == "dashboard_alcance_celiaquia"
    assert respuesta.json() == {"estado": "inactiva"}


@pytest.mark.django_db
def test_restriccion_acepta_datacalle_y_rechaza_codigos_sueltos():
    _tablero_datacalle(activa=False)
    otro = Tablero.objects.create(nombre="Otro", slug="otro", ruta_interna="/otro/")
    with pytest.raises(IntegrityError), transaction.atomic():
        ConfiguracionTableroInterno.objects.create(codigo="otro", tablero=otro)


def test_registro_de_tableros_remotos():
    assert set(TABLEROS_REMOTOS) == {"celiaquia", "datacalle"}
    datacalle = TABLEROS_REMOTOS["datacalle"]
    assert datacalle.ruta == RUTA
    assert es_ruta_remota(datacalle, RUTA)
    assert not es_ruta_remota(datacalle, "")
    assert not es_ruta_remota(datacalle, "/celiaquia/tablero/")


@pytest.mark.django_db
def test_menu_de_datacalle_sigue_la_politica_activa():
    from dashboard.templatetags.dashboard_tags import tableros_para_sidebar

    usuario = User.objects.create_user(username="dc_menu")
    legacy = User.objects.create_superuser(username="dc_legacy", password="x")
    tablero, config = _tablero_datacalle()
    alias = Tablero.objects.create(
        nombre="Alias", slug="alias-datacalle", ruta_interna="https://x.org/datacalle/"
    )
    assert not tablero.usuario_puede_ver(usuario)
    assert not tablero.usuario_puede_ver(legacy)
    provincia = Provincia.objects.create(nombre="Misiones")
    ConcesionTablero.objects.create(
        usuario=usuario, tablero=tablero, tipo="provincia", provincia=provincia
    )
    assert tablero.usuario_puede_ver(usuario)
    request = RequestFactory().get("/")
    request.user = usuario
    assert [i["url"] for i in tableros_para_sidebar({"request": request})] == [RUTA]
    # Una ficha con otra ruta no hereda la política de DataCalle
    assert alias.usuario_puede_ver(legacy)
    config.activa = False
    config.save(update_fields=["activa"])
    assert tablero.usuario_puede_ver(legacy)


@pytest.mark.django_db
def test_sidebar_lee_las_politicas_remotas_en_una_consulta():
    from dashboard.templatetags.dashboard_tags import tableros_para_sidebar

    usuario = User.objects.create_superuser(username="dc_admin", password="x")
    _tablero_datacalle()
    celiaquia = Tablero.objects.create(
        nombre="Celiaquía", slug="celiaquia", ruta_interna="/celiaquia/tablero/"
    )
    ConfiguracionTableroInterno.objects.create(
        codigo="celiaquia", tablero=celiaquia, activa=True
    )
    for indice in range(5):
        Tablero.objects.create(nombre=f"T{indice}", slug=f"t-{indice}")
    request = RequestFactory().get("/")
    request.user = usuario
    with CaptureQueriesContext(connection) as queries:
        items = tableros_para_sidebar({"request": request})
    consultas = [
        q
        for q in queries.captured_queries
        if "dashboard_configuraciontablerointerno" in q["sql"].lower()
    ]
    assert len(consultas) <= 2
    # Superusuario sin concesiones: las dos políticas activas lo dejan afuera
    assert len(items) == 5


@pytest.mark.django_db
def test_asignaciones_de_datacalle_se_marcan_como_aplicadas():
    usuario = User.objects.create_user(username="dc_estado")
    tablero, config = _tablero_datacalle()
    provincia = Provincia.objects.create(nombre="Jujuy")
    concesion = ConcesionTablero.objects.create(
        usuario=usuario, tablero=tablero, tipo="provincia", provincia=provincia
    )

    (marcada,) = marcar_estado_concesiones([concesion], None)
    assert marcada.politica_aplicada is True
    assert marcada.entrada_embed_habilitada is False

    config.activa = False
    config.save(update_fields=["activa"])
    (marcada,) = marcar_estado_concesiones([concesion], None)
    assert marcada.politica_aplicada is False
