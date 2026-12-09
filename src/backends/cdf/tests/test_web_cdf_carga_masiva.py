"""Web API (G1 v1) y entradas React de la carga masiva de preinscriptos (#3024).

Las pantallas React leen la API, que corre las vistas nativas; las acciones
siguen siendo los POST nativos. Se fija el guard propio del rol de carga
masiva, la proyección de cada pantalla y que las entradas React respondan como
las URLs nativas (403, 404 y redirección de una fila no editable).
"""

import types
from unittest.mock import patch

import pytest
from django.contrib.auth.models import Group, Permission, User
from django.contrib.contenttypes.models import ContentType
from django.contrib.messages import get_messages
from django.test import Client, override_settings
from django.utils import timezone

from centrodefamilia.models import (
    CargaMasivaPreinscriptos,
    Centro,
    EdicionCargaMasivaPreinscriptos,
    FilaCargaMasivaPreinscriptos,
)
from centrodefamilia.web_preview_carga_masiva import (
    cdf_carga_masiva_preview_patterns,
)
from config.urls_all import urlpatterns as monolith_patterns
from core.models import Provincia

INDEX = (
    '<!doctype html><html><head><script type="module" '
    'src="/v2/sisoc/assets/app-1.js"></script></head>'
    '<body><div id="root"></div></body></html>'
)
BASE = "/centrodefamilia/beneficiarios/carga-masiva/"
API = "/api/web/cdf/carga-masiva/"
Estado = FilaCargaMasivaPreinscriptos.Estado

pytestmark = pytest.mark.django_db


def _user(username, *, rol=True, view=True):
    user = User.objects.create_user(username)
    profile = user.profile
    profile.acceso_web = True
    profile.must_change_password = False
    profile.needs_profile_confirmation = False
    profile.save()
    if view:
        user.user_permissions.add(
            Permission.objects.get(
                content_type=ContentType.objects.get_for_model(Centro),
                codename="view_centro",
            )
        )
    if rol:
        permiso, _ = Permission.objects.get_or_create(
            content_type=ContentType.objects.get_for_model(Group),
            codename="role_cdf_carga_masiva",
            defaults={"name": "Cdf Carga Masiva"},
        )
        user.user_permissions.add(permiso)
    return User.objects.get(pk=user.pk)


def _client(user):
    client = Client()
    client.force_login(user)
    return client


def _carga(usuario, estado=CargaMasivaPreinscriptos.Estado.PENDIENTE, **campos):
    return CargaMasivaPreinscriptos.objects.create(
        archivo="centrodefamilia/cargas_masivas/x.xlsx",
        nombre_archivo="preinscriptos.xlsx",
        estado=estado,
        subido_por=usuario,
        **campos,
    )


def _fila(carga, numero, estado=Estado.VALIDA, **campos):
    datos = {
        "cuil": "20417583506",
        "apellido": "Pérez",
        "nombre": "Ana",
        "genero": "m",
        "estado_academico": "si",
        "actividad_preferida": "deportiva; Coro",
        "titular_apellido": "Gómez",
        "titular_nombre": "Luz",
        "titular_cuil": "27353243816",
        "vinculo_parental": "Tutor/Tutora",
        "titular_genero": "Z",
        **campos.pop("datos", {}),
    }
    return FilaCargaMasivaPreinscriptos.objects.create(
        carga=carga, numero_fila=numero, estado=estado, datos=datos, **campos
    )


@pytest.fixture(name="usuario")
def usuario_fixture():
    return _user("carga_cdf")


@pytest.fixture(name="lote")
def lote_fixture(usuario):
    carga = _carga(
        usuario,
        total_filas=3,
        total_validas=1,
        total_advertencias=1,
        total_errores=1,
    )
    _fila(
        carga,
        2,
        Estado.ERROR,
        errores=[
            {"columna": "CUIL preinscripto", "mensaje": "El CUIL no está en el padrón."}
        ],
        advertencias=[{"columna": "Altura", "mensaje": "Debe ser un número entero."}],
    )
    _fila(
        carga,
        3,
        Estado.ADVERTENCIA,
        advertencias=[{"columna": "Altura", "mensaje": "Debe ser un número entero."}],
    )
    _fila(carga, 4, Estado.VALIDA)
    _fila(carga, 5, Estado.VALIDA, quitada=True)
    return carga


def test_api_exige_el_rol_de_carga_masiva(lote):
    fila = lote.filas.get(numero_fila=2)
    solo_view_centro = _client(_user("solo_view", rol=False))
    con_rol_sin_view = _client(_user("rol_sin_view", view=False))
    for url in (
        API,
        f"{API}{lote.pk}/",
        f"{API}{lote.pk}/filas/{fila.pk}/",
        f"{API}{lote.pk}/ediciones/",
    ):
        assert Client().get(url).status_code == 401, url
        assert solo_view_centro.get(url).status_code == 403, url
        # Como la URL nativa: alcanza con el rol, sin view_centro.
        assert con_rol_sin_view.get(url).status_code == 200, url
        assert con_rol_sin_view.post(url).status_code == 405, url


def test_historial_con_acciones_segun_estado(usuario, lote):
    confirmado = _carga(
        usuario,
        CargaMasivaPreinscriptos.Estado.CONFIRMADO,
        confirmado_por=usuario,
        fecha_confirmacion=timezone.now(),
    )
    data = _client(usuario).get(API).json()
    assert data["count"] == 2
    assert data["max_filas"] == 500 and data["max_mb"] == 10
    assert data["urls"]["plantilla"] == f"{BASE}plantilla/"
    assert data["urls"]["subir"] == f"{BASE}subir/"
    por_id = {item["id"]: item for item in data["results"]}
    pendiente = por_id[lote.pk]
    assert pendiente["estado"] == "pendiente"
    assert pendiente["urls"]["eliminar"] == f"{BASE}{lote.pk}/eliminar/"
    assert pendiente["urls"]["comprobante"] is None
    assert pendiente["fecha_confirmacion"] is None
    hecho = por_id[confirmado.pk]
    assert hecho["urls"]["eliminar"] is None
    assert hecho["urls"]["comprobante"] == f"{BASE}{confirmado.pk}/comprobante/"
    assert hecho["confirmado_por"] == usuario.username


def test_historial_pagina_inexistente_es_404(usuario, lote):
    assert _client(usuario).get(API, {"page": "99"}).status_code == 404


def test_vista_previa_con_filtros_contados_y_motivo_para_no_confirmar(usuario, lote):
    lote.renaper_pendientes = 2
    lote.save()
    client = _client(usuario)
    data = client.get(f"{API}{lote.pk}/").json()
    assert [f["valor"] for f in data["filtros"]] == [
        "valida",
        "advertencia",
        "error",
        "quitada",
    ]
    assert [f["cantidad"] for f in data["filtros"]] == [1, 1, 1, 1]
    assert [f["numero_fila"] for f in data["filas"]] == [2, 3, 4]
    assert data["puede_confirmar"] is False
    assert data["motivo_no_confirmar"] == "Falta terminar la verificación con RENAPER"
    assert data["resumen"] is None
    assert data["renaper_pendientes"] == 2
    assert data["urls"]["renaper"] == f"{BASE}{lote.pk}/renaper/"
    assert data["urls"]["errores"] == f"{BASE}{lote.pk}/errores/"
    con_error = data["filas"][0]
    assert con_error["errores"][0]["columna"] == "CUIL preinscripto"
    assert con_error["preinscripto"] == "Pérez, Ana"
    assert con_error["urls"]["editar"].endswith("/editar/")

    quitadas = client.get(f"{API}{lote.pk}/", {"estado": "quitada"}).json()
    assert quitadas["filtro_estado"] == "quitada"
    assert [f["numero_fila"] for f in quitadas["filas"]] == [5]
    assert quitadas["filas"][0]["urls"] == {"editar": None, "quitar": None}


def test_vista_previa_lista_para_confirmar_trae_el_resumen(usuario, lote):
    data = _client(usuario).get(f"{API}{lote.pk}/").json()
    assert data["puede_confirmar"] is True
    assert data["motivo_no_confirmar"] is None
    assert data["resumen"]["rechazadas"] == 1


def test_vista_previa_de_lote_confirmado(usuario):
    carga = _carga(
        usuario,
        CargaMasivaPreinscriptos.Estado.CONFIRMADO,
        confirmado_por=usuario,
        fecha_confirmacion=timezone.now(),
        total_filas=1,
        total_errores=1,
    )
    _fila(carga, 2, Estado.ERROR)
    data = _client(usuario).get(f"{API}{carga.pk}/").json()
    assert data["urls"]["confirmar"] is None
    assert data["urls"]["eliminar"] is None
    assert data["urls"]["deshacer"] == f"{BASE}{carga.pk}/deshacer/"
    assert data["urls"]["comprobante"] == f"{BASE}{carga.pk}/comprobante/"
    assert data["filas"][0]["resultado"] == {"texto": "Rechazada", "url": None}
    assert data["filas"][0]["urls"]["editar"] is None
    assert _client(usuario).get(f"{API}999999/").status_code == 404


def test_edicion_de_fila_con_listas_que_conservan_el_valor_guardado(usuario, lote):
    Provincia.objects.create(nombre="Buenos Aires")
    fila = lote.filas.get(numero_fila=2)
    data = _client(usuario).get(f"{API}{lote.pk}/filas/{fila.pk}/").json()
    campos = {
        campo["clave"]: campo
        for seccion in data["secciones"]
        for campo in seccion["campos"]
    }
    # Todas las columnas de la plantilla, una sola vez.
    assert len(campos) == 51
    assert data["preinscripto"] == "Pérez, Ana"
    assert [o["nivel"] for o in data["observaciones"]] == ["error", "advertencia"]
    assert data["observaciones"][0]["clave"] == "cuil"

    genero = campos["genero"]
    assert genero["control"] == "select"
    # «m» coincide con «M»: la opción conserva el texto guardado.
    assert {"valor": "m", "etiqueta": "M"} in genero["opciones"]
    assert campos["estado_academico"]["opciones"][0] == {
        "valor": "si",
        "etiqueta": "Sí",
    }
    # Un valor que no coincide con ninguna opción se ofrece marcado.
    assert campos["titular_genero"]["opciones"][0] == {
        "valor": "Z",
        "etiqueta": "Z (valor no válido)",
    }

    actividad = campos["actividad_preferida"]
    assert actividad["control"] == "multiple"
    assert actividad["seleccionadas"] == ["Deportiva"]
    assert actividad["no_reconocidas"] == ["Coro"]
    assert campos["fecha_nacimiento"]["control"] == "fecha"
    assert campos["cuil"]["control"] == "numero"
    assert campos["cuil"]["errores"] == ["El CUIL no está en el padrón."]
    assert campos["altura"]["advertencias"] == ["Debe ser un número entero."]
    assert campos["altura"]["errores"] == []
    assert "Buenos Aires" in campos["provincia"]["sugerencias"]
    assert data["urls"]["guardar"] == f"{BASE}{lote.pk}/filas/{fila.pk}/editar/"


def test_fila_no_editable_redirige_al_lote_con_el_mensaje(usuario, lote):
    client = _client(usuario)
    quitada = lote.filas.get(numero_fila=5)
    respuesta = client.get(f"{API}{lote.pk}/filas/{quitada.pk}/")
    assert respuesta.json() == {"redirect": f"{BASE}{lote.pk}/"}
    mensajes = client.get(f"{API}{lote.pk}/").json()["messages"]
    assert mensajes == [{"message": "La fila fue quitada del lote.", "level": "error"}]
    otra = _carga(usuario)
    assert client.get(f"{API}{otra.pk}/filas/{quitada.pk}/").status_code == 404


def test_ediciones_paginadas(usuario, lote):
    fila = lote.filas.get(numero_fila=2)
    for n in range(51):
        EdicionCargaMasivaPreinscriptos.objects.create(
            carga=lote,
            fila=fila,
            usuario=usuario,
            columna="Altura",
            valor_anterior=str(n),
            valor_nuevo=str(n + 1),
        )
    client = _client(usuario)
    data = client.get(f"{API}{lote.pk}/ediciones/").json()
    assert (data["count"], data["pages"], len(data["results"])) == (51, 2, 50)
    assert data["results"][0]["numero_fila"] == 2
    assert data["urls"]["detalle"] == f"{BASE}{lote.pk}/"
    assert (
        len(client.get(f"{API}{lote.pk}/ediciones/", {"page": 2}).json()["results"])
        == 1
    )


def test_guardar_fila_avisa_como_quedo(usuario, lote):
    fila = lote.filas.get(numero_fila=4)
    client = _client(usuario)
    # El padrón es una tabla externa: la revalidación lo consulta simulado.
    with patch(
        "centrodefamilia.services.carga_masiva.validacion.buscar_en_padron",
        return_value={},
    ):
        respuesta = client.post(
            f"{BASE}{lote.pk}/filas/{fila.pk}/editar/", {"barrio": "Centro"}
        )
    assert respuesta.status_code == 302
    texto = [str(m) for m in get_messages(respuesta.wsgi_request)][0]
    assert texto.startswith("Fila 4: se guardó 1 cambio.")
    fila.refresh_from_db()
    assert texto.endswith(
        {
            Estado.VALIDA: "La fila quedó válida.",
            Estado.ADVERTENCIA: "La fila quedó válida, con advertencias.",
            Estado.ERROR: "La fila sigue con error: revise los motivos.",
        }[fila.estado]
    )


def test_entradas_react_conservan_las_guardas_nativas(tmp_path, usuario, lote):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text(INDEX, encoding="utf-8")
    module = types.ModuleType("cdf_carga_masiva_preview_urls")
    module.urlpatterns = cdf_carga_masiva_preview_patterns(tmp_path) + list(
        monolith_patterns
    )
    client = _client(usuario)
    sin_rol = _client(_user("sin_rol", rol=False))
    fila = lote.filas.get(numero_fila=2)
    quitada = lote.filas.get(numero_fila=5)
    for url in (
        BASE,
        f"{BASE}{lote.pk}/",
        f"{BASE}{lote.pk}/filas/{fila.pk}/editar/",
        f"{BASE}{lote.pk}/ediciones/",
    ):
        with override_settings(ROOT_URLCONF=module):
            entrada = client.get(url)
        assert entrada.status_code == 200, url
        assert '/centrodefamilia/react/assets/app-1.js"' in entrada.content.decode()
        assert "no-store" in entrada["Cache-Control"]
    for cliente, url, params in (
        (Client(), BASE, {}),
        (sin_rol, BASE, {}),
        (sin_rol, f"{BASE}{lote.pk}/", {}),
        (client, BASE, {"page": "99"}),
        (client, f"{BASE}999999/", {}),
        (client, f"{BASE}{lote.pk}/filas/999999/editar/", {}),
        (client, f"{BASE}{lote.pk}/filas/{quitada.pk}/editar/", {}),
        (client, f"{BASE}999999/ediciones/", {}),
    ):
        nativa = cliente.get(url, params)
        with override_settings(ROOT_URLCONF=module):
            react = cliente.get(url, params)
        assert (react.status_code, react.get("Location")) == (
            nativa.status_code,
            nativa.get("Location"),
        ), (url, params)


def _guardar(client, carga, fila, **extra):
    with patch(
        "centrodefamilia.services.carga_masiva.validacion.buscar_en_padron",
        return_value={},
    ):
        return client.post(
            f"{BASE}{carga.pk}/filas/{fila.pk}/editar/", {"barrio": "Centro", **extra}
        )


def test_guardar_y_seguir_va_a_la_proxima_fila_con_error(usuario):
    carga = _carga(usuario)
    # Sin padrón ni datos completos, todas las filas quedan con error al revalidar.
    filas = [_fila(carga, numero, Estado.ERROR) for numero in (2, 3, 4)]
    _fila(carga, 5, Estado.ERROR, quitada=True)
    client = _client(usuario)
    assert (
        client.get(f"{API}{carga.pk}/filas/{filas[0].pk}/").json()["otras_con_error"]
        == 2
    )

    respuesta = _guardar(client, carga, filas[0], siguiente="1")
    assert respuesta["Location"] == f"{BASE}{carga.pk}/filas/{filas[1].pk}/editar/"
    # Desde la última vuelve a la primera; nunca a una quitada ni a la misma.
    respuesta = _guardar(client, carga, filas[2], siguiente="1")
    assert respuesta["Location"] == f"{BASE}{carga.pk}/filas/{filas[0].pk}/editar/"
    # Sin «siguiente», el guardado sigue volviendo al lote.
    assert _guardar(client, carga, filas[0])["Location"] == f"{BASE}{carga.pk}/"


def test_guardar_y_seguir_sin_otras_filas_con_error_vuelve_al_lote(usuario):
    carga = _carga(usuario)
    fila = _fila(carga, 2, Estado.ERROR)
    client = _client(usuario)
    assert (
        client.get(f"{API}{carga.pk}/filas/{fila.pk}/").json()["otras_con_error"] == 0
    )
    respuesta = _guardar(client, carga, fila, siguiente="1")
    assert respuesta["Location"] == f"{BASE}{carga.pk}/"
    textos = [str(m) for m in get_messages(respuesta.wsgi_request)]
    assert "No quedan otras filas con error en el lote." in textos
