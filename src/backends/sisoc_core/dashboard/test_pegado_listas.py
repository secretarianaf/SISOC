"""H1 · Pegar una lista de usuarios: resolución exacta en el servidor."""

import json

from django.contrib.auth.models import User
from django.test import Client
from django.urls import reverse
import pytest

from dashboard.models import AudienciaTableros

pytestmark = pytest.mark.django_db

URL = "dashboard_resolver_usuarios_datos"


@pytest.fixture
def cliente():
    cliente = Client()
    cliente.force_login(User.objects.create_superuser(username="datos", password=None))
    return cliente


def pedir(cliente, cuerpo):
    return cliente.post(
        reverse(URL),
        data=cuerpo if isinstance(cuerpo, str) else json.dumps(cuerpo),
        content_type="application/json",
    )


def test_resolver_exige_rol_y_post():
    anonimo = Client()
    assert anonimo.post(reverse(URL)).status_code in (302, 403)
    sin_rol = Client()
    sin_rol.force_login(User.objects.create_user(username="comun"))
    assert pedir(sin_rol, {"valores": ["x"]}).status_code == 403
    datos = Client()
    datos.force_login(User.objects.create_superuser(username="datos", password=None))
    assert datos.get(reverse(URL)).status_code == 405


@pytest.mark.parametrize(
    "cuerpo",
    [
        "no es json",
        {"valores": "uno"},
        {"valores": []},
        {"valores": ["x"] * 501},
        {"valores": ["x" * 255]},
        {"valores": [1, 2]},
        ["sin", "clave"],
    ],
)
def test_resolver_rechaza_pedidos_invalidos(cliente, cuerpo):
    assert pedir(cliente, cuerpo).status_code == 400


def test_resolver_por_usuario_y_email_exactos(cliente):
    ana = User.objects.create_user(
        username="Ana.Prueba",
        email="ana@ejemplo.test",
        first_name="Ana",
        last_name="Prueba",
    )
    User.objects.create_user(username="beto", email="comun@ejemplo.test")
    User.objects.create_user(username="carla", email="COMUN@ejemplo.test")
    inactivo = User.objects.create_user(username="dario", is_active=False)
    User.objects.create_user(username="anabel")  # parecido: no tiene que aparecer
    respuesta = pedir(
        cliente,
        {
            "valores": [
                "ana.prueba",
                "ANA@ejemplo.test",
                "comun@ejemplo.test",
                "Dario",
                "ana",
                "nadie@x",
            ]
        },
    )
    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert datos["encontrados"] == [
        {
            "id": ana.pk,
            "username": "Ana.Prueba",
            "nombre": "Ana Prueba",
            "email": "ana@ejemplo.test",
            "activo": True,
        },
        {
            "id": inactivo.pk,
            "username": "dario",
            "nombre": "dario",
            "email": "",
            "activo": False,
        },
    ]
    assert datos["ambiguos"] == ["comun@ejemplo.test"]
    assert datos["no_encontrados"] == ["ana", "nadie@x"]


def test_usuario_gana_sobre_email_de_otro(cliente):
    duenio = User.objects.create_user(username="x@ejemplo.test")
    User.objects.create_user(username="otro", email="x@ejemplo.test")
    datos = pedir(cliente, {"valores": ["X@ejemplo.test"]}).json()
    assert [u["id"] for u in datos["encontrados"]] == [duenio.pk]
    assert datos["ambiguos"] == []


def test_audiencia_ofrece_pegar_lista(cliente):
    audiencia = AudienciaTableros.objects.create(nombre="Prueba")
    html = cliente.get(
        reverse("dashboard_audiencia_detalle", args=[audiencia.pk])
    ).content.decode()
    assert "Pegar una lista de usuarios" in html
    assert reverse(URL) in html


def test_sumar_miembros_cuenta_los_que_ya_estaban(cliente):
    audiencia = AudienciaTableros.objects.create(nombre="Prueba")
    ya = User.objects.create_user(username="ya_estaba")
    nueva = User.objects.create_user(username="nueva")
    audiencia.agregar_miembro(ya)
    url = reverse("dashboard_audiencia_detalle", args=[audiencia.pk])
    datos = {"accion": "agregar_miembros", "usuarios": [str(ya.pk), str(nueva.pk)]}
    respuesta = cliente.post(url, datos, follow=True)
    assert [str(m) for m in respuesta.context["messages"]] == [
        "Se sumó 1 persona a la audiencia. 1 ya estaba."
    ]
    respuesta = cliente.post(url, datos, follow=True)
    assert [str(m) for m in respuesta.context["messages"]] == [
        "No se sumó a nadie: ya eran de la audiencia."
    ]
    assert audiencia.membresias.count() == 2


URL_CDI = "dashboard_resolver_cdis_datos"


@pytest.fixture
def cdis(monkeypatch):
    from centrodeinfancia.models import CentroDeInfancia

    monkeypatch.setattr("core.internal_services.backend_de_app", lambda app: None)
    return {
        "pinos": CentroDeInfancia.objects.create(
            nombre="CDI Los Pinos", estado="activo"
        ),
        "sol": CentroDeInfancia.objects.create(
            nombre="Jardin del Sol", estado="activo"
        ),
        "sol2": CentroDeInfancia.objects.create(
            nombre="Jardin del sol", estado="activo"
        ),
        "baja": CentroDeInfancia.objects.create(nombre="CDI Cerrado", estado="baja"),
        "pinitos": CentroDeInfancia.objects.create(
            nombre="CDI Los Pinos Norte", estado="activo"
        ),
    }


def test_resolver_cdis_exige_rol_y_limites(cliente, cdis):
    sin_rol = Client()
    sin_rol.force_login(User.objects.create_user(username="comun"))
    url = reverse(URL_CDI)
    assert (
        sin_rol.post(
            url, json.dumps({"valores": ["1"]}), content_type="application/json"
        ).status_code
        == 403
    )
    assert cliente.get(url).status_code == 405
    for cuerpo in ({"valores": ["1"] * 101}, {"valores": ["x" * 101]}, {"valores": []}):
        assert (
            cliente.post(
                url, json.dumps(cuerpo), content_type="application/json"
            ).status_code
            == 400
        )


def test_resolver_cdis_por_numero_y_nombre_exacto(cliente, cdis):
    valores = [
        str(cdis["pinos"].pk),
        "cdi los pinos",  # mismo CDI por nombre: no se repite
        "JARDIN DEL SOL",  # dos CDI con ese nombre (sin mayúsculas): ambiguo
        str(cdis["baja"].pk),  # dado de baja: no existe para asignar
        "CDI Los",  # parecido: no cuenta
        "999999",
    ]
    respuesta = cliente.post(
        reverse(URL_CDI),
        json.dumps({"valores": valores}),
        content_type="application/json",
    )
    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "encontrados": [{"id": cdis["pinos"].pk, "nombre": "CDI Los Pinos"}],
        "no_encontrados": [str(cdis["baja"].pk), "CDI Los", "999999"],
        "ambiguos": ["JARDIN DEL SOL"],
    }


def test_formularios_con_cdi_ofrecen_pegar_lista(cliente):
    persona = User.objects.create_user(username="destino")
    html = cliente.get(
        reverse("dashboard_asignaciones_usuario", args=[persona.pk])
    ).content.decode()
    assert "Pegar una lista de CDI" in html
    assert reverse(URL_CDI) in html
