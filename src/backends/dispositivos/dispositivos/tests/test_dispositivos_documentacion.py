"""Authorized delivery of the Dispositivo documents (#3068).

The files are not linked through ``/media/``: every link points to the native
route, which applies the URL permission and the territorial scope.
"""

import pytest
from django.contrib.auth.models import Permission, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse

from core.models import Municipio, Provincia
from dispositivos.models import Dispositivo
from dispositivos.views import build_detalle_secciones
from users.models import Profile, ProfileTerritorialScope

CAMPO = "documentacion_dispositivo_adicional_2"
PNG = b"\x89PNG\r\n\x1a\nimagen"


@pytest.fixture
def geo(db):
    provincia = Provincia.objects.create(nombre="Buenos Aires")
    otra = Provincia.objects.create(nombre="Cordoba")
    return {
        "provincia": provincia,
        "municipio": Municipio.objects.create(nombre="La Plata", provincia=provincia),
        "otra_provincia": otra,
        "otro_municipio": Municipio.objects.create(nombre="Capital", provincia=otra),
    }


def _usuario(username, *codenames):
    user = User.objects.create_user(username=username, password="test1234")
    user.user_permissions.add(
        *Permission.objects.filter(
            content_type__app_label="dispositivos", codename__in=codenames
        )
    )
    return user


def _dispositivo(geo, **archivos):
    dispositivo = Dispositivo.objects.create(
        nombre_institucion="Hogar Norte",
        tipo_gestion="estatal",
        cuit_institucion="20123456789",
        provincia=geo["provincia"],
        municipio=geo["municipio"],
        calle="Calle 1",
        altura="100",
        telefono_prefijo="221",
        telefono_numero="9876543",
        responsable_nombre_completo="Ana Lopez",
        responsable_dni="12345678",
        tipo_dispositivo="refugio",
        modalidad_funcionamiento="permanente",
        capacidad_total_plazas="0_15",
    )
    for campo, (nombre, contenido) in archivos.items():
        getattr(dispositivo, campo).save(
            nombre, SimpleUploadedFile(nombre, contenido), save=True
        )
    return dispositivo


def _ruta(dispositivo, campo=CAMPO):
    return reverse("dispositivos_documentacion", args=[dispositivo.pk, campo])


def _contenido(response):
    return b"".join(response.streaming_content)


def test_viewer_receives_the_image_inline_with_safe_headers(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    client.force_login(_usuario("lector", "view_dispositivo"))

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 200
    assert _contenido(response) == PNG
    assert response["Content-Type"] == "image/png"
    assert response["Content-Disposition"].startswith("inline;")
    assert "foto.png" in response["Content-Disposition"]
    assert response["X-Content-Type-Options"] == "nosniff"
    assert "private" in response["Cache-Control"]


def test_pdf_is_served_as_pdf(client, geo):
    dispositivo = _dispositivo(
        geo, documentacion_dispositivo=("acta.pdf", b"%PDF-1.4 acta")
    )
    client.force_login(_usuario("lector", "view_dispositivo"))

    response = client.get(_ruta(dispositivo, "documentacion_dispositivo"))

    assert response.status_code == 200
    assert response["Content-Type"] == "application/pdf"
    assert _contenido(response) == b"%PDF-1.4 acta"


def test_unexpected_extension_is_downloaded_not_rendered(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("pagina.html", b"<script>x</script>")})
    client.force_login(_usuario("lector", "view_dispositivo"))

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 200
    assert response["Content-Type"] == "application/octet-stream"
    assert response["Content-Disposition"].startswith("attachment;")


def test_editor_without_view_permission_can_open_the_saved_file(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    client.force_login(_usuario("editor", "change_dispositivo"))

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 200
    assert _contenido(response) == PNG


def test_anonymous_user_is_rejected(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 403


def test_user_without_dispositivo_permissions_is_rejected(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    client.force_login(_usuario("sin-permiso", "ver_mapa_dispositivo"))

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 403


def test_user_outside_the_territorial_scope_gets_404(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    user = _usuario("provincial", "view_dispositivo")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(
        profile=profile,
        provincia=geo["otra_provincia"],
        municipio=geo["otro_municipio"],
    )
    client.force_login(user)

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 404


@pytest.mark.parametrize("campo", ["observaciones_adicionales", "documentacion_x"])
def test_only_document_fields_can_be_requested(client, geo, campo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    client.force_login(_usuario("lector", "view_dispositivo"))

    response = client.get(_ruta(dispositivo, campo))

    assert response.status_code == 404


def test_empty_slot_gets_404(client, geo):
    dispositivo = _dispositivo(geo)
    client.force_login(_usuario("lector", "view_dispositivo"))

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 404


def test_missing_file_on_disk_gets_404(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    getattr(dispositivo, CAMPO).storage.delete(getattr(dispositivo, CAMPO).name)
    client.force_login(_usuario("lector", "view_dispositivo"))

    response = client.get(_ruta(dispositivo))

    assert response.status_code == 404


def test_only_get_and_head_are_allowed(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    client.force_login(_usuario("lector", "view_dispositivo"))

    assert client.post(_ruta(dispositivo)).status_code == 405
    assert client.head(_ruta(dispositivo)).status_code == 200


def test_detail_sections_link_the_authorized_route(geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})

    items = {
        item["label"]: item["value"]
        for seccion in build_detalle_secciones(dispositivo)
        for item in seccion["items"]
        if item.get("kind") == "file"
    }

    assert items["Documentación adicional 2"] == {
        "name": "foto.png",
        "url": _ruta(dispositivo),
    }
    assert items["Documentación del dispositivo"] is None


def test_native_detail_page_never_links_media(client, geo):
    dispositivo = _dispositivo(geo, **{CAMPO: ("foto.png", PNG)})
    client.force_login(_usuario("lector", "view_dispositivo"))

    content = client.get(reverse("dispositivos_detalle", args=[dispositivo.pk]))
    html = content.content.decode()

    assert content.status_code == 200
    assert f'href="{_ruta(dispositivo)}"' in html
    assert "/media/dispositivos/" not in html


def test_native_edit_page_never_links_media(client, geo):
    dispositivo = _dispositivo(
        geo,
        documentacion_dispositivo=("acta.pdf", b"%PDF-1.4"),
        **{CAMPO: ("foto.png", PNG)},
    )
    client.force_login(_usuario("editor", "change_dispositivo"))

    response = client.get(reverse("dispositivos_editar", args=[dispositivo.pk]))
    html = response.content.decode()

    assert response.status_code == 200
    assert f'href="{_ruta(dispositivo)}"' in html
    assert f'href="{_ruta(dispositivo, "documentacion_dispositivo")}"' in html
    assert "/media/dispositivos/" not in html
