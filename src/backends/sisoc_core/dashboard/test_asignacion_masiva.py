"""H2 · Dar acceso a varias personas a la vez."""

from auditlog.models import LogEntry
from django.contrib.auth.models import User
from django.contrib.contenttypes.models import ContentType
from django.test import Client
from django.urls import reverse
import pytest

from core.models import Provincia
from dashboard.forms_asignaciones import MAX_PERSONAS
from dashboard.models import ConcesionTablero, Tablero

pytestmark = pytest.mark.django_db

URL = "dashboard_asignar_usuarios_datos"


@pytest.fixture
def escena():
    actor = User.objects.create_superuser(username="datos", password=None)
    cliente = Client()
    cliente.force_login(actor)
    personas = [User.objects.create_user(username=f"persona{i}") for i in range(2)]
    tableros = [
        Tablero.objects.create(nombre=n, slug=n.lower()) for n in ("Uno", "Dos")
    ]
    provincias = [Provincia.objects.create(nombre=n) for n in ("Salta", "Jujuy")]
    datos = {
        "usuarios": [str(p.pk) for p in personas],
        "tableros": [t.pk for t in tableros],
        "tipo": "provincia",
        "provincias": [p.pk for p in provincias],
    }
    return cliente, actor, personas, tableros, provincias, datos


def test_masiva_exige_rol_y_post(escena):
    *_, datos = escena
    sin_rol = Client()
    sin_rol.force_login(User.objects.create_user(username="comun"))
    assert sin_rol.post(reverse(URL), datos).status_code == 403
    assert escena[0].get(reverse(URL)).status_code == 405


def test_masiva_crea_todas_las_combinaciones_y_saltea_las_que_ya_estaban(escena):
    cliente, actor, personas, tableros, provincias, datos = escena
    ConcesionTablero.objects.create(
        usuario=personas[0],
        tablero=tableros[0],
        tipo="provincia",
        provincia=provincias[0],
    )
    respuesta = cliente.post(reverse(URL), datos, follow=True)
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Listo: 7 asignaciones nuevas para 2 usuarios. 1 ya estaba y se dejó como estaba."
    ]
    assert ConcesionTablero.objects.count() == 8
    tipo = ContentType.objects.get_for_model(ConcesionTablero)
    assert (
        LogEntry.objects.filter(
            content_type=tipo, actor=actor, action=LogEntry.Action.CREATE
        ).count()
        == 7
    )


def test_masiva_vuelve_a_donde_vino_solo_si_es_del_sitio(escena):
    cliente, *_, datos = escena
    destino = reverse("dashboard_administracion_datos")
    assert cliente.post(reverse(URL), {**datos, "next": destino})["Location"] == destino
    respuesta = cliente.post(reverse(URL), {**datos, "next": "https://otro.sitio/x"})
    assert respuesta["Location"] == reverse("dashboard_buscar_usuarios_datos")


def test_masiva_rechaza_sin_escribir(escena, monkeypatch):
    cliente, _, _, _, _, datos = escena
    url = reverse(URL)
    assert cliente.post(url, {**datos, "usuarios": ["999999"]}).status_code == 400
    assert cliente.post(url, {**datos, "usuarios": []}).status_code == 400
    monkeypatch.setattr("dashboard.forms_asignaciones.MAX_ASIGNACIONES", 7)
    respuesta = cliente.post(url, datos)
    assert respuesta.status_code == 400
    assert "El máximo por vez es 7 asignaciones" in respuesta.content.decode()
    assert not ConcesionTablero.objects.exists()


@pytest.mark.parametrize(
    ("usuarios", "error"),
    [
        (list(range(1, MAX_PERSONAS + 2)), f"Elegí hasta {MAX_PERSONAS} usuarios"),
        (["0"], "Elegí usuarios válidos."),
    ],
)
def test_masiva_rechaza_seleccion_invalida_sin_modificar_concesiones(
    escena, usuarios, error
):
    cliente, actor, personas, tableros, _, datos = escena
    existente = ConcesionTablero.objects.create(
        usuario=personas[0], tablero=tableros[0], tipo="nacional"
    )
    auditoria = LogEntry.objects.filter(
        content_type=ContentType.objects.get_for_model(ConcesionTablero), actor=actor
    )

    respuesta = cliente.post(reverse(URL), {**datos, "usuarios": usuarios})

    assert respuesta.status_code == 400
    assert error in respuesta.content.decode()
    assert list(
        ConcesionTablero.objects.values_list("pk", "usuario_id", "tablero_id", "tipo")
    ) == [(existente.pk, personas[0].pk, tableros[0].pk, "nacional")]
    assert not auditoria.exists()


def test_personas_muestra_el_panel_y_el_buscador(escena):
    cliente, _, personas, *_ = escena
    html = cliente.get(reverse("dashboard_buscar_usuarios_datos")).content.decode()
    assert "Dar acceso a varios usuarios" in html
    assert reverse(URL) in html
    assert "Pegar una lista de usuarios" in html
    resultado = cliente.get(
        reverse("dashboard_buscar_personas_datos"), {"q": "persona"}
    ).json()
    assert {r["id"] for r in resultado["results"]} == {str(p.pk) for p in personas}
