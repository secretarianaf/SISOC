"""QR y URL acortada de la Encuesta de satisfacción de CDI (RF-02, RF-03).

La URL acortada es pública y lleva a la encuesta con canal URL; el QR lleva a
la encuesta con canal QR y solo lo obtiene Administrador SIMEPI.
"""

import io

import pytest
import segno
from django.contrib.auth.models import Group, Permission, User
from django.contrib.contenttypes.models import ContentType
from django.test import Client
from django.urls import reverse

from centrodeinfancia.services_encuesta_satisfaccion_qr import TITULO
from core.constants import UserGroups
from users.models import Profile

pytestmark = pytest.mark.django_db

QR = "centrodeinfancia_reportes_encuesta_qr"
ENCUESTA_QR = "http://testserver/centrodeinfancia/encuesta-satisfaccion/?canal=qr"


def _usuario(username, grupo=None, superuser=False):
    permiso, _ = Permission.objects.get_or_create(
        content_type=ContentType.objects.get_for_model(Group),
        codename="role_reportes_cdi",
        defaults={"name": "Reportes CDI"},
    )
    user = User.objects.create_user(username=username, is_superuser=superuser)
    if grupo:
        grupo_db, _ = Group.objects.get_or_create(name=grupo)
        grupo_db.permissions.add(permiso)
        user.groups.add(grupo_db)
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.save()
    return User.objects.get(pk=user.pk)


def _cliente(user):
    client = Client()
    client.force_login(user)
    return client


def _png(url):
    salida = io.BytesIO()
    segno.make(url, error="m").save(salida, kind="png", scale=16, border=4)
    return salida.getvalue()


def test_la_url_acortada_lleva_a_la_encuesta_con_canal_url():
    respuesta = Client().get("/encuesta-cdi/")

    assert reverse("cdi_encuesta_satisfaccion_corta") == "/encuesta-cdi/"
    assert respuesta.status_code == 302
    assert respuesta["Location"] == "/centrodeinfancia/encuesta-satisfaccion/?canal=url"


def test_administrador_simepi_descarga_el_qr_en_png_y_svg():
    client = _cliente(_usuario("admin-simepi", UserGroups.SIMEPI_ADMINISTRADOR))

    png = client.get(reverse(QR), {"formato": "png"})
    svg = client.get(reverse(QR), {"formato": "svg"})

    assert png.status_code == 200
    assert png["Content-Type"] == "image/png"
    # Mismo QR que codifica la dirección de la encuesta con canal QR.
    assert png.content == _png(ENCUESTA_QR)
    assert "encuesta-satisfaccion-cdi-qr.png" in png["Content-Disposition"]
    assert svg["Content-Type"] == "image/svg+xml"
    assert b"<svg" in svg.content
    assert TITULO.encode() in svg.content


def test_sin_formato_valido_devuelve_png():
    client = _cliente(_usuario("root", superuser=True))

    respuesta = client.get(reverse(QR), {"formato": "gif"})

    assert respuesta["Content-Type"] == "image/png"


@pytest.mark.parametrize(
    "grupo",
    [
        UserGroups.SIMEPI_EQUIPO_NACIONAL,
        UserGroups.SIMEPI_AUDITORIA,
        UserGroups.SIMEPI_EGP,
        UserGroups.SIMEPI_ANALISTA_DATOS,
    ],
)
def test_los_demas_perfiles_no_obtienen_el_qr(grupo):
    client = _cliente(_usuario("otro", grupo))

    respuesta = client.get(reverse(QR))
    reportes = client.get(reverse("centrodeinfancia_web_reportes")).json()

    assert respuesta.status_code == 403
    assert reportes["encuesta_qr"] is None
    assert reportes["urls"]["encuesta_qr"] == reverse(QR)


def test_reportes_muestra_el_qr_y_el_enlace_al_administrador():
    client = _cliente(_usuario("admin-simepi", UserGroups.SIMEPI_ADMINISTRADOR))

    pantalla = client.get(reverse("centrodeinfancia_reportes"))
    api = client.get(reverse("centrodeinfancia_web_reportes")).json()

    esperado = {
        "url_corta": "http://testserver/encuesta-cdi/",
        "url_qr": ENCUESTA_QR,
    }
    assert pantalla.context["encuesta_qr"] == esperado
    assert api["encuesta_qr"] == esperado
    html = pantalla.content.decode()
    assert "QR y enlace de la encuesta" in html
    assert f"{reverse(QR)}?formato=svg" in html
