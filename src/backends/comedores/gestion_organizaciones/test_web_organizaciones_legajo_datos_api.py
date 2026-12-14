"""Legajo data blocks (proyectos y convenio, comedores) as sections of the legajo API (O05.01).

The section JSON must carry what the native partial renders, with the
native permission rules and no write path.
"""

from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.contrib.contenttypes.models import ContentType
from django.test import Client

from comedores.models import Comedor, Programas, Referente, TipoDeComedor
from duplas.models import Dupla
from gestion_organizaciones.models import (
    ConvenioProyecto,
    LineaProyecto,
    ProgramaOrganizacion,
)
from organizaciones.models import (
    Organizacion,
    ProyectoOrganizacion,
    RegionAbordajeComunitario,
    SubzonaAbordajeComunitario,
)

API = "/api/web/comedores/organizaciones/"
VIEW = "organizaciones.view_organizacion"

pytestmark = pytest.mark.django_db


def _usuario(nombre, *codes, **extra):
    usuario = get_user_model().objects.create_user(nombre, **extra)
    profile = usuario.profile
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.save()
    for code in codes:
        app, codename = code.split(".")
        if app == "auth":
            permiso = Permission.objects.get_or_create(
                content_type=ContentType.objects.get_for_model(Group),
                codename=codename,
                defaults={"name": codename},
            )[0]
        else:
            permiso = Permission.objects.get(
                content_type__app_label=app, codename=codename
            )
        usuario.user_permissions.add(permiso)
    return usuario


@pytest.fixture(name="web")
def web_fixture():
    client = Client()
    client.force_login(_usuario("datos_web", VIEW))
    return client


def _todas(valor):
    """Every JSON object with a ``kind`` in the page, in document order."""
    if isinstance(valor, dict):
        if "kind" in valor:
            yield valor
        for hijo in valor.values():
            yield from _todas(hijo)
    elif isinstance(valor, list):
        for hijo in valor:
            yield from _todas(hijo)


def _secciones(client, organizacion, kind):
    data = client.get(f"{API}{organizacion.pk}/").json()
    return data, [s for s in _todas(data["blocks"]) if s["kind"] == kind]


def test_card_without_program_carries_legacy_region_and_the_old_territoriales(web):
    region = RegionAbordajeComunitario.objects.create(nombre="Región Sintética")
    subzona = SubzonaAbordajeComunitario.objects.create(nombre="Subzona Uno")
    organizacion = Organizacion.objects.create(
        nombre="Con región", region_abordaje=region, subzona_abordaje=subzona
    )
    ana = _usuario("ana.t", first_name="Ana", last_name="Pérez")
    sin_nombre = _usuario("solo.usuario")
    organizacion.territoriales_abordaje_comunitario.add(ana, sin_nombre)

    data, (seccion,) = _secciones(web, organizacion, "proyectos_convenio")

    assert seccion["legacy_region"] == {
        "region": "Región Sintética",
        "subzona": "Subzona Uno",
    }
    assert seccion["territorials_sin_proyecto"] == [
        "solo.usuario",
        "Pérez, Ana (ana.t)",
    ]
    assert seccion["rows"] == [] and seccion["total"] == 0
    assert seccion["can_manage"] is True
    assert seccion["edit_url"] == (
        f"/organizaciones/editar/{organizacion.pk}#abordaje-card"
    )
    assert "region" not in {s["kind"] for s in _todas(data["blocks"])}


def test_card_legacy_region_with_only_a_subzona_and_without_data(web):
    sin_datos = Organizacion.objects.create(nombre="Sin región")
    sin_datos.territoriales_abordaje_comunitario.add(_usuario("t.solo"))
    solo_subzona = Organizacion.objects.create(
        nombre="Solo subzona",
        subzona_abordaje=SubzonaAbordajeComunitario.objects.create(nombre="Sub"),
    )

    _, (vacia,) = _secciones(web, sin_datos, "proyectos_convenio")
    _, (parcial,) = _secciones(web, solo_subzona, "proyectos_convenio")

    assert vacia["legacy_region"] is None
    assert vacia["territorials_sin_proyecto"] == ["t.solo"]
    assert parcial["legacy_region"] == {"region": "-", "subzona": "Sub"}


def test_card_of_a_dupla_technician_has_no_edit_link():
    organizacion = Organizacion.objects.create(
        nombre="Dupla región",
        region_abordaje=RegionAbordajeComunitario.objects.create(nombre="R"),
    )
    tecnico = _usuario("tecnico_region", "auth.role_tecnico_comedor")
    dupla = Dupla.objects.create(
        nombre="D", estado="Activo", abogado=_usuario("abogado_region")
    )
    dupla.tecnico.add(tecnico)
    Comedor.objects.create(nombre="C", organizacion=organizacion, dupla=dupla)
    cliente = Client()
    cliente.force_login(tecnico)

    _, (seccion,) = _secciones(cliente, organizacion, "proyectos_convenio")

    assert seccion["can_manage"] is False and seccion["edit_url"] is None


def test_native_page_preserves_legacy_region_without_project(web):
    organizacion = Organizacion.objects.create(
        nombre="Nativa región",
        region_abordaje=RegionAbordajeComunitario.objects.create(nombre="Reg Nat"),
    )
    web.get(f"{API}{organizacion.pk}/")

    html = web.get(f"/organizaciones/detalle/{organizacion.pk}").content.decode()

    assert "Región anterior de la organización:" in html
    assert "Reg Nat" in html
    assert "No hay proyectos activos." in html
    assert "Datos de Región" not in html
    assert "data-legajo-seccion" not in html


def test_card_without_program_lists_active_projects_with_region_and_no_convenio_link(
    web,
):
    organizacion = Organizacion.objects.create(nombre="Con proyectos")
    region = RegionAbordajeComunitario.objects.create(nombre="NOA")
    subzona = SubzonaAbordajeComunitario.objects.create(nombre="Salta", region=region)
    activo = ProyectoOrganizacion.objects.create(
        organizacion=organizacion,
        codigo="B-2",
        region_abordaje=region,
        subzona_abordaje=subzona,
    )
    ProyectoOrganizacion.objects.create(organizacion=organizacion, codigo="A-1")
    ProyectoOrganizacion.objects.create(
        organizacion=organizacion, codigo="Z-9", activo=False
    )
    activo.territoriales.add(_usuario("pt.uno", first_name="Uno", last_name="Territ"))

    _, secciones = _secciones(web, organizacion, "proyectos_convenio")

    (seccion,) = secciones
    assert (seccion["title"], seccion["color"], seccion["total"]) == (
        "Proyectos",
        "otro",
        2,
    )
    assert seccion["allows_convenio"] is False
    assert [r["project"]["code"] for r in seccion["rows"]] == ["A-1", "B-2"]
    assert [r["project"]["region"] for r in seccion["rows"]] == [None, "NOA"]
    assert [r["project"]["subzona"] for r in seccion["rows"]] == ["-", "Salta"]
    assert [r["project"]["territorials"] for r in seccion["rows"]] == [
        [],
        ["Territ, Uno (pt.uno)"],
    ]
    assert [r["convenio"] for r in seccion["rows"]] == [None, None]
    assert [r["summary"] for r in seccion["rows"]] == [None, None]
    assert [r["url"] for r in seccion["rows"]] == [None, None]
    assert seccion["legacy_region"] is None
    assert (
        seccion["edit_url"] == f"/organizaciones/editar/{organizacion.pk}#abordaje-card"
    )


def test_card_of_a_program_uses_its_title_color_convenio_and_lines(web):
    secos = Programas.objects.create(nombre="Abordaje comunitario - Línea Secos")
    organizacion = Organizacion.objects.create(nombre="Con Secos")
    ProgramaOrganizacion.objects.create(organizacion=organizacion, programa=secos)
    region = RegionAbordajeComunitario.objects.create(nombre="NEA")
    proyecto = ProyectoOrganizacion.objects.create(
        organizacion=organizacion, codigo="S-1", region_abordaje=region
    )
    LineaProyecto.objects.create(proyecto=proyecto, programa=secos)
    ConvenioProyecto.objects.create(
        proyecto=proyecto,
        numero="CV-9",
        fecha=date(2026, 1, 15),
        meses=12,
        monto_total=Decimal("100.00"),
        componente_alimentario=Decimal("100.00"),
        componente_gastos_generales=Decimal("0"),
        componente_siph=Decimal("0"),
        componente_gasto_bancario=Decimal("0"),
    )

    _, secciones = _secciones(web, organizacion, "proyectos_convenio")

    (seccion,) = secciones
    assert (
        seccion["title"] == "Proyectos y Convenio · Abordaje comunitario - Línea Secos"
    )
    assert seccion["color"] == "secos"
    assert seccion["allows_convenio"] is True
    assert seccion["is_tradicional"] is False
    (fila,) = seccion["rows"]
    assert fila["project"]["code"] == "S-1" and fila["project"]["region"] == "NEA"
    assert fila["convenio"]["number"] == "CV-9"
    assert fila["summary"]["coincide"] is True
    assert fila["url"] == f"/organizaciones/proyectos/{proyecto.pk}/convenio/"


def test_card_empty_and_without_management_permission():
    organizacion = Organizacion.objects.create(nombre="Dupla proyectos")
    tecnico = _usuario("tecnico_proy", "auth.role_tecnico_comedor")
    dupla = Dupla.objects.create(
        nombre="D", estado="Activo", abogado=_usuario("abogado_proy")
    )
    dupla.tecnico.add(tecnico)
    Comedor.objects.create(nombre="C", organizacion=organizacion, dupla=dupla)
    cliente = Client()
    cliente.force_login(tecnico)
    ProyectoOrganizacion.objects.create(
        organizacion=organizacion, codigo="P-1", activo=False
    )
    organizacion.territoriales_abordaje_comunitario.add(_usuario("t.proy"))

    _, secciones = _secciones(cliente, organizacion, "proyectos_convenio")

    (seccion,) = secciones
    assert seccion["rows"] == [] and seccion["total"] == 0
    assert seccion["can_manage"] is False and seccion["edit_url"] is None


def test_comedores_section_carries_the_native_cells_and_defaults(web):
    organizacion = Organizacion.objects.create(nombre="Con espacios")
    referente = Referente.objects.create(nombre="Ana", apellido="Pérez", celular="1155")
    completo = Comedor.objects.create(
        nombre="Comedor Completo",
        organizacion=organizacion,
        tipocomedor=TipoDeComedor.objects.create(nombre="Comedor"),
        codigo_de_proyecto="COD-7",
        calle="Mitre",
        numero=120,
        referente=referente,
        estado_validacion="Validado",
        es_caritas=True,
    )
    pelado = Comedor.objects.create(
        nombre="Comedor Pelado",
        organizacion=organizacion,
        estado_validacion="No Validado",
    )
    pendiente = Comedor.objects.create(nombre="Pendiente", organizacion=organizacion)

    data, secciones = _secciones(web, organizacion, "comedores")

    (seccion,) = secciones
    assert (seccion["title"], seccion["color"], seccion["total"]) == (
        "Comedores",
        "sin",
        3,
    )
    assert seccion["show_code"] is True and seccion["show_program"] is True
    filas = {r["name"]: r for r in seccion["rows"]}
    lleno = filas["Comedor Completo"]
    assert lleno["id"] == completo.pk and lleno["url"] == f"/comedores/{completo.pk}"
    assert (lleno["caritas"], lleno["type"], lleno["code"]) == (
        True,
        "Comedor",
        "COD-7",
    )
    assert (lleno["address"], lleno["referent"], lleno["validation"]) == (
        "Mitre 120",
        "Ana Pérez",
        "ok",
    )
    vacio = filas["Comedor Pelado"]
    assert (vacio["type"], vacio["code"], vacio["program"], vacio["address"]) == (
        "-",
        None,
        "-",
        "- S/N",
    )
    assert (vacio["province"], vacio["municipality"], vacio["locality"]) == ("-",) * 3
    assert (vacio["referent"], vacio["validation"]) == (None, "no")
    assert filas["Pendiente"]["validation"] == "pending"
    assert pelado.pk and pendiente.pk


def test_comedores_section_empty_has_no_rows(web):
    organizacion = Organizacion.objects.create(nombre="Sin espacios")

    data, secciones = _secciones(web, organizacion, "comedores")

    (seccion,) = secciones
    assert seccion["rows"] == [] and seccion["total"] == 0
