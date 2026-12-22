"""Papelera en el despliegue por verticales (#2864).

El core no instala las apps de los backends (``config/backends.json``): les pide
sus borrados por ``/interno/papelera/``. Acá el core se simula dejándole solo
los modelos del kernel y el backend de Centro de Familia responde con su URLconf
real, detrás de un transporte falso que reemplaza a ``requests``.
"""

import json
from datetime import datetime, timezone
from functools import partial
from urllib.parse import urlencode

import pytest
import requests
from django.apps import apps
from django.contrib.auth import get_user_model
from django.contrib.messages import get_messages
from django.test import Client, override_settings
from django.urls import reverse

from centrodefamilia.models import Actividad, Categoria
from ciudadanos.models import Ciudadano
from core.soft_delete import SoftDeleteModelMixin
from core.internal_services import RespuestaInterna
from core.soft_delete.registry import iter_modelos_propios, iter_soft_delete_models
from core.soft_delete.remoto import consultar_backends

pytestmark = pytest.mark.django_db

ORIGEN_CDF = "http://backend_cdf:8000"
# Sin prefijos: el URLconf del core no suma rutas de proxy en estos tests.
CORE_DESPLEGADO = {
    "SISOC_BACKENDS": {"cdf": {"origin": ORIGEN_CDF, "url_prefixes": ()}}
}
BACKEND_CDF = {
    "SISOC_BACKEND": "cdf",
    "SISOC_BACKENDS": {},
    "ROOT_URLCONF": "cdf_runtime.urls",
}
CLAVE_CATEGORIA = "centrodefamilia.Categoria"
INTERNO = "/interno/papelera/"


class _RespuestaBackend:
    """Lo que ``core.internal_services`` usa de ``requests.Response``."""

    def __init__(self, respuesta):
        self.status_code = respuesta.status_code
        self._respuesta = respuesta

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def json(self):
        return json.loads(self._respuesta.content)


def _atender_como_backend(metodo, url, headers, *, backend=BACKEND_CDF, **opciones):
    """El pedido del core llega al backend con cookies y CSRF reales."""
    assert url.startswith(ORIGEN_CDF)
    assert opciones["allow_redirects"] is False
    extra = {"HTTP_COOKIE": headers.get("cookie", "")}
    if "x-csrftoken" in headers:
        extra["HTTP_X_CSRFTOKEN"] = headers["x-csrftoken"]
    cuerpo = opciones.get("json")
    with override_settings(**backend):
        respuesta = Client(enforce_csrf_checks=True).generic(
            metodo,
            url[len(ORIGEN_CDF) :],
            data=json.dumps(cuerpo) if cuerpo is not None else "",
            content_type="application/json",
            QUERY_STRING=urlencode(opciones.get("params") or {}),
            **extra,
        )
    return _RespuestaBackend(respuesta)


def _solo_modelos_del_kernel():
    return {
        f"{model._meta.app_label}.{model.__name__}": model
        for model in iter_soft_delete_models()
        if model._meta.app_label in {"ciudadanos", "organizaciones"}
    }


@pytest.fixture(name="core")
def core_fixture(monkeypatch):
    """Cliente superusuario de un core desplegado, con el backend de CDF en pie."""
    monkeypatch.setattr(
        "core.trash_views._soft_models_by_key", _solo_modelos_del_kernel
    )
    monkeypatch.setattr(
        "core.internal_services.requests.request", _atender_como_backend
    )
    superusuario = get_user_model().objects.create_superuser(
        username="super_papelera", email="super@papelera.test", password="x"
    )
    cliente = Client(enforce_csrf_checks=True)
    cliente.force_login(superusuario)
    with override_settings(**CORE_DESPLEGADO):
        yield cliente


@pytest.fixture(name="quien_borra")
def quien_borra_fixture():
    return get_user_model().objects.create_user(
        username="quien_borra_cdf", password="x", first_name="Quien", last_name="Borra"
    )


def _categoria_eliminada(nombre, usuario):
    categoria = Categoria.objects.create(nombre=nombre)
    categoria.delete(user=usuario, cascade=True)
    return Categoria.all_objects.get(pk=categoria.pk)


def _ciudadano_eliminado(usuario):
    ciudadano = Ciudadano.objects.create(
        nombre="Kernel", apellido="Papelera", documento=30999111
    )
    ciudadano.delete(user=usuario, cascade=True)
    return Ciudadano.all_objects.get(pk=ciudadano.pk)


def _url(nombre, pk, app_label="centrodefamilia", model_name="categoria"):
    return reverse(
        nombre, kwargs={"app_label": app_label, "model_name": model_name, "pk": pk}
    )


def _csrf(cliente):
    """Token del formulario de confirmación, como lo envía el navegador."""
    cliente.get(reverse("papelera_list"))
    return cliente.cookies["csrftoken"].value


# --- Registro de modelos ---------------------------------------------------


def test_todo_modelo_con_borrado_logico_entra_en_la_papelera():
    esperados = {
        model for model in apps.get_models() if issubclass(model, SoftDeleteModelMixin)
    }
    registrados = set(iter_soft_delete_models())

    assert esperados and esperados <= registrados
    # Módulos que la lista fija del kernel nunca había incluido.
    assert {"VAT", "ver_para_ser_libre", "datacalle", "inspecciones"} <= {
        model._meta.app_label for model in registrados
    }


def test_un_backend_solo_informa_los_modelos_de_sus_apps():
    with override_settings(SISOC_BACKEND="cdf"):
        etiquetas = {model._meta.app_label for model in iter_modelos_propios()}

    assert etiquetas == {"centrodefamilia"}


# --- Contrato interno, del lado del backend ---------------------------------


def test_contrato_interno_exige_superusuario(quien_borra):
    eliminada = _categoria_eliminada("Categoria Privada", quien_borra)
    rutas = (INTERNO, f"{INTERNO}centrodefamilia/categoria/{eliminada.pk}/")
    comun = Client()
    comun.force_login(quien_borra)

    with override_settings(**BACKEND_CDF):
        for ruta in rutas:
            assert Client().get(ruta).status_code == 401
            assert comun.get(ruta).status_code == 403
        restauracion = comun.post(
            rutas[1], json.dumps({"confirmed": "1"}), content_type="application/json"
        )

    assert restauracion.status_code == 403
    assert Categoria.all_objects.get(pk=eliminada.pk).deleted_at is not None


def test_contrato_interno_no_responde_por_modelos_del_kernel(quien_borra):
    ciudadano = _ciudadano_eliminado(quien_borra)
    superusuario = get_user_model().objects.create_superuser(
        username="super_interno", email="s@i.test", password="x"
    )
    cliente = Client()
    cliente.force_login(superusuario)

    with override_settings(**BACKEND_CDF):
        listado = cliente.get(INTERNO).json()
        ajeno = cliente.get(INTERNO, {"model": "ciudadanos.Ciudadano"}).json()
        preview = cliente.get(f"{INTERNO}ciudadanos/ciudadano/{ciudadano.pk}/")
        restauracion = cliente.post(
            f"{INTERNO}ciudadanos/ciudadano/{ciudadano.pk}/",
            json.dumps({"confirmed": "1"}),
            content_type="application/json",
        )

    assert {m["key"].split(".")[0] for m in listado["modelos"]} == {"centrodefamilia"}
    assert all(f["app_label"] == "centrodefamilia" for f in listado["filas"])
    assert ajeno["filas"] == [] and ajeno["total"] == 0
    assert preview.status_code == 404
    assert restauracion.status_code == 404
    assert Ciudadano.all_objects.get(pk=ciudadano.pk).deleted_at is not None


def test_contrato_interno_no_restaura_sin_confirmacion(quien_borra):
    eliminada = _categoria_eliminada("Categoria Sin Confirmar", quien_borra)
    superusuario = get_user_model().objects.create_superuser(
        username="super_confirma", email="s@c.test", password="x"
    )
    cliente = Client()
    cliente.force_login(superusuario)

    with override_settings(**BACKEND_CDF):
        respuesta = cliente.post(
            f"{INTERNO}centrodefamilia/categoria/{eliminada.pk}/",
            json.dumps({}),
            content_type="application/json",
        )

    assert respuesta.status_code == 400
    assert Categoria.all_objects.get(pk=eliminada.pk).deleted_at is not None


# --- Papelera del core desplegado -------------------------------------------


def test_listado_combina_los_borrados_del_kernel_y_de_los_backends(core, quien_borra):
    ciudadano = _ciudadano_eliminado(quien_borra)
    categoria = _categoria_eliminada("Categoria Remota", quien_borra)

    respuesta = core.get(reverse("papelera_list"))

    assert respuesta.status_code == 200
    filas = respuesta.context["rows"]
    # La más reciente primero, sin importar el proceso que la informa.
    assert [(f["app_label"], f["pk"]) for f in filas] == [
        ("centrodefamilia", categoria.pk),
        ("ciudadanos", ciudadano.pk),
    ]
    assert filas[0]["label"] == str(categoria)
    assert filas[0]["deleted_by"] == "Quien Borra"
    assert respuesta.context["page_obj"].paginator.count == 2
    claves = [
        clave for clave, _ in respuesta.context["filter_form"].fields["model"].choices
    ]
    assert CLAVE_CATEGORIA in claves and "ciudadanos.Ciudadano" in claves
    assert _url("papelera_preview_restore", categoria.pk) in respuesta.content.decode()


def test_listado_filtra_y_pagina_un_modelo_de_un_backend(core, quien_borra):
    _ciudadano_eliminado(quien_borra)
    eliminadas = [
        _categoria_eliminada(f"Categoria Pagina {indice:02d}", quien_borra)
        for indice in range(30)
    ]
    _categoria_eliminada("Otra Cosa", quien_borra)

    respuesta = core.get(
        reverse("papelera_list"),
        {"model": CLAVE_CATEGORIA, "q": "Categoria Pagina", "page": 2},
    )

    pagina = respuesta.context["page_obj"]
    assert respuesta.context["selected_model_label"] == "Categorías"
    assert (pagina.paginator.count, pagina.number, pagina.paginator.num_pages) == (
        30,
        2,
        2,
    )
    # La página 2 trae las 5 más viejas de las 30 que coinciden.
    assert sorted(f["pk"] for f in respuesta.context["rows"]) == sorted(
        c.pk for c in eliminadas[:5]
    )


def test_listado_de_un_modelo_del_kernel_no_trae_filas_de_backends(core, quien_borra):
    ciudadano = _ciudadano_eliminado(quien_borra)
    _categoria_eliminada("Categoria Ajena", quien_borra)

    respuesta = core.get(reverse("papelera_list"), {"model": "ciudadanos.Ciudadano"})

    assert [(f["app_label"], f["pk"]) for f in respuesta.context["rows"]] == [
        ("ciudadanos", ciudadano.pk)
    ]


def test_modelo_desconocido_lista_todos_como_el_listado_nativo(core, quien_borra):
    ciudadano = _ciudadano_eliminado(quien_borra)
    categoria = _categoria_eliminada("Categoria Visible", quien_borra)

    respuesta = core.get(reverse("papelera_list"), {"model": "noexiste.Modelo"})

    assert respuesta.context["show_all_models"] is True
    assert {(f["app_label"], f["pk"]) for f in respuesta.context["rows"]} == {
        ("centrodefamilia", categoria.pk),
        ("ciudadanos", ciudadano.pk),
    }


def test_vista_previa_de_un_registro_de_un_backend(core, quien_borra):
    categoria = _categoria_eliminada("Categoria Preview", quien_borra)

    respuesta = core.get(_url("papelera_preview_restore", categoria.pk))

    assert respuesta.status_code == 200
    registro = respuesta.context["registro"]
    assert registro["id"] == categoria.pk
    assert registro["label"] == str(categoria)
    assert registro["total_afectados"] >= 1
    assert respuesta.context["restore_url"] == _url("papelera_restore", categoria.pk)
    assert "Categoria Preview" in respuesta.content.decode()


def test_vista_previa_de_un_registro_inexistente_en_el_backend_es_404(core):
    assert core.get(_url("papelera_preview_restore", 999999)).status_code == 404


def test_vista_previa_local_muestra_los_campos_como_texto(core, quien_borra):
    ciudadano = _ciudadano_eliminado(quien_borra)
    texto = "Ejemplo <nota> & detalle"
    Ciudadano.all_objects.filter(pk=ciudadano.pk).update(nombre=texto)

    respuesta = core.get(
        _url("papelera_preview_restore", ciudadano.pk, "ciudadanos", "ciudadano")
    )
    api = core.get(
        f"/api/web/core/papelera/restaurar/ciudadanos/ciudadano/{ciudadano.pk}/"
    )

    assert respuesta.status_code == 200
    assert "Ejemplo &lt;nota&gt; &amp; detalle</div>" in respuesta.content.decode()
    assert api.status_code == 200
    assert {"label": "Nombre", "value": texto} in api.json()["details"]


def test_restaurar_un_registro_de_un_backend_desde_el_formulario(core, quien_borra):
    categoria = _categoria_eliminada("Categoria Restaurada", quien_borra)

    respuesta = core.post(
        _url("papelera_restore", categoria.pk),
        {"confirmed": "1", "csrfmiddlewaretoken": _csrf(core)},
    )

    assert respuesta.status_code == 302
    assert (
        respuesta["Location"] == f"{reverse('papelera_list')}?model={CLAVE_CATEGORIA}"
    )
    assert Categoria.objects.filter(pk=categoria.pk).exists()
    assert [str(m) for m in get_messages(respuesta.wsgi_request)] == [
        "Restauración completada. Registros restaurados: 1."
    ]


def test_restaurar_sin_confirmar_vuelve_a_la_vista_previa(core, quien_borra):
    categoria = _categoria_eliminada("Categoria Sin Confirmar Core", quien_borra)

    respuesta = core.post(
        _url("papelera_restore", categoria.pk), {"csrfmiddlewaretoken": _csrf(core)}
    )

    assert respuesta.status_code == 302
    assert respuesta["Location"] == _url("papelera_preview_restore", categoria.pk)
    assert Categoria.all_objects.get(pk=categoria.pk).deleted_at is not None


def test_api_web_lista_previsualiza_y_restaura_registros_de_backends(core, quien_borra):
    categoria = _categoria_eliminada("Categoria React", quien_borra)
    restaurar = (
        f"/api/web/core/papelera/restaurar/centrodefamilia/categoria/{categoria.pk}/"
    )

    listado = core.get("/api/web/core/papelera/", {"model": CLAVE_CATEGORIA}).json()
    preview = core.get(restaurar).json()
    restauracion = core.post(
        restaurar,
        urlencode({"confirmed": "1"}),
        content_type="application/x-www-form-urlencoded",
        HTTP_X_CSRFTOKEN=core.cookies["csrftoken"].value,
    )

    assert [f["id"] for f in listado["rows"]] == [categoria.pk]
    assert listado["rows"][0]["deleted_by"] == "Quien Borra"
    assert listado["rows"][0]["restore_url"].startswith(
        _url("papelera_preview_restore", categoria.pk)
    )
    assert preview["label"] == str(categoria)
    assert preview["restore_url"] == _url("papelera_restore", categoria.pk)
    assert restauracion.status_code == 200
    assert restauracion.json() == {
        "ok": True,
        "redirect": f"/papelera/?model={CLAVE_CATEGORIA}",
    }
    assert Categoria.objects.filter(pk=categoria.pk).exists()


# --- Backend caído -----------------------------------------------------------


@pytest.fixture(name="backend_caido")
def backend_caido_fixture(monkeypatch):
    def _sin_conexion(*args, **kwargs):
        raise requests.ConnectionError("backend_cdf caído")

    monkeypatch.setattr("core.internal_services.requests.request", _sin_conexion)


def test_con_un_backend_caido_el_listado_muestra_el_resto_y_avisa(
    core, backend_caido, quien_borra
):
    ciudadano = _ciudadano_eliminado(quien_borra)
    _categoria_eliminada("Categoria Inalcanzable", quien_borra)

    respuesta = core.get(reverse("papelera_list"))

    assert respuesta.status_code == 200
    assert [(f["app_label"], f["pk"]) for f in respuesta.context["rows"]] == [
        ("ciudadanos", ciudadano.pk)
    ]
    assert [str(m) for m in get_messages(respuesta.wsgi_request)] == [
        "No se pudieron consultar los registros eliminados de: cdf. "
        "Reintentá en unos minutos."
    ]


def test_con_el_backend_caido_restaurar_no_da_por_hecha_la_operacion(
    core, quien_borra, monkeypatch
):
    categoria = _categoria_eliminada("Categoria Incierta", quien_borra)
    token = _csrf(core)

    def _sin_conexion(*args, **kwargs):
        raise requests.Timeout("backend_cdf no respondió")

    monkeypatch.setattr("core.internal_services.requests.request", _sin_conexion)
    respuesta = core.post(
        _url("papelera_restore", categoria.pk),
        {"confirmed": "1", "csrfmiddlewaretoken": token},
    )
    llamadas = 0

    def _sin_conexion(*args, **kwargs):
        nonlocal llamadas
        llamadas += 1
        raise requests.Timeout("backend_cdf no respondió")

    monkeypatch.setattr("core.internal_services.requests.request", _sin_conexion)
    api = core.post(
        f"/api/web/core/papelera/restaurar/centrodefamilia/categoria/{categoria.pk}/",
        {"confirmed": "1", "csrfmiddlewaretoken": token},
    )

    assert respuesta.status_code == 302
    assert respuesta["Location"] == reverse("papelera_list")
    assert [str(m) for m in get_messages(respuesta.wsgi_request)] == [
        "El módulo dueño del registro no respondió. Revisá la papelera antes de "
        "reintentar."
    ]
    assert api.status_code == 503
    assert llamadas == 1
    assert Categoria.all_objects.get(pk=categoria.pk).deleted_at is not None


# --- Varios backends ---------------------------------------------------------


def test_consulta_a_varios_backends_suma_los_sanos_e_informa_los_que_fallan(
    monkeypatch, rf
):
    fila = {
        "pk": 7,
        "label": "Centro VAT",
        "app_label": "VAT",
        "model_name": "centro",
        "model_label": "Centro",
        "deleted_at": "2026-11-30T10:00:00+00:00",
        "deleted_by": None,
    }
    respuestas = {
        # Sano.
        "VAT": RespuestaInterna(
            200,
            {
                "modelos": [{"key": "VAT.Centro", "label": "C (VAT)", "plural": "C"}],
                "filas": [fila],
                "total": 1,
            },
        ),
        # Responde, pero con filas de una app que no es suya: no se confía.
        "centrodefamilia": RespuestaInterna(
            200, {"modelos": [], "filas": [{**fila, "pk": 8}], "total": 1}
        ),
        # Forma inválida.
        "celiaquia": RespuestaInterna(200, {"modelos": [], "filas": "x", "total": 0}),
        # Caído.
        "pas": RespuestaInterna(503, None),
    }
    pedidos = []

    def _pedir(_request, app_label, path, *, params):
        pedidos.append((app_label, path, params))
        return respuestas[app_label]

    monkeypatch.setattr("core.soft_delete.remoto.pedir_json_interno", _pedir)
    backends = {
        nombre: {"origin": "http://x"} for nombre in ("vat", "cdf", "celiaquia", "pas")
    }

    with override_settings(SISOC_BACKENDS=backends):
        resultado = consultar_backends(rf.get("/papelera/"), {"q": "centro"})

    assert sorted(pedidos) == sorted(
        (app, INTERNO, {"q": "centro"})
        for app in ("VAT", "centrodefamilia", "celiaquia", "pas")
    )
    assert resultado.consultados == 4
    assert resultado.modelos == [("VAT.Centro", "C (VAT)", "C")]
    assert [f["pk"] for f in resultado.filas] == [7]
    assert resultado.filas[0]["deleted_at"].isoformat() == "2026-11-30T10:00:00+00:00"
    assert resultado.total == 1
    assert resultado.no_disponibles == ["cdf", "celiaquia", "pas"]


def test_listado_remoto_mantiene_orden_total_entre_paginas(
    core, monkeypatch, quien_borra
):
    categoria_mas_nueva = Categoria.objects.create(pk=91042, nombre="Categoria nueva")
    categoria_anterior = Categoria.objects.create(pk=91041, nombre="Categoria anterior")
    actividad = Actividad.objects.create(
        pk=91041, nombre="Actividad", categoria=categoria_anterior
    )
    fecha = datetime(2026, 11, 30, 10, tzinfo=timezone.utc)
    Categoria.all_objects.filter(
        pk__in=[categoria_mas_nueva.pk, categoria_anterior.pk]
    ).update(deleted_at=fecha, deleted_by=quien_borra)
    Actividad.all_objects.filter(pk=actividad.pk).update(
        deleted_at=fecha, deleted_by=quien_borra
    )
    monkeypatch.setattr(
        "core.trash_views.iter_modelos_propios", lambda: [Categoria, Actividad]
    )
    monkeypatch.setattr("core.trash_views.TrashListView.paginate_by", 1)

    paginas = [
        core.get("/api/web/core/papelera/", {"page": numero}).json()["rows"]
        for numero in (1, 2, 3)
    ]

    assert [fila["label"] for filas in paginas for fila in filas] == [
        "Categoria nueva",
        "Actividad",
        "Categoria anterior",
    ]


def test_papelera_datacalle_uuid(core, quien_borra, monkeypatch):
    from core.models import Provincia
    from datacalle.models import Encuesta, Relevamiento

    backend = {
        **BACKEND_CDF,
        "SISOC_BACKEND": "dispositivos",
        "ROOT_URLCONF": "dispositivos_runtime.urls",
    }
    monkeypatch.setattr(
        "core.internal_services.requests.request",
        partial(_atender_como_backend, backend=backend),
    )
    operativo = Relevamiento.objects.create(
        provincia=Provincia.objects.create(nombre="Prueba"),
        denominacion="Operativo de prueba",
        fecha_inicio="2026-01-01",
        fecha_fin="2026-01-02",
        fase="espacio_publico",
        creado_por=quien_borra,
    )
    caso = Encuesta.objects.create(
        relevamiento=operativo, estado="completa", respuestas={"dato": "privado-123"}
    )
    anterior = Encuesta.objects.create(relevamiento=operativo, estado="rechazada")
    anterior.delete(user=quien_borra)
    operativo.delete(user=quien_borra)
    with override_settings(
        SISOC_BACKENDS={"dispositivos": {"origin": ORIGEN_CDF, "url_prefixes": ()}}
    ):
        token = _csrf(core)
        url = "/api/web/core/papelera/"
        filas = core.get(url).json()["rows"]
        assert {fila["id"] for fila in filas} == {
            str(operativo.pk),
            str(caso.pk),
            str(anterior.pk),
        }
        assert core.get(url, {"q": str(caso.pk)}).json()["deleted_count"] == 1
        for obj in (operativo, caso):
            ruta = f"{url}restaurar/datacalle/{obj._meta.model_name}/{obj.pk}/"
            preview = core.get(ruta).json()
            assert preview["id"] == str(obj.pk)
            assert "privado-123" not in str(preview)
            if obj == operativo:
                assert preview["total_afectados"] == 2
            fila = next(f for f in filas if f["id"] == str(obj.pk))
            assert core.get(fila["restore_url"]).status_code == 200
        core.post(
            f"{url}restaurar/datacalle/encuesta/{caso.pk}/",
            {"confirmed": "1"},
            HTTP_X_CSRFTOKEN=token,
        )
        assert not Encuesta.objects.filter(pk=caso.pk).exists()
        ruta = f"{url}restaurar/datacalle/relevamiento/{operativo.pk}/"
        assert core.post(ruta, {"confirmed": "1"}, HTTP_X_CSRFTOKEN=token).json()["ok"]
        assert Relevamiento.objects.filter(pk=operativo.pk).exists()
        assert Encuesta.objects.filter(pk=caso.pk).exists()
        assert not Encuesta.objects.filter(pk=anterior.pk).exists()
        historial = core.get(
            "/api/web/auditoria/listado/",
            {"model": "datacalle.encuesta", "object_pk": str(caso.pk)},
        ).json()
        assert len(historial["filas"]) == 3
        assert all(f["instancia_texto"] == f"#{caso.pk}" for f in historial["filas"])
        assert "privado-123" not in str(historial)
        assert core.get(f"{url}restaurar/datacalle/encuesta/1/").status_code == 404
