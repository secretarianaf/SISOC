"""Correccion de filas erroneas por la API v2: procesa la fila y explica el error."""

import pytest
from django.contrib.auth.models import User
from django.urls import reverse

from celiaquia.models import (
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    RegistroErroneo,
)
from core.models import Localidad, Municipio, Nacionalidad, Provincia, Sexo
from users.models import Profile

pytestmark = pytest.mark.django_db


@pytest.fixture
def contexto():
    provincia = Provincia.objects.create(nombre="Provincia v2")
    user = User.objects.create_user(username="prov_v2", password="pass")
    user.is_superuser = True
    user.save(update_fields=["is_superuser"])
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.provincia = provincia
    profile.save()
    estado = EstadoExpediente.objects.create(nombre="CREADO")
    expediente = Expediente.objects.create(usuario_provincia=user, estado=estado)
    EstadoLegajo.objects.create(nombre="DOCUMENTO_PENDIENTE")
    municipio = Municipio.objects.create(nombre="La Plata", provincia=provincia)
    localidad = Localidad.objects.create(nombre="Centro", municipio=municipio)
    Nacionalidad.objects.create(nacionalidad="Argentina")
    Sexo.objects.create(sexo="Masculino")
    Sexo.objects.create(sexo="Femenino")
    return user, expediente, municipio, localidad


def _datos(municipio, localidad, **extra):
    datos = {
        "apellido": "Perez",
        "nombre": "Ana",
        "documento": "30123456789",
        "fecha_nacimiento": "01/01/2010",
        "sexo": "1",
        "nacionalidad": "1",
        "municipio": str(municipio.pk),
        "localidad": str(localidad.pk),
        "calle": "Calle 1",
        "altura": "123",
        "codigo_postal": "1000",
        "apellido_responsable": "Gomez",
        "nombre_responsable": "Laura",
        "documento_responsable": "20123456789",
        "fecha_nacimiento_responsable": "01/01/1980",
        "sexo_responsable": "2",
        "domicilio_responsable": "Calle Resp 123",
        "nacionalidad_responsable": "Argentina",
        "municipio_responsable": str(municipio.pk),
        "localidad_responsable": localidad.nombre,
    }
    datos.update(extra)
    return datos


def _url(nombre, expediente, registro=None):
    kwargs = {"pk": expediente.pk}
    if registro is not None:
        kwargs["registro_id"] = registro.pk
    return reverse(f"celiaquia-expediente-{nombre}", kwargs=kwargs)


def test_corregir_una_fila_crea_el_legajo_y_la_saca_de_la_lista(client, contexto):
    user, expediente, municipio, localidad = contexto
    registro = RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=3,
        datos_raw=_datos(municipio, localidad, nacionalidad="ARGENTINA"),
        mensaje_error="Nacionalidad inválida",
    )
    client.force_login(user)

    response = client.post(
        _url("actualizar-registro-erroneo", expediente, registro),
        {"datos": {"nacionalidad": "1"}},
        content_type="application/json",
    )

    assert response.status_code == 200
    body = response.json()
    assert body["creados"] == 1
    assert body["errores"] == 0
    assert body["excluidos"] == 0
    assert body["registros_restantes"] == 0
    assert ExpedienteCiudadano.objects.filter(expediente=expediente).count() == 2
    registro.refresh_from_db()
    assert registro.procesado is True
    listado = client.get(_url("registros-erroneos", expediente))
    assert listado.status_code == 200
    assert listado.json() == []


def test_corregir_una_fila_no_procesa_las_demas(client, contexto):
    user, expediente, municipio, localidad = contexto
    registro = RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=3,
        datos_raw=_datos(municipio, localidad),
        mensaje_error="Nacionalidad inválida",
    )
    otra = RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=4,
        datos_raw=_datos(municipio, localidad, documento="30999999999"),
        mensaje_error="Otro error",
    )
    client.force_login(user)

    response = client.post(
        _url("actualizar-registro-erroneo", expediente, registro),
        {"datos": {"calle": "Calle 2"}},
        content_type="application/json",
    )

    assert response.status_code == 200
    otra.refresh_from_db()
    assert otra.procesado is False
    assert response.json()["registros_restantes"] == 1


def test_reprocesar_todas_sigue_procesando_cada_fila_pendiente(client, contexto):
    user, expediente, municipio, localidad = contexto
    RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=3,
        datos_raw=_datos(municipio, localidad),
        mensaje_error="x",
    )
    RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=4,
        datos_raw=_datos(
            municipio,
            localidad,
            documento="30999999999",
            documento_responsable="20999999999",
        ),
        mensaje_error="y",
    )
    client.force_login(user)

    response = client.post(_url("reprocesar-registros-erroneos", expediente))

    assert response.status_code == 200
    assert response.json()["registros_restantes"] == 0
    assert RegistroErroneo.objects.filter(procesado=False).count() == 0


def test_un_400_trae_texto_claro_y_los_campos_a_marcar(client, contexto):
    user, expediente, municipio, localidad = contexto
    registro = RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=3,
        datos_raw=_datos(municipio, localidad),
        mensaje_error="x",
    )
    client.force_login(user)

    response = client.post(
        _url("actualizar-registro-erroneo", expediente, registro),
        {"datos": {"fecha_nacimiento_responsable": "01/01/2015"}},
        content_type="application/json",
    )

    assert response.status_code == 400
    body = response.json()
    assert "[" not in body["detail"]
    assert "'" not in body["detail"]
    assert "fecha_nacimiento_responsable" in body["invalid_fields"]


def test_el_listado_trae_invalid_fields_desde_el_mensaje(client, contexto):
    user, expediente, municipio, localidad = contexto
    RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=3,
        datos_raw=_datos(municipio, localidad),
        mensaje_error="['Responsable debe ser mayor de 18 anos (tiene 15)']",
    )
    client.force_login(user)

    response = client.get(_url("registros-erroneos", expediente))

    assert response.status_code == 200
    assert response.json()[0]["invalid_fields"] == ["fecha_nacimiento_responsable"]
