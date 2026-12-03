"""Datos de responsable en la importacion: correo persistido y todo-o-nada."""

from datetime import date
from io import BytesIO

import pytest
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from openpyxl import Workbook

from celiaquia.models import (
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    RegistroErroneo,
)
from celiaquia.services.importacion_service import ImportacionService
from core.models import Localidad, Municipio, Nacionalidad, Provincia, Sexo
from users.models import Profile

HEADERS_BENEFICIARIO = [
    "apellido",
    "nombre",
    "documento",
    "fecha_nacimiento",
    "sexo",
    "nacionalidad",
    "municipio",
    "localidad",
    "calle",
    "altura",
    "codigo_postal",
    "telefono",
    "email",
]
HEADERS_RESPONSABLE = [
    "APELLIDO_RESPONSABLE",
    "NOMBRE_REPSONSABLE",
    "Cuit_Responsable",
    "FECHA_DE_NACIMIENTO_RESPONSABLE",
    "SEXO_RESPONSABLE",
    "DOMICILIO_RESPONSABLE",
    "LOCALIDAD_RESPONSABLE",
    "CELULAR_RESPONSABLE",
    "CORREO_RESPONSABLE",
]
DOC_RESPONSABLE = "27111111114"
CORREO = "responsable@example.com"


def _fecha_hace_anos(anos):
    hoy = date.today()
    try:
        fecha = hoy.replace(year=hoy.year - anos)
    except ValueError:
        fecha = hoy.replace(month=2, day=28, year=hoy.year - anos)
    return fecha.strftime("%d/%m/%Y")


def _responsable_completo():
    return [
        "Gomez",
        "Laura",
        DOC_RESPONSABLE,
        _fecha_hace_anos(50),
        "F",
        "Calle Resp 123",
        "Centro",
        "3415550000",
        CORREO,
    ]


def _importar(username, edad, responsable):
    provincia = Provincia.objects.create(nombre=f"Provincia {username}")
    user = User.objects.create_user(username=username, password="pass")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.provincia = provincia
    profile.save()
    expediente = Expediente.objects.create(
        usuario_provincia=user,
        estado=EstadoExpediente.objects.create(nombre="CREADO"),
    )
    EstadoLegajo.objects.create(nombre="DOCUMENTO_PENDIENTE")
    Sexo.objects.create(sexo="Masculino")
    Sexo.objects.create(sexo="Femenino")
    Nacionalidad.objects.create(nacionalidad="Argentina")
    municipio = Municipio.objects.create(nombre="La Plata", provincia=provincia)
    localidad = Localidad.objects.create(nombre="Centro", municipio=municipio)

    workbook = Workbook()
    hoja = workbook.active
    hoja.append(HEADERS_BENEFICIARIO + HEADERS_RESPONSABLE)
    hoja.append(
        [
            "Perez",
            "Ana",
            "30123456789",
            _fecha_hace_anos(edad),
            "F",
            "Argentina",
            municipio.pk,
            localidad.pk,
            "Calle 1",
            "123",
            "1000",
            "",
            "",
        ]
        + responsable
    )
    buffer = BytesIO()
    workbook.save(buffer)
    archivo = SimpleUploadedFile(
        "expediente.xlsx",
        buffer.getvalue(),
        content_type=(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
    )
    resultado = ImportacionService.importar_legajos_desde_excel(
        expediente=expediente, archivo_excel=archivo, usuario=user
    )
    return expediente, resultado


@pytest.mark.django_db
def test_correo_responsable_del_excel_se_guarda_en_el_responsable():
    expediente, resultado = _importar("resp_correo", 30, _responsable_completo())

    assert resultado["errores"] == 0
    responsable = ExpedienteCiudadano.objects.get(
        expediente=expediente, rol=ExpedienteCiudadano.ROLE_RESPONSABLE
    )
    assert responsable.ciudadano.email == CORREO


@pytest.mark.django_db
def test_mayor_con_responsable_parcial_va_a_registros_erroneos():
    parcial = [""] * len(HEADERS_RESPONSABLE)
    parcial[0] = "Gomez"
    parcial[7] = "3415550000"

    expediente, resultado = _importar("resp_parcial", 30, parcial)

    assert resultado["validos"] == 0
    assert resultado["errores"] == 1
    assert ExpedienteCiudadano.objects.count() == 0
    mensaje = RegistroErroneo.objects.get(expediente=expediente).mensaje_error
    assert "Faltan campos obligatorios" in mensaje
    for campo in (
        "nombre_responsable",
        "documento_responsable",
        "fecha_nacimiento_responsable",
        "sexo_responsable",
        "domicilio_responsable",
        "localidad_responsable",
    ):
        assert campo in mensaje
    assert "apellido_responsable" not in mensaje
    assert "telefono_responsable" not in mensaje


@pytest.mark.django_db
def test_mayor_con_solo_correo_responsable_exige_los_demas_datos():
    solo_correo = [""] * len(HEADERS_RESPONSABLE)
    solo_correo[8] = CORREO

    expediente, resultado = _importar("resp_solo_correo", 30, solo_correo)

    assert resultado["errores"] == 1
    mensaje = RegistroErroneo.objects.get(expediente=expediente).mensaje_error
    assert "apellido_responsable" in mensaje


@pytest.mark.django_db
def test_mayor_sin_datos_de_responsable_se_importa():
    expediente, resultado = _importar(
        "resp_ninguno", 30, [""] * len(HEADERS_RESPONSABLE)
    )

    assert resultado["validos"] == 1
    assert resultado["errores"] == 0
    assert not RegistroErroneo.objects.filter(expediente=expediente).exists()
    assert not ExpedienteCiudadano.objects.filter(
        expediente=expediente, rol=ExpedienteCiudadano.ROLE_RESPONSABLE
    ).exists()


@pytest.mark.django_db
def test_mayor_con_responsable_completo_se_importa_con_responsable():
    expediente, resultado = _importar("resp_completo", 30, _responsable_completo())

    assert resultado["errores"] == 0
    assert ExpedienteCiudadano.objects.filter(
        expediente=expediente, rol=ExpedienteCiudadano.ROLE_RESPONSABLE
    ).exists()


@pytest.mark.django_db
def test_menor_con_responsable_parcial_sigue_yendo_a_registros_erroneos():
    parcial = [""] * len(HEADERS_RESPONSABLE)
    parcial[0] = "Gomez"

    expediente, resultado = _importar("resp_menor_parcial", 10, parcial)

    assert resultado["errores"] == 1
    mensaje = RegistroErroneo.objects.get(expediente=expediente).mensaje_error
    assert "Faltan campos obligatorios" in mensaje
