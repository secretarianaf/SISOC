"""Administración de tableros más clara (#2912): catálogo, qué ve cada persona,
editar y quitar por tablero, barra de páginas y ayuda guiada."""

import json

import pytest
from auditlog.models import LogEntry
from django.contrib.auth.models import Group, User
from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from django.test import Client, RequestFactory
from django.urls import reverse

from core.models import Provincia
from dashboard.models import (
    AudienciaTableros,
    ConcesionTablero,
    ConfiguracionTableroInterno,
    Tablero,
)
from dashboard.paginado import paginar
from dashboard.services.administracion import resumen_catalogo
from dashboard.services.guia_administracion import PASOS, pasos_guia

pytestmark = pytest.mark.django_db


@pytest.fixture
def cliente_datos():
    call_command("create_groups", verbosity=0)
    actor = User.objects.create_user(username="datos")
    actor.groups.add(Group.objects.get(name="Equipo de Datos"))
    cliente = Client()
    cliente.force_login(actor)
    return cliente, actor


@pytest.fixture
def progresar():
    tablero = Tablero.objects.create(
        nombre="Progresar",
        slug="progresar",
        ruta_interna="/dashboard/progresar-curso-obligatorio/",
        grupo_menu="Becas",
    )
    ConfiguracionTableroInterno.objects.create(
        codigo="progresar_curso", tablero=tablero, activa=True
    )
    return tablero


def _guia(html):
    """Pasos de la ayuda guiada que llegan a la página por json_script."""
    bloque = html.split('id="adm-guia-pasos"', 1)[1].split(">", 1)[1]
    return json.loads(bloque.split("</script>", 1)[0])


# ---------------------------------------------------------------- A · catálogo


def test_catalogo_cuenta_personas_sin_repetir_y_agrupa_como_el_menu(
    cliente_datos, progresar
):
    cliente, _ = cliente_datos
    oculto = Tablero.objects.create(
        nombre="Oculto", slug="oculto", url="https://example.com/a", visible_menu=False
    )
    vacio = Tablero.objects.create(nombre="Vacío", slug="vacio")
    ana = User.objects.create_user(username="ana")
    beto = User.objects.create_user(username="beto")
    audiencia = AudienciaTableros.objects.create(nombre="Región")
    audiencia.agregar_miembro(ana)
    audiencia.agregar_miembro(beto)
    ConcesionTablero.objects.create(usuario=ana, tablero=progresar, tipo="nacional")
    ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=progresar, tipo="nacional"
    )
    ConcesionTablero.objects.create(usuario=beto, tablero=oculto, tipo="nacional")

    filas, totales = resumen_catalogo()
    por_nombre = {f.tablero.nombre: f for f in filas}
    assert (por_nombre["Progresar"].personas, por_nombre["Progresar"].audiencias) == (
        2,
        1,
    )
    assert por_nombre["Progresar"].uso.codigo == "filtra"
    assert por_nombre["Oculto"].uso.codigo == "entrada"
    assert por_nombre["Vacío"].uso.codigo == "sin-url"
    assert totales == {
        "personas": 2,
        "audiencias": 1,
        "tableros": 3,
        "sin_url": 1,
        "ocultos": 1,
    }

    html = cliente.get(reverse("dashboard_administracion_datos")).content.decode()
    assert 'data-uso="filtra"' in html
    assert "Becas" in html and "Enlaces directos del menú" in html
    assert html.count('class="adm-grupo"') == 2
    assert "sin-accesos" in html.split(f'data-tablero="{vacio.pk}"', 1)[1][:600]
    # "Nadie" también lleva a la ficha del tablero, para dar el primer acceso
    fila_vacia = html.split(f'data-tablero="{vacio.pk}"', 1)[1].split("</tr>", 1)[0]
    assert reverse("dashboard_accesos_tablero", args=[vacio.pk]) in fila_vacia
    assert ">Nadie</a>" in fila_vacia
    assert 'aria-label="Nadie tiene acceso a Vacío: gestionar accesos"' in fila_vacia


def test_catalogo_guarda_y_avisa(cliente_datos, progresar):
    cliente, _ = cliente_datos
    respuesta = cliente.post(
        reverse("dashboard_administracion_datos"),
        {"tablero": progresar.pk, "nombre": "Progresar nuevo", "activo": "on"},
        follow=True,
    )
    assert respuesta.status_code == 200
    progresar.refresh_from_db()
    assert (progresar.nombre, progresar.visible_menu) == ("Progresar nuevo", False)
    mensajes = [str(m) for m in respuesta.context["messages"]]
    assert mensajes == ["Se guardaron los cambios de Progresar nuevo."]


# ---------------------------------------------------------------- C · personas


def test_personas_busca_por_nombre_apellido_y_email(cliente_datos, progresar):
    cliente, _ = cliente_datos
    User.objects.create_user(
        username="u1", first_name="Ana", last_name="Gómez", email="ana@example.test"
    )
    User.objects.create_user(username="u2", first_name="Ana", last_name="Pérez")
    con_acceso = User.objects.create_user(username="u3", email="tercero@example.test")
    ConcesionTablero.objects.create(
        usuario=con_acceso, tablero=progresar, tipo="nacional"
    )
    url = reverse("dashboard_buscar_usuarios_datos")

    def nombres(**filtros):
        return [u.username for u in cliente.get(url, filtros).context["pagina"]]

    assert nombres(q="ana gómez") == ["u1"]
    assert nombres(q="ana") == ["u1", "u2"]
    assert nombres(q="tercero@") == ["u3"]
    assert nombres(q="u", tablero=progresar.pk) == ["u3"]
    assert nombres(q="u", situacion="sin") == ["u1", "u2"]
    assert nombres(q="u", situacion="con") == ["u3"]
    html = cliente.get(url, {"q": "ana"}).content.decode()
    assert 'aria-label="Páginas de usuarios"' in html


# ---------------------------------------------------------------- D · una persona


def test_persona_une_lo_propio_y_lo_de_sus_audiencias(cliente_datos, progresar):
    cliente, _ = cliente_datos
    persona = User.objects.create_user(username="destino")
    salta = Provincia.objects.create(nombre="Salta")
    jujuy = Provincia.objects.create(nombre="Jujuy")
    audiencia = AudienciaTableros.objects.create(nombre="NOA")
    audiencia.agregar_miembro(persona)
    ConcesionTablero.objects.create(
        usuario=persona, tablero=progresar, tipo="provincia", provincia=salta
    )
    ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=progresar, tipo="provincia", provincia=jujuy
    )
    url = reverse("dashboard_asignaciones_usuario", args=[persona.pk])
    respuesta = cliente.get(url)
    [fila] = respuesta.context["filas"]
    assert fila.ve == "Jujuy, Salta"
    assert fila.propias.alcance == "Salta"
    assert [(o.audiencia.nombre, o.alcance) for o in fila.audiencias] == [
        ("NOA", "Jujuy")
    ]
    assert fila.edicion == {"nacional": False, "provincias": "Salta", "cdis": ""}
    assert "Además lo ve por NOA (Jujuy)" in fila.nota_audiencias
    html = respuesta.content.decode()
    assert 'id="editar-acceso"' in html
    assert "Mostrando 1 de 1 tablero" in html

    persona.is_active = False
    persona.save(update_fields=["is_active"])
    [fila] = cliente.get(url).context["filas"]
    assert (fila.ve, fila.apagado) == ("No ve nada (usuario inactivo)", True)


def test_editar_deja_exactamente_lo_pedido_y_queda_auditado(cliente_datos, progresar):
    cliente, actor = cliente_datos
    persona = User.objects.create_user(username="destino")
    salta = Provincia.objects.create(nombre="Salta")
    jujuy = Provincia.objects.create(nombre="Jujuy")
    audiencia = AudienciaTableros.objects.create(nombre="NOA")
    de_audiencia = ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=progresar, tipo="nacional"
    )
    vieja = ConcesionTablero.objects.create(
        usuario=persona, tablero=progresar, tipo="nacional"
    )
    url = reverse("dashboard_asignaciones_usuario", args=[persona.pk])

    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "tablero": progresar.pk,
            "tipos": ["provincia"],
            "provincias": [salta.pk, jujuy.pk],
        },
        follow=True,
    )
    assert respuesta.status_code == 200
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se actualizó el acceso a Progresar: 2 asignaciones nuevas y 1 quitada."
    ]
    propias = ConcesionTablero.objects.filter(usuario=persona, tablero=progresar)
    assert sorted(propias.values_list("provincia__nombre", flat=True)) == [
        "Jujuy",
        "Salta",
    ]
    assert ConcesionTablero.objects.filter(pk=de_audiencia.pk).exists()
    tipo = ContentType.objects.get_for_model(ConcesionTablero)
    assert LogEntry.objects.filter(
        content_type=tipo, object_pk=str(vieja.pk), action=LogEntry.Action.DELETE
    ).exists()
    assert (
        LogEntry.objects.filter(
            content_type=tipo, actor=actor, action=LogEntry.Action.CREATE
        ).count()
        == 2
    )

    # Repetir lo mismo no cambia nada
    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "tablero": progresar.pk,
            "tipos": ["provincia"],
            "provincias": [salta.pk, jujuy.pk],
        },
        follow=True,
    )
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Sin cambios en Progresar."
    ]


def test_editar_cambia_solo_lo_que_se_toco(cliente_datos, progresar):
    """Con provincias y CDI en un tablero hay un solo lápiz; si se cambia una provincia,
    el CDI queda igual (llega sin cambios y no se toca)."""
    cliente, actor = cliente_datos
    persona = User.objects.create_user(username="destino")
    salta = Provincia.objects.create(nombre="Salta")
    jujuy = Provincia.objects.create(nombre="Jujuy")
    ConcesionTablero.objects.create(
        usuario=persona, tablero=progresar, tipo="provincia", provincia=salta
    )
    cdi = ConcesionTablero.objects.create(
        usuario=persona, tablero=progresar, tipo="cdi", cdi_id=12
    )
    url = reverse("dashboard_asignaciones_usuario", args=[persona.pk])
    respuesta = cliente.get(url)
    [fila] = respuesta.context["filas"]
    assert fila.edicion == {"nacional": False, "provincias": "Salta", "cdis": "12"}
    assert respuesta.content.decode().count('data-bs-target="#editar-acceso"') == 1

    # El CDI 12 no existe como centro: no se vuelve a validar porque ya lo tenía
    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "tablero": progresar.pk,
            "tipos": ["provincia", "cdi"],
            "provincias": [salta.pk, jujuy.pk],
            "cdis": ["12"],
        },
        follow=True,
    )
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se actualizó el acceso a Progresar: 1 asignación nueva."
    ]
    propias = ConcesionTablero.objects.filter(usuario=persona, tablero=progresar)
    assert sorted(propias.values_list("tipo", "provincia__nombre", "cdi_id")) == [
        ("cdi", None, 12),
        ("provincia", "Jujuy", None),
        ("provincia", "Salta", None),
    ]
    assert ConcesionTablero.objects.filter(pk=cdi.pk).exists()
    tipo = ContentType.objects.get_for_model(ConcesionTablero)
    assert not LogEntry.objects.filter(
        content_type=tipo, object_pk=str(cdi.pk), action=LogEntry.Action.DELETE
    ).exists()
    assert (
        LogEntry.objects.filter(
            content_type=tipo, actor=actor, action=LogEntry.Action.CREATE
        ).count()
        == 1
    )

    # Destildar "Algunos CDI" sí lo quita, sin tocar las provincias
    cliente.post(
        url,
        {
            "accion": "editar",
            "tablero": progresar.pk,
            "tipos": ["provincia"],
            "provincias": [salta.pk, jujuy.pk],
        },
    )
    assert sorted(propias.values_list("tipo", flat=True)) == ["provincia", "provincia"]


def test_editar_sin_datos_no_borra_nada_salvo_que_se_confirme(cliente_datos, progresar):
    """Un pedido incompleto (por ejemplo, de una página vieja) nunca borra todo."""
    cliente, _ = cliente_datos
    persona = User.objects.create_user(username="destino")
    ConcesionTablero.objects.create(usuario=persona, tablero=progresar, tipo="nacional")
    url = reverse("dashboard_asignaciones_usuario", args=[persona.pk])
    datos = {"accion": "editar", "tablero": progresar.pk, "tipo": "provincia"}
    rechazo = cliente.post(url, datos)
    assert rechazo.status_code == 400
    assert rechazo.context["error_operacion"] == (
        "No llegó qué dejar marcado: no se cambió nada. Recargue la página."
    )
    assert ConcesionTablero.objects.filter(usuario=persona).count() == 1
    respuesta = cliente.post(url, {**datos, "quitar_todo": "1"}, follow=True)
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se actualizó el acceso a Progresar: 1 quitada."
    ]
    assert not ConcesionTablero.objects.filter(usuario=persona).exists()


def test_editar_rechaza_mezclas_y_no_cambia_nada(cliente_datos, progresar):
    cliente, _ = cliente_datos
    persona = User.objects.create_user(username="destino")
    salta = Provincia.objects.create(nombre="Salta")
    ConcesionTablero.objects.create(usuario=persona, tablero=progresar, tipo="nacional")
    url = reverse("dashboard_asignaciones_usuario", args=[persona.pk])
    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "tablero": progresar.pk,
            "tipos": ["nacional"],
            "provincias": [salta.pk],
        },
    )
    assert respuesta.status_code == 400
    assert respuesta.context["error_operacion"] == (
        "Marque Algunas provincias para elegirlas."
    )
    assert list(
        ConcesionTablero.objects.filter(usuario=persona).values_list("tipo", flat=True)
    ) == ["nacional"]
    assert cliente.post(url, {"accion": "editar", "tablero": 99999}).status_code == 404


def test_editar_con_mas_de_100_cdi_explica_el_limite(cliente_datos, progresar):
    cliente, _ = cliente_datos
    persona = User.objects.create_user(username="destino")
    ConcesionTablero.objects.create(usuario=persona, tablero=progresar, tipo="nacional")
    url = reverse("dashboard_asignaciones_usuario", args=[persona.pk])
    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "tablero": progresar.pk,
            "tipos": ["cdi"],
            "cdis": [str(pk) for pk in range(1, 102)],
        },
    )
    assert respuesta.status_code == 400
    assert respuesta.context["error_operacion"] == "Seleccione hasta 100 CDI."
    assert list(
        ConcesionTablero.objects.filter(usuario=persona).values_list("tipo", flat=True)
    ) == ["nacional"]


def test_quitar_tablero_saca_solo_lo_propio(cliente_datos, progresar):
    cliente, _ = cliente_datos
    persona = User.objects.create_user(username="destino")
    otra = User.objects.create_user(username="otra")
    salta = Provincia.objects.create(nombre="Salta")
    audiencia = AudienciaTableros.objects.create(nombre="NOA")
    audiencia.agregar_miembro(persona)
    ConcesionTablero.objects.create(
        usuario=persona, tablero=progresar, tipo="provincia", provincia=salta
    )
    ConcesionTablero.objects.create(
        usuario=persona, tablero=progresar, tipo="cdi", cdi_id=7
    )
    ajena = ConcesionTablero.objects.create(
        usuario=otra, tablero=progresar, tipo="nacional"
    )
    de_audiencia = ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=progresar, tipo="nacional"
    )
    url = reverse("dashboard_asignaciones_usuario", args=[persona.pk])
    datos = {"accion": "quitar_tablero", "tablero": progresar.pk}
    respuesta = cliente.post(url, datos, follow=True)
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se quitó el acceso a Progresar."
    ]
    assert not ConcesionTablero.objects.filter(usuario=persona).exists()
    assert (
        ConcesionTablero.objects.filter(pk__in=[ajena.pk, de_audiencia.pk]).count() == 2
    )
    # Sigue viéndolo por la audiencia, sin botones para editarlo desde la persona
    [fila] = respuesta.context["filas"]
    assert fila.propias is None and fila.ve == "Todo el país"
    assert "Se cambia en la audiencia" in respuesta.content.decode()
    assert cliente.post(url, datos).status_code == 400


# ---------------------------------------------------------------- E y F · audiencias


def test_audiencias_muestran_personas_y_tableros(cliente_datos, progresar):
    cliente, _ = cliente_datos
    audiencia = AudienciaTableros.objects.create(nombre="NOA")
    AudienciaTableros.objects.create(nombre="Vacía")
    audiencia.agregar_miembro(User.objects.create_user(username="a"))
    audiencia.agregar_miembro(User.objects.create_user(username="b"))
    ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=progresar, tipo="nacional"
    )
    respuesta = cliente.get(reverse("dashboard_audiencias_datos"))
    filas = {a.nombre: a for a in respuesta.context["audiencias"]}
    assert filas["NOA"].n_personas == 2
    assert [(i.tablero.nombre, i.alcance) for i in filas["NOA"].tableros_que_da] == [
        ("Progresar", "Todo el país")
    ]
    assert filas["Vacía"].n_personas == 0
    html = respuesta.content.decode()
    assert "Ningún tablero todavía" in html
    assert "Mostrando 1–2 de 2 audiencias" in html

    respuesta = cliente.post(
        reverse("dashboard_audiencias_datos"), {"nombre": "Nueva"}, follow=True
    )
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se creó la audiencia Nueva."
    ]


def test_audiencia_edita_y_quita_tableros_sin_tocar_personas(cliente_datos, progresar):
    cliente, _ = cliente_datos
    persona = User.objects.create_user(username="destino")
    salta = Provincia.objects.create(nombre="Salta")
    audiencia = AudienciaTableros.objects.create(nombre="NOA")
    audiencia.agregar_miembro(persona)
    propia = ConcesionTablero.objects.create(
        usuario=persona, tablero=progresar, tipo="nacional"
    )
    ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=progresar, tipo="nacional"
    )
    url = reverse("dashboard_audiencia_detalle", args=[audiencia.pk])
    html = cliente.get(url).content.decode()
    assert 'aria-label="Páginas de usuarios"' in html
    assert 'aria-label="Páginas de tableros"' in html

    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "tablero": progresar.pk,
            "tipos": ["provincia"],
            "provincias": [salta.pk],
        },
        follow=True,
    )
    [item] = respuesta.context["tableros_que_da"]
    assert item.alcance == "Salta"
    assert respuesta.context["n_personas"] == 1
    respuesta = cliente.post(
        url, {"accion": "quitar_tablero", "tablero": progresar.pk}, follow=True
    )
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se quitó Progresar de la audiencia."
    ]
    assert not audiencia.concesiones.exists()
    assert ConcesionTablero.objects.filter(pk=propia.pk).exists()
    assert "Esta audiencia todavía no da ningún tablero" in respuesta.content.decode()


# ---------------------------------------------------------------- G13 · páginas


def test_barra_de_paginas_por_tabla_conserva_los_otros_parametros():
    peticion = RequestFactory().get(
        "/", {"q": "ana", "tableros": "2", "tableros_filas": "50", "personas": "3"}
    )
    pagina = paginar(
        peticion, list(range(120)), param="tableros", singular="fila", plural="filas"
    )
    assert pagina.number == 2 and len(pagina.object_list) == 50
    barra = pagina.barra
    assert barra.total == "Mostrando 51–100 de 120 filas"
    assert barra.filas == 50
    assert "tableros=1" in barra.anterior and "q=ana" in barra.anterior
    assert "personas=3" in barra.siguiente and "tableros=3" in barra.siguiente
    assert sorted(barra.ocultos) == [("personas", "3"), ("q", "ana")]

    vacia = paginar(
        RequestFactory().get("/", {"tableros_filas": "999"}),
        [],
        param="tableros",
        singular="fila",
        plural="filas",
    )
    assert vacia.barra.total == "Sin filas" and vacia.barra.filas == 25

    larga = paginar(
        RequestFactory().get("/", {"p": "10"}),
        list(range(500)),
        param="p",
        singular="fila",
        plural="filas",
    )
    numeros = [enlace.numero for enlace in larga.barra.numeros]
    assert numeros == [1, None, 8, 9, 10, 11, 12, None, 20]


# ---------------------------------------------------------------- M · ayuda guiada


@pytest.mark.parametrize(
    ("pantalla", "ruta"),
    [
        ("catalogo", lambda **_: reverse("dashboard_administracion_datos")),
        ("personas", lambda **_: reverse("dashboard_buscar_usuarios_datos")),
        (
            "persona",
            lambda persona, **_: reverse(
                "dashboard_asignaciones_usuario", args=[persona.pk]
            ),
        ),
        ("audiencias", lambda **_: reverse("dashboard_audiencias_datos")),
        (
            "audiencia",
            lambda audiencia, **_: reverse(
                "dashboard_audiencia_detalle", args=[audiencia.pk]
            ),
        ),
    ],
)
def test_cada_pantalla_trae_su_ayuda_guiada(cliente_datos, pantalla, ruta):
    cliente, _ = cliente_datos
    persona = User.objects.create_user(username="destino")
    audiencia = AudienciaTableros.objects.create(nombre="NOA")
    html = cliente.get(ruta(persona=persona, audiencia=audiencia)).content.decode()
    assert "data-adm-guia" in html
    assert _guia(html) == pasos_guia(pantalla)
    assert len(_guia(html)) == len(PASOS[pantalla]) > 0
    for paso in _guia(html):
        assert paso["titulo"] and paso["texto"]
        # Los paneles que abre la guía existen en la página
        if "abrir" in paso and paso["abrir"].startswith("[aria-controls="):
            assert paso["abrir"][1:-1] in html


def test_pantallas_sin_scripts_en_linea_salvo_datos(cliente_datos):
    cliente, _ = cliente_datos
    audiencia = AudienciaTableros.objects.create(nombre="NOA")
    html = cliente.get(
        reverse("dashboard_audiencia_detalle", args=[audiencia.pk])
    ).content.decode()
    assert "onclick=" not in html
    assert "administracion_tableros.js" in html
    assert "refreshSelect2Element(form.elements.usuarios" not in html
