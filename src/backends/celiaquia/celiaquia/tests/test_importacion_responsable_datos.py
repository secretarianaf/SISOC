"""Datos de responsable en la importacion: correo persistido y todo-o-nada."""

from datetime import date
from io import BytesIO

import pytest
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from openpyxl import Workbook

from celiaquia.models import (
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    RegistroErroneo,
)
from celiaquia.services.importacion_service import (
    ImportacionService,
    validar_y_normalizar_payloads_importacion,
)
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
    "NACIONALIDAD_RESPONSABLE",
    "MUNICIPIO_RESPONSABLE",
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


def _responsable_completo(
    *, domicilio="", nacionalidad="Paraguay", municipio="La Plata", edad=50
):
    return [
        "Gomez",
        "Laura",
        DOC_RESPONSABLE,
        _fecha_hace_anos(edad),
        "F",
        domicilio,
        "Centro",
        "3415550000",
        CORREO,
        nacionalidad,
        municipio,
    ]


def _importar(username, edad, responsable, encabezado_documento="Cuit_Responsable"):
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
    Nacionalidad.objects.create(nacionalidad="Paraguaya")
    municipio = Municipio.objects.create(nombre="La Plata", provincia=provincia)
    localidad = Localidad.objects.create(nombre="Centro", municipio=municipio)
    Municipio.objects.create(nombre="Berisso", provincia=provincia)

    workbook = Workbook()
    hoja = workbook.active
    encabezados = HEADERS_RESPONSABLE.copy()
    encabezados[2] = encabezado_documento
    hoja.append(HEADERS_BENEFICIARIO + encabezados)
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
        "nacionalidad_responsable",
        "municipio_responsable",
        "localidad_responsable",
    ):
        assert campo in mensaje
    assert "apellido_responsable" not in mensaje
    assert "telefono_responsable" not in mensaje
    assert "domicilio_responsable" not in mensaje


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
def test_responsable_adulto_mas_joven_que_el_beneficiario_se_importa():
    expediente, resultado = _importar(
        "resp_mas_joven", 30, _responsable_completo(edad=20)
    )

    assert resultado["errores"] == 0
    assert not RegistroErroneo.objects.filter(expediente=expediente).exists()
    assert ExpedienteCiudadano.objects.filter(
        expediente=expediente, rol=ExpedienteCiudadano.ROLE_RESPONSABLE
    ).exists()
    assert ExpedienteCiudadano.objects.filter(
        expediente=expediente, rol=ExpedienteCiudadano.ROLE_BENEFICIARIO
    ).exists()


@pytest.mark.django_db
@pytest.mark.parametrize("encabezado", ["CUIL_RESPONSABLE", "Cuit_Responsable"])
def test_mayor_con_responsable_completo_sin_domicilio_se_importa(encabezado):
    expediente, resultado = _importar(
        "resp_completo", 30, _responsable_completo(), encabezado
    )

    assert resultado["errores"] == 0
    responsable = ExpedienteCiudadano.objects.get(
        expediente=expediente, rol=ExpedienteCiudadano.ROLE_RESPONSABLE
    ).ciudadano
    assert responsable.documento == int(DOC_RESPONSABLE)
    assert responsable.nacionalidad.nacionalidad == "Paraguaya"
    assert responsable.municipio.nombre == "La Plata"
    assert responsable.localidad.nombre == "Centro"
    assert not responsable.calle


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("datos", "campo"),
    [
        ({"municipio": "Berisso"}, "localidad_responsable"),
        ({"municipio": ""}, "municipio_responsable"),
        ({"nacionalidad": "Inexistente"}, "nacionalidad_responsable"),
        ({"nacionalidad": ""}, "nacionalidad_responsable"),
    ],
)
def test_importacion_rechaza_datos_responsable_invalidos(datos, campo):
    expediente, resultado = _importar(
        "resp_invalido", 30, _responsable_completo(domicilio="Calle Resp 123", **datos)
    )

    assert resultado["validos"] == 0
    assert resultado["errores"] == 1
    assert not ExpedienteCiudadano.objects.filter(expediente=expediente).exists()
    assert campo in RegistroErroneo.objects.get(expediente=expediente).mensaje_error


@pytest.mark.django_db
def test_menor_con_responsable_parcial_sigue_yendo_a_registros_erroneos():
    parcial = [""] * len(HEADERS_RESPONSABLE)
    parcial[0] = "Gomez"

    expediente, resultado = _importar("resp_menor_parcial", 10, parcial)

    assert resultado["errores"] == 1
    mensaje = RegistroErroneo.objects.get(expediente=expediente).mensaje_error
    assert "Faltan campos obligatorios" in mensaje


@pytest.mark.django_db
@pytest.mark.parametrize("por_id", [True, False])
def test_municipios_homonimos_del_responsable_sin_provincia_fija(por_id):
    provincia_titular = Provincia.objects.create(nombre="Provincia titular")
    provincia_responsable = Provincia.objects.create(nombre="Provincia responsable")
    municipio_titular = Municipio.objects.create(
        nombre="Municipio compartido", provincia=provincia_titular
    )
    municipio_responsable = Municipio.objects.create(
        nombre=municipio_titular.nombre, provincia=provincia_responsable
    )
    localidad_titular = Localidad.objects.create(
        nombre="Centro", municipio=municipio_titular
    )
    localidad_responsable = Localidad.objects.create(
        nombre="Centro", municipio=municipio_responsable
    )
    Sexo.objects.create(sexo="Femenino")
    Nacionalidad.objects.create(nacionalidad="Argentina")
    datos = {
        "apellido": "Pérez",
        "nombre": "Ana",
        "documento": "30123456789",
        "fecha_nacimiento": _fecha_hace_anos(30),
        "sexo": "F",
        "nacionalidad": "Argentina",
        "provincia": provincia_titular.pk,
        "municipio": municipio_titular.pk,
        "localidad": localidad_titular.pk,
        "calle": "Calle 1",
        "altura": "123",
        "codigo_postal": "1000",
        "apellido_responsable": "Gómez",
        "nombre_responsable": "Laura",
        "documento_responsable": DOC_RESPONSABLE,
        "fecha_nacimiento_responsable": _fecha_hace_anos(50),
        "sexo_responsable": "F",
        "nacionalidad_responsable": "Argentina",
        "municipio_responsable": (
            municipio_responsable.pk if por_id else municipio_responsable.nombre
        ),
        "localidad_responsable": localidad_responsable.pk,
    }

    if not por_id:
        with pytest.raises(
            ValidationError, match="municipio_responsable inválido o ambiguo"
        ):
            validar_y_normalizar_payloads_importacion(
                payload=datos, provincia_usuario_id=None
            )
        return

    titular, responsable, _mismo_documento = validar_y_normalizar_payloads_importacion(
        payload=datos, provincia_usuario_id=None
    )
    assert titular["provincia"] == provincia_titular.pk
    assert responsable["provincia"] == provincia_responsable.pk
    assert responsable["municipio"] == municipio_responsable.pk
    assert responsable["localidad"] == localidad_responsable.pk
