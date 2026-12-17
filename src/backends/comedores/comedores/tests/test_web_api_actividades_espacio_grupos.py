"""Web API of the comedor activity form: schedule groups and the #2914 fields."""

from datetime import time

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.test import Client

from comedores.models import Comedor, Programas
from core.models import Dia
from duplas.models import Dupla
from pwa.models import ActividadEspacioPWA, CatalogoActividadPWA
from users.services import UserPermissionService

ROOT = "/api/web/comedores/actividades-espacio/"
PERMISO = "pwa.manage_colaboradores_pwa"

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _tecnico_sin_coordinacion(monkeypatch):
    """The scope of a technician: only the comedores of its own dupla."""
    monkeypatch.setattr(
        UserPermissionService,
        "es_tecnico_o_abogado",
        staticmethod(lambda _user: True),
    )
    monkeypatch.setattr(
        UserPermissionService,
        "get_coordinador_duplas",
        staticmethod(lambda _user: (False, [])),
    )


def _usuario(nombre, *codes, **extra):
    usuario = get_user_model().objects.create_user(nombre, **extra)
    profile = usuario.profile
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.save()
    for code in codes:
        app, codename = code.split(".")
        usuario.user_permissions.add(
            Permission.objects.get(content_type__app_label=app, codename=codename)
        )
    return usuario


@pytest.fixture(name="tecnico")
def tecnico_fixture():
    return _usuario("tecnico_grupos", PERMISO, first_name="Ana", last_name="Pérez")


@pytest.fixture(name="web")
def web_fixture(tecnico):
    client = Client()
    client.force_login(tecnico)
    return client


@pytest.fixture(name="comedor")
def comedor_fixture(tecnico):
    dupla = Dupla.objects.create(
        nombre="Dupla grupos", estado="Activo", abogado=_usuario("abogado_grupos")
    )
    dupla.tecnico.add(tecnico)
    programa = Programas.objects.create(nombre="Programa PNUD grupos")
    return Comedor.objects.create(
        nombre="Comedor grupos", dupla=dupla, programa=programa
    )


@pytest.fixture(name="catalogo")
def catalogo_fixture():
    return CatalogoActividadPWA.objects.create(
        categoria="Zz Categoria G", actividad="Zz Taller G", activo=True
    )


@pytest.fixture(name="dias")
def dias_fixture():
    return [Dia.objects.create(nombre=nombre) for nombre in ("Lunes G", "Martes G")]


def _crear(comedor):
    return f"{ROOT}comedor/{comedor.pk}/crear/"


def _editar(comedor, actividad):
    return f"{ROOT}comedor/{comedor.pk}/{actividad.pk}/editar/"


def test_create_get_exposes_the_new_fields_and_one_empty_group(web, comedor):
    data = web.get(_crear(comedor)).json()

    nombre = data["fields"]["nombre_fantasia"]
    assert nombre["label"] == "Nombre de fantasía"
    assert nombre["value"] == ""
    assert isinstance(nombre["max_length"], int)
    cantidad = data["fields"]["cantidad_personas"]
    assert cantidad["label"] == "Número de personas"
    assert cantidad["value"] == ""
    assert cantidad["min"] == "0"
    assert data["schedule_groups"] == [
        {"key": "0", "dias": [], "hora_inicio": "", "hora_fin": "", "errors": {}}
    ]


def test_edit_get_shows_the_stored_values_and_the_stored_day_in_one_group(
    web, comedor, catalogo, dias
):
    actividad = ActividadEspacioPWA.objects.create(
        comedor=comedor,
        catalogo_actividad=catalogo,
        dia_actividad=dias[1],
        hora_inicio=time(9),
        hora_fin=time(11),
        horario_actividad="09:00 a 11:00",
        responsable_actividad="Luis",
        vigencia_actividad_meses=3,
        nombre_fantasia="Los Pibes",
        cantidad_personas=25,
    )

    data = web.get(_editar(comedor, actividad)).json()

    assert data["fields"]["nombre_fantasia"]["value"] == "Los Pibes"
    assert data["fields"]["cantidad_personas"]["value"] == "25"
    assert data["schedule_groups"] == [
        {
            "key": "0",
            "dias": [str(dias[1].pk)],
            "hora_inicio": "09:00",
            "hora_fin": "11:00",
            "errors": {},
        }
    ]


def test_grouped_post_creates_one_activity_per_day_with_the_new_fields(
    web, comedor, catalogo, dias
):
    respuesta = web.post(
        _crear(comedor),
        {
            "categoria": "Zz Categoria G",
            "catalogo_actividad": str(catalogo.pk),
            "nombre_fantasia": "Los Pibes",
            "cantidad_personas": "30",
            "vigencia_actividad_meses": "6",
            "schedule_grupo": ["0"],
            "schedule_dias_0": [str(dias[0].pk), str(dias[1].pk)],
            "schedule_hora_inicio": ["09:00"],
            "schedule_hora_fin": ["11:00"],
            "responsable_actividad": "Luis Gómez",
        },
    )

    assert respuesta.status_code == 200
    assert respuesta.json()["ok"] is True
    creadas = ActividadEspacioPWA.objects.filter(comedor=comedor)
    assert creadas.count() == 2
    assert {a.dia_actividad_id for a in creadas} == {dias[0].pk, dias[1].pk}
    assert {a.nombre_fantasia for a in creadas} == {"Los Pibes"}
    assert {a.cantidad_personas for a in creadas} == {30}


def test_grouped_post_without_a_day_is_rejected_with_the_group_error(
    web, comedor, catalogo
):
    respuesta = web.post(
        _crear(comedor),
        {
            "categoria": "Zz Categoria G",
            "catalogo_actividad": str(catalogo.pk),
            "nombre_fantasia": "",
            "cantidad_personas": "30",
            "vigencia_actividad_meses": "6",
            "schedule_grupo": ["0"],
            "schedule_hora_inicio": ["09:00"],
            "schedule_hora_fin": ["11:00"],
            "responsable_actividad": "Luis Gómez",
        },
    )

    assert respuesta.status_code == 400
    grupos = respuesta.json()["schedule_groups"]
    assert grupos[0]["key"] == "0"
    assert grupos[0]["errors"]["dias"]
    assert not ActividadEspacioPWA.objects.filter(comedor=comedor).exists()
