"""Fuerza de Trabajo (#2943): quién ve y gestiona los trabajadores de un CDI.

Regla única ``puede_ver_trabajadores_cdi`` (R1), ocultamiento en el legajo y su
API web (R2), bloqueo por URL (R3), reporte Excel (R4) y falla cerrada (R5).
Los grupos llevan los permisos de users/bootstrap/groups_seed.py.
"""

from io import BytesIO

import openpyxl
import pytest
from django.contrib.auth.models import Group, Permission, User
from django.test import Client
from django.urls import reverse

from centrodeinfancia.access import (
    acciones_gestion_trabajadores_cdi,
    puede_ver_trabajadores_cdi,
)
from centrodeinfancia.models import AccesoCDI, CentroDeInfancia, Trabajador
from centrodeinfancia.services_reportes import (
    COLUMNAS_TRABAJADORES,
    COLUMNAS_TRABAJADORES_REDUCIDO,
    filas_resumen,
    generar_reporte_cdi_xlsx,
)
from core.constants import UserGroups
from core.models import Provincia
from users.bootstrap.groups_seed import permission_codes_for_bootstrap_group
from users.models import Profile, ProfileTerritorialScope

pytestmark = pytest.mark.django_db

TRABAJADOR = UserGroups.CDI_TRABAJADOR
REFERENTE = UserGroups.CDI_REFERENTE_CENTRO
VEN_TODOS = (
    UserGroups.SIMEPI_ADMINISTRADOR,
    UserGroups.SIMEPI_EQUIPO_NACIONAL,
    UserGroups.SIMEPI_AUDITORIA,
    UserGroups.SIMEPI_EGP,
    UserGroups.SIMEPI_ANALISTA_DATOS,
)
ANALISTA = UserGroups.SIMEPI_ANALISTA_DATOS
PERMISOS_GESTION_TRABAJADOR = (
    "add_trabajador",
    "change_trabajador",
    "delete_trabajador",
)


def _grupo_sembrado(nombre):
    grupo, _ = Group.objects.get_or_create(name=nombre)
    for code in permission_codes_for_bootstrap_group(nombre):
        app, codename = code.split(".", 1)
        permiso = Permission.objects.filter(
            content_type__app_label=app, codename=codename
        ).first()
        if permiso:
            grupo.permissions.add(permiso)
    return grupo


def _usuario(username, *grupos, superuser=False, provincia=None):
    user = User.objects.create_user(username=username, is_superuser=superuser)
    for nombre in grupos:
        user.groups.add(_grupo_sembrado(nombre))
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    if provincia is not None:
        profile.es_usuario_provincial = True
        profile.provincia = provincia
        ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    profile.save()
    return User.objects.get(pk=user.pk)


def _legajo(centro, user, funcion, subcomponente="cdi", apellido="Legajo"):
    return Trabajador.objects.create(
        centro=centro,
        usuario=user,
        nombre=user.username,
        apellido=apellido,
        subcomponente=subcomponente,
        funcion_cdi=funcion,
    )


def _trabajador_cdi(username, centro, funcion, **kwargs):
    user = _usuario(username, TRABAJADOR)
    _legajo(centro, user, funcion, **kwargs)
    return user


def _cliente(user):
    client = Client()
    client.force_login(user)
    return client


def _analista_con_permisos_heredados(username):
    """Analista de datos como queda en los ambientes existentes.

    ``create_groups`` no quita permisos: el grupo conserva alta, edición y baja
    de trabajadores que tenía antes de #2943.
    """
    user = _usuario(username, ANALISTA)
    grupo = Group.objects.get(name=ANALISTA)
    grupo.permissions.add(
        *Permission.objects.filter(
            content_type__app_label="centrodeinfancia",
            codename__in=PERMISOS_GESTION_TRABAJADOR,
        )
    )
    return User.objects.get(pk=user.pk)


@pytest.fixture(name="datos")
def datos_fixture():
    provincia = Provincia.objects.create(nombre="Neuquén")
    a = CentroDeInfancia.objects.create(nombre="CDI A", provincia=provincia)
    b = CentroDeInfancia.objects.create(nombre="CDI B", provincia=provincia)
    trabajador_a = Trabajador.objects.create(
        centro=a, nombre="Ana", apellido="Sala", subcomponente="cdi"
    )
    trabajador_b = Trabajador.objects.create(
        centro=b, nombre="Beto", apellido="Cocina", subcomponente="cdi"
    )
    return {
        "provincia": provincia,
        "a": a,
        "b": b,
        "trabajador_a": trabajador_a,
        "trabajador_b": trabajador_b,
    }


# R1 / R5 — regla única por CDI


@pytest.mark.parametrize("grupo", VEN_TODOS)
def test_simepi_del_pedido_ve_los_trabajadores(datos, grupo):
    provincia = datos["provincia"] if grupo == UserGroups.SIMEPI_EGP else None
    user = _usuario(f"r1-{grupo}", grupo, provincia=provincia)

    assert puede_ver_trabajadores_cdi(user, datos["a"])


def test_superusuario_ve_los_trabajadores(datos):
    assert puede_ver_trabajadores_cdi(_usuario("r1-super", superuser=True), datos["a"])


def test_analista_de_datos_ve_pero_es_solo_lectura(datos):
    analista = _usuario("r1-analista", ANALISTA)
    analista_y_admin = _usuario(
        "r1-analista-admin", ANALISTA, UserGroups.SIMEPI_ADMINISTRADOR
    )

    assert puede_ver_trabajadores_cdi(analista, datos["a"])
    assert acciones_gestion_trabajadores_cdi(analista, datos["a"]) == set()
    assert acciones_gestion_trabajadores_cdi(analista_y_admin, datos["a"]) == {
        "add",
        "change",
        "delete",
    }
    superusuario = _usuario("r1-solo-super", superuser=True)
    assert acciones_gestion_trabajadores_cdi(superusuario, datos["a"]) == {
        "add",
        "change",
        "delete",
    }


def test_referente_solo_con_acceso_activo_a_ese_cdi(datos):
    activo = _usuario("r1-ref-activo", REFERENTE)
    AccesoCDI.objects.create(user=activo, centro=datos["a"])
    suspendido = _usuario("r1-ref-suspendido", REFERENTE)
    AccesoCDI.objects.create(
        user=suspendido, centro=datos["a"], estado=AccesoCDI.Estado.SUSPENDIDO
    )

    assert puede_ver_trabajadores_cdi(activo, datos["a"])
    assert not puede_ver_trabajadores_cdi(activo, datos["b"])
    assert not puede_ver_trabajadores_cdi(suspendido, datos["a"])


@pytest.mark.parametrize("funcion", ["director_coordinador", "administrativo"])
def test_trabajador_director_o_administrativo_ve_su_cdi(datos, funcion):
    user = _trabajador_cdi(f"r1-{funcion}", datos["a"], funcion)

    assert puede_ver_trabajadores_cdi(user, datos["a"])
    assert not puede_ver_trabajadores_cdi(user, datos["b"])


def test_la_funcion_se_evalua_por_centro(datos):
    # Director en A, docente en B: ve A y no B.
    user = _trabajador_cdi("r1-por-centro", datos["a"], "director_coordinador")
    _legajo(datos["b"], user, "educador_docente_sala")

    assert puede_ver_trabajadores_cdi(user, datos["a"])
    assert not puede_ver_trabajadores_cdi(user, datos["b"])


@pytest.mark.parametrize(
    ("funcion", "subcomponente"),
    [
        ("educador_docente_sala", "cdi"),
        ("seguridad", "cdi"),
        (None, "cdi"),
        ("director_coordinador", "egp"),
    ],
)
def test_falla_cerrada_para_el_resto_de_los_trabajadores(datos, funcion, subcomponente):
    user = _trabajador_cdi(
        f"r5-{funcion}-{subcomponente}",
        datos["a"],
        funcion,
        subcomponente=subcomponente,
    )

    assert not puede_ver_trabajadores_cdi(user, datos["a"])


def test_trabajador_sin_legajo_vinculado_no_ve(datos):
    assert not puede_ver_trabajadores_cdi(
        _usuario("r5-sin-legajo", TRABAJADOR), datos["a"]
    )


def test_legajo_director_sin_el_grupo_no_alcanza(datos):
    user = _usuario("r5-sin-grupo")
    _legajo(datos["a"], user, "director_coordinador")

    assert not puede_ver_trabajadores_cdi(user, datos["a"])


# R2 — legajo nativo y API web


def test_legajo_oculta_contador_y_tarjeta_sin_la_regla(datos):
    url = reverse("centrodeinfancia_detalle", args=[datos["a"].pk])
    docente = _cliente(
        _trabajador_cdi("r2-docente", datos["a"], "educador_docente_sala")
    )
    director = _cliente(
        _trabajador_cdi("r2-director", datos["a"], "director_coordinador")
    )

    oculto = docente.get(url)
    visible = director.get(url)

    assert oculto.status_code == visible.status_code == 200
    assert 'id="tablaTrabajadores"' not in oculto.content.decode()
    assert "<span>Trabajadores</span>" not in oculto.content.decode()
    assert 'id="tablaTrabajadores"' in visible.content.decode()
    assert "Sala, Ana" in visible.content.decode()
    # El director carga, edita y da de baja (matriz 4.1).
    assert (
        reverse("centrodeinfancia_trabajador_crear", args=[datos["a"].pk])
        in visible.content.decode()
    )
    assert 'data-bs-target="#modalEliminarTrabajador"' in visible.content.decode()


def test_legajo_del_analista_muestra_la_tarjeta_sin_botones(datos):
    url = reverse("centrodeinfancia_detalle", args=[datos["a"].pk])
    analista = _cliente(_analista_con_permisos_heredados("r2-analista"))

    respuesta = analista.get(url)
    contenido = respuesta.content.decode()

    assert respuesta.status_code == 200
    assert 'id="tablaTrabajadores"' in contenido
    assert "Sala, Ana" in contenido
    assert (
        reverse("centrodeinfancia_trabajador_crear", args=[datos["a"].pk])
        not in contenido
    )
    assert 'data-bs-target="#modalEliminarTrabajador"' not in contenido


def test_api_web_del_legajo_manda_null_sin_la_regla(datos):
    url = f"/api/web/cdi/centros/{datos['a'].pk}/"
    docente = _cliente(
        _trabajador_cdi("r2-api-docente", datos["a"], "educador_docente_sala")
    )
    auditor = _cliente(_usuario("r2-api-auditor", UserGroups.SIMEPI_AUDITORIA))

    oculto = docente.get(url).json()
    visible = auditor.get(url).json()

    assert oculto["hero"]["trabajadores"] is None
    assert oculto["trabajadores"] is None
    # El docente es un trabajador más del CDI A: Ana y su propio legajo.
    assert visible["hero"]["trabajadores"] == 2
    assert "Sala, Ana" in [fila["nombre"] for fila in visible["trabajadores"]["filas"]]


def test_api_web_del_legajo_del_analista_sin_acciones(datos):
    url = f"/api/web/cdi/centros/{datos['a'].pk}/"
    analista = _cliente(_analista_con_permisos_heredados("r2-api-analista"))

    tarjeta = analista.get(url).json()["trabajadores"]

    assert tarjeta["crear_url"] is None
    assert [fila["nombre"] for fila in tarjeta["filas"]] == ["Sala, Ana"]
    assert all(
        fila["editar"] is None and fila["eliminar"] is None for fila in tarjeta["filas"]
    )


def test_alcance_de_lectura_no_amplia_acciones_en_la_tarjeta(datos):
    user = _analista_con_permisos_heredados("r2-analista-director")
    user.groups.add(_grupo_sembrado(TRABAJADOR))
    _legajo(datos["a"], user, "director_coordinador")
    cliente = _cliente(user)

    def tarjeta(centro):
        return cliente.get(f"/api/web/cdi/centros/{centro.pk}/").json()["trabajadores"]

    propia = tarjeta(datos["a"])
    assert propia["crear_url"]
    assert all(fila["editar"] and fila["eliminar"] for fila in propia["filas"])

    ajena = tarjeta(datos["b"])
    assert [fila["nombre"] for fila in ajena["filas"]] == ["Cocina, Beto"]
    assert ajena["crear_url"] is None
    assert all(not fila["editar"] and not fila["eliminar"] for fila in ajena["filas"])


def test_analista_no_combina_acciones_entre_roles_locales(datos):
    user = _analista_con_permisos_heredados("analista-referente-trabajador")
    referente = _grupo_sembrado(REFERENTE)
    trabajador = _grupo_sembrado(TRABAJADOR)
    user.groups.add(referente, trabajador)
    # Limitar los permisos después de asociar grupos: la señal los resincroniza.
    referente.permissions.set(
        Permission.objects.filter(
            content_type__app_label="centrodeinfancia", codename="add_trabajador"
        )
    )
    trabajador.permissions.set(
        Permission.objects.filter(
            content_type__app_label="centrodeinfancia", codename="change_trabajador"
        )
    )
    acceso = AccesoCDI.objects.create(user=user, centro=datos["a"])
    _legajo(datos["b"], user, "administrativo")

    assert acciones_gestion_trabajadores_cdi(user, datos["a"]) == {"add"}
    assert acciones_gestion_trabajadores_cdi(user, datos["b"]) == {"change"}

    acceso.estado = AccesoCDI.Estado.SUSPENDIDO
    acceso.save()
    assert puede_ver_trabajadores_cdi(user, datos["a"])
    assert acciones_gestion_trabajadores_cdi(user, datos["a"]) == set()
    assert acciones_gestion_trabajadores_cdi(user, datos["b"]) == {"change"}


def test_analista_egp_gestiona_solo_en_su_alcance_territorial(datos):
    user = _usuario(
        "analista-egp", ANALISTA, UserGroups.SIMEPI_EGP, provincia=datos["provincia"]
    )
    otro = CentroDeInfancia.objects.create(
        nombre="Otro CDI", provincia=Provincia.objects.create(nombre="Chubut")
    )

    assert acciones_gestion_trabajadores_cdi(user, datos["a"]) == {
        "add",
        "change",
        "delete",
    }
    assert acciones_gestion_trabajadores_cdi(user, otro) == set()


def test_analista_docente_no_recibe_acciones_de_gestion(datos):
    user = _analista_con_permisos_heredados("analista-docente")
    user.groups.add(_grupo_sembrado(TRABAJADOR))
    _legajo(datos["a"], user, "educador_docente_sala")

    assert acciones_gestion_trabajadores_cdi(user, datos["a"]) == set()


def test_formularios_no_ofrecen_gestion_en_un_cdi_de_solo_lectura(datos):
    user = _analista_con_permisos_heredados("analista-director-formularios")
    user.groups.add(_grupo_sembrado(TRABAJADOR))
    _legajo(datos["a"], user, "director_coordinador")
    cliente = _cliente(user)
    centro = datos["b"]
    trabajador = datos["trabajador_b"]
    rutas = (
        ("crear", [centro.pk]),
        ("editar", [centro.pk, trabajador.pk]),
    )
    for accion, args in rutas:
        assert (
            cliente.get(
                reverse(f"centrodeinfancia_trabajador_{accion}", args=args)
            ).status_code
            == 403
        )
        assert (
            cliente.get(
                reverse(f"centrodeinfancia_web_trabajador_{accion}", args=args)
            ).status_code
            == 403
        )

    assert (
        cliente.get(
            reverse(
                "centrodeinfancia_trabajador_eliminar", args=[centro.pk, trabajador.pk]
            )
        ).status_code
        == 403
    )
    assert (
        cliente.get(
            reverse("centrodeinfancia_trabajador_ver", args=[centro.pk, trabajador.pk])
        ).status_code
        == 200
    )


# R3 — bloqueo por URL


def _urls(datos):
    pk, t = datos["a"].pk, datos["trabajador_a"].pk
    return {
        "ver": reverse("centrodeinfancia_trabajador_ver", args=[pk, t]),
        "crear": reverse("centrodeinfancia_trabajador_crear", args=[pk]),
        "editar": reverse("centrodeinfancia_trabajador_editar", args=[pk, t]),
    }


def test_sin_la_regla_ficha_alta_y_edicion_responden_404(datos):
    # El docente tiene view/add/change_trabajador por su grupo, pero no la función.
    docente = _cliente(
        _trabajador_cdi("r3-docente", datos["a"], "educador_docente_sala")
    )

    for nombre, url in _urls(datos).items():
        assert docente.get(url).status_code == 404, nombre


def test_analista_abre_la_ficha_pero_no_carga_edita_ni_da_de_baja(datos):
    # Con los permisos que el grupo conserva en los ambientes existentes.
    analista = _cliente(_analista_con_permisos_heredados("r3-analista"))
    urls = _urls(datos)
    pk, t = datos["a"].pk, datos["trabajador_a"].pk
    baja = reverse("centrodeinfancia_trabajador_eliminar", args=[pk, t])
    baja_web = f"/api/web/cdi/centros/{pk}/trabajadores/{t}/eliminar/"

    ficha = analista.get(urls["ver"])

    assert ficha.status_code == 200
    assert ficha.context["puede_editar_trabajadores"] is False
    assert ficha.context["puede_eliminar_trabajadores"] is False
    assert analista.get(urls["crear"]).status_code == 403
    assert analista.get(urls["editar"]).status_code == 403
    assert analista.post(urls["editar"], {"nombre": "Otro"}).status_code == 403
    assert analista.post(baja).status_code == 403
    assert analista.post(baja_web).status_code == 403
    datos["trabajador_a"].refresh_from_db()
    assert datos["trabajador_a"].nombre == "Ana"
    assert datos["trabajador_a"].deleted_at is None


def test_director_abre_ficha_alta_y_edicion_de_su_cdi(datos):
    director = _cliente(
        _trabajador_cdi("r3-director", datos["a"], "director_coordinador")
    )

    for nombre, url in _urls(datos).items():
        assert director.get(url).status_code == 200, nombre
    otro_cdi = reverse(
        "centrodeinfancia_trabajador_ver",
        args=[datos["b"].pk, datos["trabajador_b"].pk],
    )
    assert director.get(otro_cdi).status_code == 404


def test_director_en_un_cdi_no_opera_trabajadores_del_otro_donde_no_lo_es(datos):
    # Director en A y docente en B: B está en su alcance, pero no en la regla.
    user = _trabajador_cdi("r3-mixto", datos["a"], "director_coordinador")
    _legajo(datos["b"], user, "educador_docente_sala")
    cliente = _cliente(user)
    pk, t = datos["b"].pk, datos["trabajador_b"].pk
    urls_b = {
        "ver": reverse("centrodeinfancia_trabajador_ver", args=[pk, t]),
        "crear": reverse("centrodeinfancia_trabajador_crear", args=[pk]),
        "editar": reverse("centrodeinfancia_trabajador_editar", args=[pk, t]),
    }

    for nombre, url in urls_b.items():
        assert cliente.get(url).status_code == 404, nombre
    assert cliente.post(urls_b["editar"], {"nombre": "Otro"}).status_code == 404
    assert cliente.post(urls_b["crear"], {"nombre": "Nuevo"}).status_code == 404
    datos["trabajador_b"].refresh_from_db()
    assert datos["trabajador_b"].nombre == "Beto"
    assert not Trabajador.objects.filter(nombre="Nuevo").exists()


@pytest.mark.parametrize("funcion", ["director_coordinador", "administrativo"])
def test_director_y_administrativo_dan_de_baja_en_su_cdi(datos, funcion):
    cliente = _cliente(_trabajador_cdi(f"r3-baja-{funcion}", datos["a"], funcion))
    baja_propia = reverse(
        "centrodeinfancia_trabajador_eliminar",
        args=[datos["a"].pk, datos["trabajador_a"].pk],
    )
    baja_ajena = reverse(
        "centrodeinfancia_trabajador_eliminar",
        args=[datos["b"].pk, datos["trabajador_b"].pk],
    )

    respuesta = cliente.post(baja_propia)

    assert respuesta.status_code == 302
    assert not Trabajador.objects.filter(pk=datos["trabajador_a"].pk).exists()
    assert (
        Trabajador.all_objects.get(pk=datos["trabajador_a"].pk).deleted_at is not None
    )
    assert cliente.post(baja_ajena).status_code == 404
    assert Trabajador.objects.filter(pk=datos["trabajador_b"].pk).exists()


def test_docente_no_da_de_baja(datos):
    docente = _cliente(
        _trabajador_cdi("r3-docente-baja", datos["a"], "educador_docente_sala")
    )
    url = reverse(
        "centrodeinfancia_trabajador_eliminar",
        args=[datos["a"].pk, datos["trabajador_a"].pk],
    )

    assert docente.post(url).status_code == 404
    assert Trabajador.objects.filter(pk=datos["trabajador_a"].pk).exists()


# R4 — reporte Excel


def _hojas(contenido):
    libro = openpyxl.load_workbook(BytesIO(contenido))
    return {
        hoja.title: [list(fila) for fila in hoja.iter_rows(values_only=True)]
        for hoja in libro.worksheets
    }


def test_analista_descarga_la_hoja_trabajadores_con_datos(datos):
    analista = _usuario("r4-analista", ANALISTA)

    respuesta = _cliente(analista).get(reverse("centrodeinfancia_reportes_descargar"))
    hojas = _hojas(respuesta.content)

    assert respuesta.status_code == 200
    # Analista descarga la variante reducida: encabezados + Ana y Beto.
    assert hojas["Trabajadores"][0] == list(COLUMNAS_TRABAJADORES_REDUCIDO)
    assert len(hojas["Trabajadores"]) == 3
    assert ("Totales", "Trabajadores", 2) in [
        tuple(fila) for fila in filas_resumen(analista)
    ]


def test_sin_la_regla_la_hoja_trabajadores_sale_vacia(datos):
    docente = _trabajador_cdi("r4-docente", datos["a"], "educador_docente_sala")

    hojas = _hojas(generar_reporte_cdi_xlsx(docente))

    assert hojas["Trabajadores"] == [list(COLUMNAS_TRABAJADORES)]
    detalles = [fila[1] for fila in hojas["Resumen"][1:]]
    assert "Trabajadores" not in detalles
    assert "CDI sin trabajadores" not in detalles


def test_auditoria_sigue_viendo_trabajadores_en_el_reporte(datos):
    auditor = _usuario("r4-auditor", UserGroups.SIMEPI_AUDITORIA)

    hojas = _hojas(generar_reporte_cdi_xlsx(auditor))

    assert len(hojas["Trabajadores"]) == 3
    assert ("Totales", "Trabajadores", 2) in [
        tuple(fila) for fila in filas_resumen(auditor)
    ]


# Semilla de grupos (matriz 4.1)


def test_semilla_de_permisos_de_trabajador():
    trabajador = permission_codes_for_bootstrap_group(TRABAJADOR)
    analista = permission_codes_for_bootstrap_group(ANALISTA)

    assert {
        "centrodeinfancia.view_trabajador",
        "centrodeinfancia.add_trabajador",
        "centrodeinfancia.change_trabajador",
        "centrodeinfancia.delete_trabajador",
    } <= set(trabajador)
    assert [code for code in analista if code.endswith("_trabajador")] == [
        "centrodeinfancia.view_trabajador"
    ]
