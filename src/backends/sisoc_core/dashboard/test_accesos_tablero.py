"""B · Ficha de un tablero: quién lo ve, editar, quitar y dar acceso desde ahí."""

from django.contrib.auth.models import User
from django.test import Client
from django.urls import reverse
import pytest

from core.models import Provincia
from dashboard.models import AudienciaTableros, ConcesionTablero, Tablero

pytestmark = pytest.mark.django_db


@pytest.fixture
def escena():
    cliente = Client()
    cliente.force_login(User.objects.create_superuser(username="datos", password=None))
    tablero = Tablero.objects.create(nombre="Uno", slug="uno")
    otro = Tablero.objects.create(nombre="Otro", slug="otro")
    salta = Provincia.objects.create(nombre="Salta")
    jujuy = Provincia.objects.create(nombre="Jujuy")
    ana = User.objects.create_user(username="ana", first_name="Ana", last_name="Prueba")
    beto = User.objects.create_user(username="beto")
    audiencia = AudienciaTableros.objects.create(nombre="Grupo")
    audiencia.agregar_miembro(beto)
    ConcesionTablero.objects.create(
        usuario=ana, tablero=tablero, tipo="provincia", provincia=salta
    )
    ConcesionTablero.objects.create(usuario=ana, tablero=otro, tipo="nacional")
    ConcesionTablero.objects.create(
        audiencia=audiencia, tablero=tablero, tipo="nacional"
    )
    url = reverse("dashboard_accesos_tablero", args=[tablero.pk])
    return cliente, url, tablero, otro, salta, jujuy, ana, beto, audiencia


def test_ficha_exige_rol_y_404(escena):
    _, url, *_ = escena
    sin_rol = Client()
    sin_rol.force_login(User.objects.create_user(username="comun"))
    assert sin_rol.get(url).status_code == 403
    assert (
        escena[0].get(reverse("dashboard_accesos_tablero", args=[999999])).status_code
        == 404
    )


def test_ficha_separa_personas_y_audiencias(escena):
    cliente, url, tablero, _, _, _, ana, _, audiencia = escena
    respuesta = cliente.get(url)
    assert respuesta.status_code == 200
    contexto = respuesta.context
    assert [(p.sujeto, p.alcance) for p in contexto["personas"]] == [(ana, "Salta")]
    assert [(a.sujeto, a.alcance, a.n_personas) for a in contexto["audiencias"]] == [
        (audiencia, "Todo el país", 1)
    ]
    assert contexto["n_por_audiencias"] == 1
    catalogo = cliente.get(reverse("dashboard_administracion_datos")).content.decode()
    assert url in catalogo


def test_editar_y_quitar_desde_la_ficha_tocan_solo_ese_sujeto_y_tablero(escena):
    cliente, url, tablero, otro, salta, jujuy, ana, _, audiencia = escena
    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "sujeto": f"u:{ana.pk}",
            "tipos": ["provincia"],
            "provincias": [salta.pk, jujuy.pk],
        },
        follow=True,
    )
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se actualizó el acceso a Uno: 1 asignación nueva."
    ]
    cliente.post(url, {"accion": "quitar_tablero", "sujeto": f"u:{ana.pk}"})
    assert not ConcesionTablero.objects.filter(usuario=ana, tablero=tablero).exists()
    assert ConcesionTablero.objects.filter(usuario=ana, tablero=otro).exists()
    assert ConcesionTablero.objects.filter(
        audiencia=audiencia, tablero=tablero
    ).exists()
    cliente.post(url, {"accion": "quitar_tablero", "sujeto": f"a:{audiencia.pk}"})
    assert not ConcesionTablero.objects.filter(audiencia=audiencia).exists()
    assert (
        cliente.post(url, {"accion": "quitar_tablero", "sujeto": "x:1"}).status_code
        == 400
    )
    assert cliente.post(url, {"accion": "otra"}).status_code == 400


def test_dar_el_tablero_a_una_audiencia(escena):
    cliente, url, tablero, otro, salta, _, _, _, _ = escena
    nueva = AudienciaTableros.objects.create(nombre="Nueva")
    datos = {
        "accion": "agregar_lote",
        "audiencia": nueva.pk,
        "tableros": [tablero.pk],
        "tipo": "provincia",
        "provincias": [salta.pk],
    }
    respuesta = cliente.post(url, datos, follow=True)
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Nueva: Listo: 1 asignación nueva."
    ]
    assert (
        ConcesionTablero.objects.filter(audiencia=nueva, tablero=tablero).count() == 1
    )
    # Otro tablero por la ficha de este: no se acepta
    assert cliente.post(url, {**datos, "tableros": [otro.pk]}).status_code == 400


def test_dar_acceso_a_personas_vuelve_a_la_ficha(escena):
    cliente, url, tablero, *_ = escena
    persona = User.objects.create_user(username="nueva")
    respuesta = cliente.post(
        reverse("dashboard_asignar_usuarios_datos"),
        {
            "usuarios": [str(persona.pk)],
            "tableros": [tablero.pk],
            "tipo": "nacional",
            "next": url,
        },
    )
    assert respuesta["Location"] == url
    assert ConcesionTablero.objects.filter(usuario=persona, tablero=tablero).exists()


def test_lote_por_pasos_agrupa_tableros_y_marca_lo_que_ya_ve(escena):
    cliente, _, tablero, _, _, _, ana, _, _ = escena
    Tablero.objects.create(
        nombre="DataCalle - Chaco", slug="dc-chaco", grupo_menu="DataCalle"
    )
    html = cliente.get(
        reverse("dashboard_asignaciones_usuario", args=[ana.pk])
    ).content.decode()
    assert '<details class="adm-grupo-check" data-grupo="DataCalle">' in html
    assert '<span class="adm-nom">Chaco</span>' in html
    assert f'value="{tablero.pk}"' in html and "ya ve: Salta" in html
    assert 'type="radio"' in html and 'name="tipo"' in html


def test_dar_personas_desde_la_ficha_y_errores_quedan_en_la_ficha(escena):
    cliente, url, tablero, otro, *_ = escena
    persona = User.objects.create_user(username="nueva2")
    datos = {
        "accion": "dar_personas",
        "usuarios": [str(persona.pk)],
        "tableros": [tablero.pk],
        "tipo": "nacional",
    }
    respuesta = cliente.post(url, datos, follow=True)
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Listo: 1 asignación nueva para 1 persona."
    ]
    error = cliente.post(url, {**datos, "tipo": "provincia"})
    assert error.status_code == 400
    assert "Accesos a Uno" in error.content.decode()
    assert cliente.post(url, {**datos, "tableros": [otro.pk]}).status_code == 400


def test_crear_audiencia_desde_la_ficha_vuelve_con_ella_elegida(escena):
    cliente, url, *_ = escena
    respuesta = cliente.post(
        url, {"accion": "crear_audiencia", "nombre": "Recién creada"}
    )
    nueva = AudienciaTableros.objects.get(nombre="Recién creada")
    assert respuesta["Location"] == f"{url}?audiencia_nueva={nueva.pk}#b-aud"
    html = cliente.get(f"{url}?audiencia_nueva={nueva.pk}").content.decode()
    assert "Recién creada" in html
    assert (
        cliente.get(f"{url}?audiencia_nueva={nueva.pk}")
        .context["formulario_audiencia"]["audiencia"]
        .value()
        == nueva.pk
    )
    assert (
        cliente.post(url, {"accion": "crear_audiencia", "nombre": ""}).status_code
        == 400
    )


def test_editar_desde_la_ficha_explica_el_motivo_del_rechazo(escena):
    cliente, url, _, _, salta, _, ana, _, _ = escena
    respuesta = cliente.post(
        url,
        {
            "accion": "editar",
            "sujeto": f"u:{ana.pk}",
            "tipos": ["nacional"],
            "provincias": [salta.pk],
        },
    )
    assert respuesta.status_code == 400
    assert (
        respuesta.context["error_operacion"]
        == "Marque Algunas provincias para elegirlas."
    )
