"""Validación en el servidor de los documentos del legajo (D5, issue #3004).

Formatos PDF, JPG o PNG y hasta 10 MB por archivo, en la API (400 con mensaje por
campo) y en el service, que cubre también las vistas legacy. El Excel masivo tiene
su propia validación y no se toca acá.
"""

from datetime import date

import pytest
from django.contrib.auth.models import Permission, User
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse

from ciudadanos.models import Ciudadano
from core.models import Provincia
from users.models import Profile, ProfileTerritorialScope
from celiaquia.models import (
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    OrigenArchivoSubsanacion,
    RevisionTecnico,
    Subsanacion,
    SubsanacionArchivo,
)
from celiaquia.services.legajo_service import LegajoService
from celiaquia.services.subsanacion_service import SubsanacionService
from celiaquia.validators import validar_archivo_complementario, validar_documento

pytestmark = pytest.mark.django_db

MAX_BYTES = 10 * 1024 * 1024
MSG_TIPO = "tiene que ser PDF, JPG o PNG."
MSG_TAMANO = "no puede superar los 10 MB."


def _grant(user, codename, model, name=None):
    content_type = ContentType.objects.get_for_model(model)
    perm, _ = Permission.objects.get_or_create(
        codename=codename,
        content_type=content_type,
        defaults={"name": name or codename},
    )
    user.user_permissions.add(perm)


@pytest.fixture(name="provincia")
def fixture_provincia():
    return Provincia.objects.create(nombre="Prov Docs")


@pytest.fixture(name="provincial")
def fixture_provincial(provincia):
    user = User.objects.create_user(username="prov-docs", password="pass")
    _grant(user, "view_expediente", Expediente)
    _grant(user, "role_provinciaceliaquia", User, name="Provincia Celiaquia")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    return user


@pytest.fixture(name="legajo")
def fixture_legajo(provincial, provincia):
    estado_exp, _ = EstadoExpediente.objects.get_or_create(nombre="EN_ESPERA")
    estado_legajo, _ = EstadoLegajo.objects.get_or_create(nombre="CARGADO")
    expediente = Expediente.objects.create(
        usuario_provincia=provincial, estado=estado_exp, numero_expediente="EX-DOCS"
    )
    ciudadano = Ciudadano.objects.create(
        apellido="Docs",
        nombre="Ana",
        documento="77000333",
        fecha_nacimiento=date(1990, 1, 1),
        provincia=provincia,
    )
    return ExpedienteCiudadano.objects.create(
        expediente=expediente, ciudadano=ciudadano, estado=estado_legajo
    )


def _archivo(nombre, contenido=b"contenido", content_type="application/pdf"):
    return SimpleUploadedFile(nombre, contenido, content_type=content_type)


def _invalidos():
    return [
        pytest.param(
            _archivo("virus.exe", content_type="application/octet-stream"),
            MSG_TIPO,
            id="exe",
        ),
        pytest.param(
            _archivo("notas.txt", content_type="text/plain"), MSG_TIPO, id="txt"
        ),
        pytest.param(
            _archivo("grande.pdf", b"x" * (MAX_BYTES + 1)), MSG_TAMANO, id="mas-de-10mb"
        ),
    ]


def _url_archivos(legajo):
    return reverse("celiaquia-legajo-archivos", kwargs={"pk": legajo.pk})


# --- API: acción `archivos` --------------------------------------------------


@pytest.mark.parametrize("archivo,mensaje", _invalidos())
def test_api_archivos_rechaza_formato_o_tamano_invalido(
    client, provincial, legajo, archivo, mensaje
):
    client.force_login(provincial)

    response = client.post(_url_archivos(legajo), {"archivo": archivo, "slot": 1})

    assert response.status_code == 400
    texto = " ".join(response.json()["archivo"])
    assert mensaje in texto
    assert "Archivo:" in texto
    legajo.refresh_from_db()
    assert not legajo.archivo1


@pytest.mark.parametrize(
    "nombre,content_type",
    [
        ("dni.pdf", "application/pdf"),
        ("dni.jpg", "image/jpeg"),
        ("dni.png", "image/png"),
    ],
)
def test_api_archivos_acepta_pdf_jpg_png(
    client, provincial, legajo, nombre, content_type
):
    client.force_login(provincial)

    response = client.post(
        _url_archivos(legajo),
        {"archivo": _archivo(nombre, content_type=content_type), "slot": 1},
    )

    assert response.status_code == 200
    legajo.refresh_from_db()
    assert legajo.archivo1


def test_api_archivos_acepta_exactamente_10mb(client, provincial, legajo):
    client.force_login(provincial)

    response = client.post(
        _url_archivos(legajo),
        {"archivo": _archivo("justo.pdf", b"x" * MAX_BYTES), "slot": 2},
    )

    assert response.status_code == 200
    legajo.refresh_from_db()
    assert legajo.archivo2


# --- API: respuesta de subsanación ------------------------------------------


@pytest.mark.parametrize("archivo,mensaje", _invalidos())
def test_api_responder_subsanacion_rechaza_archivo_invalido(
    client, provincial, legajo, archivo, mensaje
):
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.save(update_fields=["revision_tecnico"])
    Subsanacion.objects.create(legajo=legajo)
    client.force_login(provincial)

    response = client.post(
        reverse("celiaquia-legajo-responder-subsanacion", kwargs={"pk": legajo.pk}),
        {"archivos": [_archivo("ok.pdf"), archivo]},
    )

    assert response.status_code == 400
    # ListField indexa el error por posición del archivo (el segundo, "1").
    errores = response.json()["archivos"]
    assert mensaje in " ".join(errores["1"])
    assert not SubsanacionArchivo.objects.exists()


# --- Service (cubre la vista legacy) ----------------------------------------


@pytest.mark.parametrize("archivo,mensaje", _invalidos())
def test_servicio_subir_archivo_individual_rechaza_invalido(legajo, archivo, mensaje):
    with pytest.raises(ValidationError) as error:
        LegajoService.subir_archivo_individual(legajo, archivo, slot=1)

    assert mensaje in " ".join(error.value.messages)
    legajo.refresh_from_db()
    assert not legajo.archivo1


@pytest.mark.parametrize("archivo,mensaje", _invalidos())
def test_servicio_subir_archivos_iniciales_rechaza_invalido(legajo, archivo, mensaje):
    with pytest.raises(ValidationError) as error:
        LegajoService.subir_archivos_iniciales(legajo, None, _archivo("a.pdf"), archivo)

    assert mensaje in " ".join(error.value.messages)
    legajo.refresh_from_db()
    assert not legajo.archivo2
    assert not legajo.archivo3


@pytest.mark.parametrize("archivo,mensaje", _invalidos())
def test_servicio_actualizar_archivos_subsanacion_rechaza_invalido(
    legajo, archivo, mensaje
):
    with pytest.raises(ValidationError) as error:
        LegajoService.actualizar_archivos_subsanacion(legajo, None, archivo, None)

    assert mensaje in " ".join(error.value.messages)
    legajo.refresh_from_db()
    assert not legajo.archivo2


@pytest.mark.parametrize("archivo,mensaje", _invalidos())
def test_servicio_responder_rechaza_invalido(legajo, provincial, archivo, mensaje):
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.save(update_fields=["revision_tecnico"])
    subsanacion = Subsanacion.objects.create(legajo=legajo)
    estado_previo = subsanacion.estado

    with pytest.raises(ValidationError) as error:
        SubsanacionService.responder(
            legajo=legajo, archivos=[_archivo("ok.pdf"), archivo], usuario=provincial
        )

    assert mensaje in " ".join(error.value.messages)
    assert not SubsanacionArchivo.objects.exists()
    subsanacion.refresh_from_db()
    assert subsanacion.estado == estado_previo


def test_servicio_acepta_y_guarda_documentos_validos(legajo, provincial):
    LegajoService.subir_archivos_iniciales(
        legajo,
        None,
        _archivo("a.png", content_type="image/png"),
        _archivo("b.jpg", content_type="image/jpeg"),
    )
    legajo.refresh_from_db()
    assert legajo.archivo2
    assert legajo.archivo3

    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.save(update_fields=["revision_tecnico"])
    Subsanacion.objects.create(legajo=legajo)
    SubsanacionService.responder(
        legajo=legajo, archivos=[_archivo("c.pdf")], usuario=provincial
    )
    archivo = SubsanacionArchivo.objects.get()
    assert archivo.origen == OrigenArchivoSubsanacion.PROVINCIA


# --- Quien ya usaba el validador sigue igual --------------------------------


def test_validar_archivo_complementario_conserva_su_comportamiento():
    with pytest.raises(ValidationError) as error:
        validar_archivo_complementario(_archivo("grande.pdf", b"x" * (MAX_BYTES + 1)))
    assert "supera el tamaño máximo de 10 MB" in error.value.messages[0]

    with pytest.raises(ValidationError) as error:
        validar_archivo_complementario(_archivo("virus.exe"))
    assert "PDF, JPG o PNG" in error.value.messages[0]

    validar_archivo_complementario(_archivo("ok.pdf"))
    validar_documento(_archivo("ok.pdf"))
