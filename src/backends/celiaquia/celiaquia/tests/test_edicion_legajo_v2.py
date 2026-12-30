"""Contrato REST para editar datos del legajo desde el detalle v2."""

import json

import pytest
from django.urls import reverse

from celiaquia.models import AsignacionTecnico
from celiaquia.tests.test_api import (
    _coordinador,
    _expediente_con_legajo,
    _provincial,
    _tecnico,
)
from core.models import Localidad, Municipio, Nacionalidad, Provincia, Sexo
from users.models import ProfileTerritorialScope

pytestmark = pytest.mark.django_db


@pytest.fixture
def territorio():
    provincia = Provincia.objects.create(nombre="Provincia v2")
    municipio = Municipio.objects.create(nombre="Municipio v2", provincia=provincia)
    localidad = Localidad.objects.create(nombre="Localidad v2", municipio=municipio)
    Sexo.objects.get_or_create(id=1, defaults={"sexo": "Femenino"})
    Nacionalidad.objects.get_or_create(id=1, defaults={"nacionalidad": "Argentina"})
    return provincia, municipio, localidad


@pytest.fixture
def otro_territorio():
    provincia = Provincia.objects.create(nombre="Otra provincia v2")
    municipio = Municipio.objects.create(
        nombre="Otro municipio v2", provincia=provincia
    )
    localidad = Localidad.objects.create(
        nombre="Otra localidad v2", municipio=municipio
    )
    return provincia, municipio, localidad


def _datos(legajo):
    ciudadano = legajo.ciudadano
    sexo = Sexo.objects.first()
    nacionalidad = Nacionalidad.objects.filter(nacionalidad__iexact="Argentina").first()
    return {
        "apellido": ciudadano.apellido,
        "nombre": ciudadano.nombre,
        "documento": str(ciudadano.documento),
        "fecha_nacimiento": ciudadano.fecha_nacimiento.isoformat(),
        "sexo": ciudadano.sexo_id or sexo.pk,
        "nacionalidad": ciudadano.nacionalidad_id or nacionalidad.pk,
        "telefono": ciudadano.telefono or "",
        "email": ciudadano.email or "",
        "calle": ciudadano.calle or "",
        "altura": ciudadano.altura or "",
        "codigo_postal": ciudadano.codigo_postal or "",
        "municipio": ciudadano.municipio_id,
        "localidad": ciudadano.localidad_id,
    }


def _url(legajo):
    return reverse("celiaquia-legajo-datos", args=[legajo.pk])


def test_get_detalle_expone_capacidad_y_datos_solo_al_usuario_autorizado(
    client, territorio
):
    owner = _provincial("prov_v2_edita", territorio[0])
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, 20123456783, "V2", estado="EN_ESPERA"
    )
    client.force_login(owner)

    detalle = client.get(reverse("celiaquia-legajo-detail", args=[legajo.pk]))
    assert detalle.status_code == 200
    assert detalle.json()["puede_editar_datos"] is True
    datos = client.get(_url(legajo))
    assert datos.status_code == 200
    assert datos.json()["localidad"] == territorio[2].pk

    expediente.estado.nombre = "ASIGNADO"
    expediente.estado.save()
    detalle_bloqueado = client.get(reverse("celiaquia-legajo-detail", args=[legajo.pk]))
    assert detalle_bloqueado.status_code == 200
    assert detalle_bloqueado.json()["puede_editar_datos"] is False
    assert client.get(_url(legajo)).status_code == 403


def test_put_actualiza_datos_y_rechaza_territorio_externo_sin_escritura(
    client, territorio, otro_territorio
):
    owner = _provincial("prov_v2_escritura", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, 20123456784, "V2-PUT", estado="EN_ESPERA"
    )
    client.force_login(owner)
    payload = _datos(legajo)
    payload.update({"apellido": "Acosta", "calle": "", "altura": ""})

    respuesta = client.put(
        _url(legajo),
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert respuesta.status_code == 200, respuesta.content
    legajo.ciudadano.refresh_from_db()
    assert legajo.ciudadano.apellido == "Acosta"
    assert legajo.ciudadano.calle is None

    payload.update(
        {"localidad": otro_territorio[2].pk, "municipio": otro_territorio[1].pk}
    )
    rechazado = client.put(
        _url(legajo), data=json.dumps(payload), content_type="application/json"
    )
    assert rechazado.status_code == 400
    legajo.ciudadano.refresh_from_db()
    assert legajo.ciudadano.localidad_id == territorio[2].pk


def test_coordinacion_edita_finalizado_y_tecnico_no_asignado_no_obtiene_datos(
    client, territorio
):
    owner = _provincial("prov_v2_coordinacion", territorio[0])
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, 20123456785, "V2-FINAL", estado="FINALIZADO"
    )
    client.force_login(_coordinador("coord_v2_final"))
    datos = _datos(legajo)
    datos["nombre"] = "Mariela"
    assert (
        client.put(
            _url(legajo), data=json.dumps(datos), content_type="application/json"
        ).status_code
        == 200
    )

    tecnico = _tecnico("tecnico_v2_sin_asignacion")
    client.force_login(tecnico)
    assert client.get(_url(legajo)).status_code == 404


def test_tecnico_asignado_puede_editar_despues_del_envio(client, territorio):
    owner = _provincial("prov_v2_tecnico", territorio[0])
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, 20123456786, "V2-TEC", estado="ASIGNADO"
    )
    tecnico = _tecnico("tecnico_v2_asignado")
    AsignacionTecnico.objects.create(
        expediente=expediente, tecnico=tecnico, activa=True
    )
    client.force_login(tecnico)

    detalle = client.get(reverse("celiaquia-legajo-detail", args=[legajo.pk]))
    assert detalle.status_code == 200
    assert detalle.json()["puede_editar_datos"] is True
    payload = _datos(legajo)
    payload["nombre"] = "Mariela"
    respuesta = client.put(
        _url(legajo), data=json.dumps(payload), content_type="application/json"
    )
    assert respuesta.status_code == 200, respuesta.content
    legajo.ciudadano.refresh_from_db()
    assert legajo.ciudadano.nombre == "Mariela"


def test_get_admite_datos_historicos_incompletos(client, territorio, mocker):
    owner = _provincial("prov_v2_incompleto", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, 20123456787, "V2-INC", estado="EN_ESPERA"
    )
    ciudadano = legajo.ciudadano
    ciudadano.sexo = None
    ciudadano.nacionalidad = None
    ciudadano.fecha_nacimiento = None
    ciudadano.localidad = None
    ciudadano.municipio = None
    ciudadano.save()
    mocker.patch("celiaquia.api_views.nacionalidad_argentina", return_value=None)
    client.force_login(owner)

    respuesta = client.get(_url(legajo))
    assert respuesta.status_code == 200, respuesta.content
    assert respuesta.json()["sexo"] is None
    assert respuesta.json()["nacionalidad"] is None
    assert respuesta.json()["fecha_nacimiento"] is None
    assert respuesta.json()["municipio"] is None
    assert respuesta.json()["localidad"] is None


def test_provincia_no_puede_mover_el_domicilio_fuera_de_su_alcance_subprovincial(
    client, territorio
):
    owner = _provincial("prov_v2_subalcance", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, 20123456788, "V2-SUB", estado="EN_ESPERA"
    )
    perfil = owner.profile
    ProfileTerritorialScope.objects.filter(profile=perfil).delete()
    ProfileTerritorialScope.objects.create(
        profile=perfil,
        provincia=territorio[0],
        municipio=territorio[1],
        scope_key=ProfileTerritorialScope.build_scope_key(
            territorio[0].pk, territorio[1].pk
        ),
    )
    otro_municipio = Municipio.objects.create(
        nombre="Municipio fuera de alcance", provincia=territorio[0]
    )
    otra_localidad = Localidad.objects.create(
        nombre="Localidad fuera de alcance", municipio=otro_municipio
    )
    client.force_login(owner)
    payload = _datos(legajo)
    payload.update({"municipio": otro_municipio.pk, "localidad": otra_localidad.pk})

    respuesta_api = client.put(
        _url(legajo), data=json.dumps(payload), content_type="application/json"
    )
    assert respuesta_api.status_code == 400
    respuesta_nativa = client.post(
        reverse("legajo_editar", args=[legajo.expediente_id, legajo.pk]), payload
    )
    assert respuesta_nativa.status_code == 400
    legajo.ciudadano.refresh_from_db()
    assert legajo.ciudadano.localidad_id == territorio[2].pk


@pytest.mark.parametrize(
    ("campo", "mensaje"),
    [
        ("apellido", "Apellido, nombre y documento son obligatorios."),
        ("fecha_nacimiento", "Fecha de nacimiento es obligatoria."),
        ("sexo", "Sexo es obligatorio."),
        ("nacionalidad", "Nacionalidad es obligatoria."),
        ("localidad", "Municipio y Localidad son obligatorios."),
    ],
)
def test_el_editor_nativo_conserva_mensajes_y_no_guarda_con_campos_vacios(
    client, territorio, campo, mensaje
):
    owner = _provincial("prov_editor_nativo", territorio[0])
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, 20123456789, "NATIVO", estado="EN_ESPERA"
    )
    client.force_login(owner)
    payload = _datos(legajo)
    payload["nombre"] = "No se debe guardar"
    payload[campo] = ""
    original = legajo.ciudadano.nombre

    respuesta = client.post(
        reverse("legajo_editar", args=[expediente.pk, legajo.pk]), payload
    )

    assert respuesta.status_code == 400
    assert respuesta.json() == {"success": False, "error": mensaje}
    legajo.ciudadano.refresh_from_db()
    assert legajo.ciudadano.nombre == original
