from copy import deepcopy
from datetime import date, timedelta
import time
from unittest.mock import patch

import pytest
from django.contrib.auth.models import User
from django.core import signing
from django.urls import reverse

from ciudadanos.models import Ciudadano
from centrodeinfancia.models import (
    CentroDeInfancia,
    NominaCentroInfancia,
    ValidacionRenaperNomina,
)
from centrodeinfancia.services_renaper_intentos import evaluar_intento_renaper
from centrodeinfancia.tests.test_destinatario_form import datos_validos

pytestmark = pytest.mark.django_db


@pytest.fixture
def alta(client):
    user = User.objects.create_superuser("renaper-alta", "", "test1234")
    client.force_login(user)
    centro = CentroDeInfancia.objects.create(nombre="CDI RENAPER")
    data = datos_validos(
        centro, fecha_nacimiento=(date.today() - timedelta(days=730)).isoformat()
    )
    result = {
        "success": True,
        "data": {
            "documento": int(data["dni"]),
            "apellido": data["apellido"],
            "nombre": data["nombre"],
            "fecha_nacimiento": date.fromisoformat(data["fecha_nacimiento"]),
            "sexo": None,
        },
        "datos_api": {"dato_privado": "RAW_RENAPER_NO_PUBLICAR"},
    }
    url = reverse("centrodeinfancia_nomina_crear", kwargs={"pk": centro.pk})
    with patch(
        "centrodeinfancia.views.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
    ) as consultar:
        response = client.get(url, {"query": data["dni"]})
    assert response.status_code == 200
    consultar.assert_called_once_with(data["dni"])
    token = response.context["renaper_prefill_token"]
    assert 'name="renaper_prefill_token"' in response.content.decode()
    payload = signing.loads(token, salt="centrodeinfancia.nomina.renaper_prefill")
    assert set(payload) == {"centro_id", "user_id", "values"}
    assert set(payload["values"]) == {"dni", "apellido", "nombre", "fecha_nacimiento"}
    assert "RAW_RENAPER_NO_PUBLICAR" not in response.content.decode()
    with patch(
        "centrodeinfancia.views.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
    ):
        yield url, data, token, result


def test_alta_token_valido_marca_validacion(client, alta):
    url, data, token, result = alta
    result = deepcopy(result)
    result["datos_api"] = {"respuesta_nueva": True}
    with patch(
        "centrodeinfancia.views.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
    ) as consultar:
        response = client.post(url, {**data, "renaper_prefill_token": token})
    consultar.assert_called_once_with(data["dni"])
    assert response.status_code == 302
    ciudadano = Ciudadano.objects.get(documento=data["dni"])
    assert ciudadano.estado_validacion_renaper == Ciudadano.RENAPER_VALIDADO
    assert ciudadano.fecha_validacion_renaper is not None
    assert ciudadano.datos_renaper == result["datos_api"]
    assert ciudadano.origen_dato == "renaper"
    assert NominaCentroInfancia.objects.get().ciudadano == ciudadano
    assert Ciudadano.objects.count() == 1  # No se crean responsables legales.


@pytest.mark.parametrize(
    "campo,valor",
    [
        ("dni", "55555555"),
        ("apellido", "Otro"),
        ("nombre", "Otra"),
        ("fecha_nacimiento", (date.today() - timedelta(days=800)).isoformat()),
    ],
)
def test_alta_boton_renaper_bloquea_identidad_del_nino(client, alta, campo, valor):
    url, data, _, result = alta
    with patch(
        "centrodeinfancia.services_renaper_bloques.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
    ):
        consulta = client.get(
            reverse("centrodeinfancia_renaper_bloque", args=["nino"]),
            {"dni": data["dni"]},
        )
    assert consulta.status_code == 200
    response = client.post(
        url,
        {**data, campo: valor, "renaper_token_nino": consulta.json()["token"]},
    )
    assert response.status_code == 302
    nomina = NominaCentroInfancia.objects.get()
    assert str(getattr(nomina, campo)) == str(data[campo])
    assert {"dni", "apellido", "nombre", "fecha_nacimiento"} <= set(
        nomina.campos_verificados_renaper
    )
    assert nomina.ciudadano.estado_validacion_renaper == Ciudadano.RENAPER_VALIDADO
    assert nomina.ciudadano.origen_dato == "renaper"


def test_alta_invalida_conserva_token_del_boton_renaper(client, alta):
    url, data, _, result = alta
    with patch(
        "centrodeinfancia.services_renaper_bloques.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
    ):
        token = client.get(
            reverse("centrodeinfancia_renaper_bloque", args=["nino"]),
            {"dni": data["dni"]},
        ).json()["token"]
    response = client.post(
        url, {**data, "calle_domicilio": "", "renaper_token_nino": token}
    )
    assert response.status_code == 200
    assert response.context["renaper_tokens"]["nino"] == token
    assert response.context["form"].fields["nombre"].disabled is True
    assert not Ciudadano.objects.exists()


@pytest.mark.parametrize("caso", ["alterado", "otro_usuario", "vencido"])
def test_alta_no_confia_en_token_invalido_del_boton(client, alta, caso):
    url, data, _, result = alta
    with patch(
        "centrodeinfancia.services_renaper_bloques.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
    ):
        token = client.get(
            reverse("centrodeinfancia_renaper_bloque", args=["nino"]),
            {"dni": data["dni"]},
        ).json()["token"]
    if caso == "alterado":
        token += "alterado"
    elif caso == "otro_usuario":
        otro = User.objects.create_superuser("otro-boton-renaper", "", "test1234")
        client.force_login(otro)
    with patch(
        "django.core.signing.time.time",
        return_value=time.time() + (3601 if caso == "vencido" else 0),
    ):
        response = client.post(url, {**data, "renaper_token_nino": token})
    assert response.status_code == 302
    nomina = NominaCentroInfancia.objects.get()
    assert nomina.campos_verificados_renaper == []
    assert nomina.ciudadano.origen_dato == "manual"


def test_token_del_boton_no_reemplaza_ciudadano_seleccionado(client, alta):
    url, data, _, result = alta
    ciudadano = Ciudadano.objects.create(
        documento=data["dni"],
        apellido=data["apellido"],
        nombre=data["nombre"],
        fecha_nacimiento=data["fecha_nacimiento"],
    )
    result = deepcopy(result)
    result["data"]["documento"] = 99888777
    with patch(
        "centrodeinfancia.services_renaper_bloques.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
    ):
        token = client.get(
            reverse("centrodeinfancia_renaper_bloque", args=["nino"]),
            {"dni": "99888777"},
        ).json()["token"]
    response = client.post(
        url, {**data, "ciudadano_id": ciudadano.pk, "renaper_token_nino": token}
    )
    assert response.status_code == 302
    nomina = NominaCentroInfancia.objects.get()
    assert nomina.ciudadano == ciudadano
    assert nomina.dni == int(data["dni"])
    assert nomina.campos_verificados_renaper == []


@pytest.mark.parametrize(
    "caso", ["sin_token", "alterado", "otro_cdi", "otro_usuario", "vencido"]
)
def test_alta_no_confia_en_origen_del_post(client, alta, caso):
    url, data, token, _ = alta
    if caso == "sin_token":
        token = ""
    elif caso == "alterado":
        token += "alterado"
    elif caso == "otro_cdi":
        otro = CentroDeInfancia.objects.create(nombre="Otro CDI")
        url = reverse("centrodeinfancia_nomina_crear", kwargs={"pk": otro.pk})
        data = datos_validos(otro, fecha_nacimiento=data["fecha_nacimiento"])
    elif caso == "otro_usuario":
        otro = User.objects.create_superuser("otro-renaper", "", "test1234")
        client.force_login(otro)
    if caso == "vencido":
        with patch("django.core.signing.time.time", return_value=time.time() + 901):
            response = client.post(
                url, {**data, "origen_dato": "renaper", "renaper_prefill_token": token}
            )
    else:
        response = client.post(
            url, {**data, "origen_dato": "renaper", "renaper_prefill_token": token}
        )
    assert response.status_code == 302
    ciudadano = Ciudadano.objects.get(documento=data["dni"])
    assert ciudadano.estado_validacion_renaper == Ciudadano.RENAPER_NO_CONSULTADO
    assert ciudadano.fecha_validacion_renaper is None
    assert ciudadano.datos_renaper is None
    assert ciudadano.origen_dato == "manual"


@pytest.mark.parametrize(
    "campo,valor",
    [
        ("dni", "55555555"),
        ("apellido", "Otro"),
        ("nombre", "Otra"),
        ("fecha_nacimiento", (date.today() - timedelta(days=800)).isoformat()),
    ],
)
def test_alta_ignora_identidad_alterada_en_post(client, alta, campo, valor):
    # Con token vigente la identidad queda bloqueada: lo que llegue en el POST
    # para esos campos se descarta y se guarda lo que devolvió RENAPER.
    url, data, token, _ = alta
    response = client.post(url, {**data, campo: valor, "renaper_prefill_token": token})
    assert response.status_code == 302
    nomina = NominaCentroInfancia.objects.get()
    assert str(getattr(nomina, campo)) == str(data[campo])
    assert {"dni", "apellido", "nombre", "fecha_nacimiento"} <= set(
        nomina.campos_verificados_renaper
    )
    ciudadano = Ciudadano.objects.get(documento=data["dni"])
    assert ciudadano.estado_validacion_renaper == Ciudadano.RENAPER_VALIDADO
    assert ciudadano.origen_dato == "renaper"


@pytest.mark.parametrize("seleccionado", [True, False])
@pytest.mark.parametrize(
    "estado", [Ciudadano.RENAPER_NO_CONSULTADO, Ciudadano.RENAPER_NO_VALIDADO]
)
def test_alta_no_modifica_ciudadano_local(client, alta, seleccionado, estado):
    url, data, token, _ = alta
    ciudadano = Ciudadano.objects.create(
        documento=data["dni"],
        apellido=data["apellido"],
        nombre=data["nombre"],
        fecha_nacimiento=data["fecha_nacimiento"],
        estado_validacion_renaper=estado,
        datos_renaper={"previo": True},
    )
    previo = deepcopy(Ciudadano.objects.filter(pk=ciudadano.pk).values().get())
    if seleccionado:
        data["ciudadano_id"] = ciudadano.pk
    response = client.post(url, {**data, "renaper_prefill_token": token})
    assert response.status_code == 302
    assert Ciudadano.objects.filter(pk=ciudadano.pk).values().get() == previo


def test_post_invalido_conserva_token_sin_reconsultar(client, alta):
    url, data, token, _ = alta
    with patch(
        "centrodeinfancia.views.obtener_datos_ciudadano_desde_renaper"
    ) as consultar:
        response = client.post(
            url, {**data, "calle_domicilio": "", "renaper_prefill_token": token}
        )
    assert response.status_code == 200
    assert response.context["renaper_prefill_token"] == token
    consultar.assert_not_called()
    assert not Ciudadano.objects.exists()


@pytest.mark.parametrize("caso", ["error", "excepcion", "dni", "nombre", "fecha"])
def test_reconsulta_fallida_o_distinta_deja_alta_manual(client, alta, caso):
    url, data, token, result = alta
    result = deepcopy(result)
    if caso == "error":
        result = {"success": False, "error_type": "timeout"}
    elif caso == "dni":
        result["data"]["documento"] = 99999999
    elif caso == "nombre":
        result["data"]["nombre"] = "Otra persona"
    elif caso == "fecha":
        result["data"]["fecha_nacimiento"] = "2000-01-01"
    with patch(
        "centrodeinfancia.views.obtener_datos_ciudadano_desde_renaper",
        return_value=result,
        side_effect=TimeoutError() if caso == "excepcion" else None,
    ) as consultar:
        response = client.post(url, {**data, "renaper_prefill_token": token})
    consultar.assert_called_once_with(data["dni"])
    assert response.status_code == 302
    ciudadano = Ciudadano.objects.get(documento=data["dni"])
    assert ciudadano.estado_validacion_renaper == Ciudadano.RENAPER_NO_CONSULTADO
    assert ciudadano.origen_dato == "manual"
    assert ciudadano.datos_renaper is None


@pytest.mark.parametrize(
    "url_name", ["centrodeinfancia_nomina_crear", "centrodeinfancia_trabajador_crear"]
)
def test_renaper_sin_respuesta_avisa_y_deja_cargar_a_mano(client, url_name):
    """#2889: si RENAPER no responde, se avisa y se sigue con la carga manual."""
    user = User.objects.create_superuser("renaper-caido", "", "test1234")
    client.force_login(user)
    centro = CentroDeInfancia.objects.create(nombre="CDI sin RENAPER")
    url = reverse(url_name, kwargs={"pk": centro.pk})
    with patch(
        "centrodeinfancia.views.obtener_datos_ciudadano_desde_renaper",
        return_value={
            "success": False,
            "message": "RENAPER no respondio a tiempo durante la consulta.",
        },
    ):
        response = client.get(url, {"query": "30111222"})

    assert response.status_code == 200
    avisos = [str(m) for m in response.context["messages"]]
    assert avisos == [
        "RENAPER no respondio a tiempo durante la consulta. "
        "Podés continuar con la carga manual."
    ]
    assert response.context["mostrar_formulario"] is True
    assert response.context["form"].initial["dni"] == "30111222"


# --- Registro del resultado de cada intento (#3033) -------------------------

VISTA_RENAPER = "centrodeinfancia.views.obtener_datos_ciudadano_desde_renaper"


def _postear(client, alta, resultado=None, **extra):
    url, data, token, result = alta
    with patch(VISTA_RENAPER, return_value=resultado or result):
        return client.post(url, {**data, "renaper_prefill_token": token, **extra}), data


def _intento():
    return ValidacionRenaperNomina.objects.get()


def _sin_valores_renaper(intento, result):
    guardado = str(
        [intento.resultado, intento.campos, intento.error_tipo, intento.usuario_id]
    )
    valores = (
        result["data"].get("apellido"),
        result["data"].get("nombre"),
        str(result["data"].get("fecha_nacimiento")),
        "RAW_RENAPER_NO_PUBLICAR",
    )
    for valor in filter(None, valores):
        assert valor not in guardado


def test_intento_validado_se_registra_sin_valores(client, alta):
    response, data = _postear(client, alta)
    assert response.status_code == 302
    nomina = NominaCentroInfancia.objects.get()
    intento = _intento()
    assert intento.nomina == nomina
    assert intento.resultado == "validado"
    assert intento.campos == []
    assert intento.error_tipo == ""
    assert intento.usuario.username == "renaper-alta"
    assert intento.fecha is not None
    _sin_valores_renaper(intento, alta[3])
    assert Ciudadano.objects.get(documento=data["dni"]).origen_dato == "renaper"


@pytest.mark.parametrize(
    "cambios,campos",
    [
        (
            {"nombre": "Otra persona"},
            [{"campo": "nombre", "motivo": "no_coincide"}],
        ),
        (
            {"fecha_nacimiento": "2000-01-01"},
            [{"campo": "fecha_nacimiento", "motivo": "no_coincide"}],
        ),
        (
            {"apellido": "Gómez", "nombre": ""},
            [
                {"campo": "nombre", "motivo": "faltante"},
                {"campo": "apellido", "motivo": "no_coincide"},
            ],
        ),
    ],
)
def test_intento_discrepancia_conserva_los_campos(client, alta, cambios, campos):
    result = deepcopy(alta[3])
    result["data"].update(cambios)
    response, data = _postear(client, alta, result)
    assert response.status_code == 302
    intento = _intento()
    assert intento.resultado == "discrepancia"
    assert intento.campos == campos
    _sin_valores_renaper(intento, result)
    ciudadano = Ciudadano.objects.get(documento=data["dni"])
    assert ciudadano.origen_dato == "manual"
    assert ciudadano.estado_validacion_renaper == Ciudadano.RENAPER_NO_CONSULTADO
    assert (ciudadano.apellido, ciudadano.nombre) == (data["apellido"], data["nombre"])


def test_intento_datos_incompletos_informa_el_campo_faltante(client, alta):
    resultado = {
        "success": False,
        "message": "RENAPER no devolvió datos mínimos para crear el ciudadano.",
        "error_type": "datos_incompletos",
        "campos_faltantes": ["fecha_nacimiento"],
    }
    response, _ = _postear(client, alta, resultado)
    assert response.status_code == 302
    intento = _intento()
    assert intento.resultado == "discrepancia"
    assert intento.campos == [{"campo": "fecha_nacimiento", "motivo": "faltante"}]


def test_intento_sin_coincidencia_por_dni_distinto(client, alta):
    result = deepcopy(alta[3])
    result["data"]["documento"] = 99999999
    response, data = _postear(client, alta, result)
    assert response.status_code == 302
    intento = _intento()
    assert (intento.resultado, intento.campos) == ("sin_coincidencia", [])
    assert Ciudadano.objects.get(documento=data["dni"]).origen_dato == "manual"


def test_intento_sin_coincidencia_por_no_match(client, alta):
    resultado = {"success": False, "message": "x", "error_type": "no_match"}
    response, _ = _postear(client, alta, resultado)
    assert response.status_code == 302
    intento = _intento()
    assert (intento.resultado, intento.error_tipo) == ("sin_coincidencia", "no_match")


def test_intento_fallecido(client, alta):
    resultado = {"success": False, "message": "x", "error_type": "fallecido"}
    response, data = _postear(client, alta, resultado)
    assert response.status_code == 302
    intento = _intento()
    assert (intento.resultado, intento.error_tipo) == ("fallecido", "fallecido")
    assert Ciudadano.objects.get(documento=data["dni"]).origen_dato == "manual"


@pytest.mark.parametrize(
    "resultado,tipo",
    [
        ({"success": False, "error_type": "timeout"}, "timeout"),
        ({"success": False, "message": "sin tipo"}, "desconocido"),
        ({"success": False, "error_type": "unexpected_error"}, "unexpected_error"),
    ],
)
def test_intento_error_tecnico(client, alta, resultado, tipo):
    response, _ = _postear(client, alta, resultado)
    assert response.status_code == 302
    intento = _intento()
    assert (intento.resultado, intento.error_tipo) == ("error_tecnico", tipo)
    assert "sin tipo" not in str(intento.error_tipo)


def test_intento_error_tecnico_ante_excepcion(client, alta):
    url, data, token, _ = alta
    with patch(VISTA_RENAPER, side_effect=TimeoutError("detalle privado")):
        response = client.post(url, {**data, "renaper_prefill_token": token})
    assert response.status_code == 302
    intento = _intento()
    assert (intento.resultado, intento.error_tipo) == ("error_tecnico", "excepcion")
    assert "detalle privado" not in intento.error_tipo


def test_sin_intento_real_no_registra_nada(client, alta):
    url, data, _, _ = alta
    with patch(VISTA_RENAPER) as consultar:
        response = client.post(url, data)  # sin token: no hubo precarga RENAPER
    assert response.status_code == 302
    consultar.assert_not_called()
    assert not ValidacionRenaperNomina.objects.exists()


def test_ciudadano_local_existente_no_registra_intento(client, alta):
    url, data, token, result = alta
    Ciudadano.objects.create(
        documento=data["dni"],
        apellido=data["apellido"],
        nombre=data["nombre"],
        fecha_nacimiento=data["fecha_nacimiento"],
    )
    response, _ = _postear(client, alta)
    assert response.status_code == 302
    assert NominaCentroInfancia.objects.count() == 1
    assert not ValidacionRenaperNomina.objects.exists()


def test_nomina_rechazada_no_registra_intento(client, alta):
    url, data, token, result = alta
    with patch(
        "centrodeinfancia.views.tiene_nomina_cdi_vigente_en_otro_centro",
        return_value=True,
    ):
        response, _ = _postear(client, alta)
    assert response.status_code == 200
    assert not NominaCentroInfancia.objects.exists()
    assert not ValidacionRenaperNomina.objects.exists()


def test_dni_distinto_del_token_no_es_un_intento():
    valores = {
        "dni": "30111222",
        "apellido": "A",
        "nombre": "B",
        "fecha_nacimiento": "2024-01-01",
    }
    datos = {**valores, "dni": "30111999"}
    assert evaluar_intento_renaper(datos, valores, lambda dni: 1 / 0) is None
    assert evaluar_intento_renaper(datos, {}, lambda dni: 1 / 0) is None


def test_datos_tipeados_distintos_a_los_firmados_son_discrepancia_sin_reconsultar():
    valores = {
        "dni": "30111222",
        "apellido": "Pérez",
        "nombre": "Ana",
        "fecha_nacimiento": "2024-01-01",
    }
    datos = {**valores, "nombre": "Luisa", "apellido": "Gomez"}

    def no_consultar(dni):
        raise AssertionError("no debe reconsultar")

    intento = evaluar_intento_renaper(datos, valores, no_consultar)

    assert intento.resultado == "discrepancia"
    assert intento.campos == [
        {"campo": "nombre", "motivo": "no_coincide"},
        {"campo": "apellido", "motivo": "no_coincide"},
    ]
    assert intento.payload == {"origen_dato": "manual"}


# --- Ficha: nativa y v2 -------------------------------------------------------


def _ficha_urls(nomina):
    return (
        reverse(
            "centrodeinfancia_nomina_destinatario_ver",
            args=[nomina.centro_id, nomina.pk],
        ),
        f"/api/web/cdi/centros/{nomina.centro_id}/nomina/{nomina.pk}/",
    )


def _habilitar_web():
    perfil = User.objects.get(username="renaper-alta").profile
    perfil.acceso_web = True
    perfil.must_change_password = False
    perfil.needs_profile_confirmation = False
    perfil.save()


@pytest.fixture(name="ficha_con_intentos")
def ficha_con_intentos_fixture(client, alta):
    result = deepcopy(alta[3])
    result["data"].update({"apellido": "Gómez", "nombre": ""})
    _postear(client, alta, result)
    nomina = NominaCentroInfancia.objects.get()
    return nomina, result


def test_ficha_nativa_muestra_intentos_sin_valores_de_renaper(
    client, ficha_con_intentos
):
    nomina, result = ficha_con_intentos
    html = client.get(_ficha_urls(nomina)[0]).content.decode()
    assert "Validación RENAPER" in html
    assert "Discrepancia" in html
    assert "Nombre: falta; Apellido: no coincide" in html
    assert "Gómez" not in html
    assert "RAW_RENAPER_NO_PUBLICAR" not in html
    assert "Sin intentos registrados" not in html


def test_ficha_nativa_sin_intentos_lo_indica(client, alta):
    _postear(client, alta, {"success": True, "data": {}})
    nomina = NominaCentroInfancia.objects.get()
    nomina.validaciones_renaper.all().delete()
    html = client.get(_ficha_urls(nomina)[0]).content.decode()
    assert "Sin intentos registrados" in html


def test_ficha_v2_muestra_intentos_igual_que_la_nativa(client, ficha_con_intentos):
    nomina, _ = ficha_con_intentos
    nativa, web = _ficha_urls(nomina)
    _habilitar_web()
    respuesta = client.get(web)
    assert respuesta.status_code == 200
    secciones = {s["key"]: s for s in respuesta.json()["sections"]}
    seccion = secciones["validacion_renaper"]
    assert seccion["title"] == "Validación RENAPER"
    (bloque,) = seccion["blocks"]
    assert bloque["kind"] == "fields"
    (item,) = bloque["items"]
    assert item["label"].endswith(" — Discrepancia")
    assert item["value"] == "Nombre: falta; Apellido: no coincide"
    assert "Gómez" not in respuesta.content.decode()
    html = client.get(nativa).content.decode()
    assert item["label"] in html


def test_ficha_v2_sin_intentos_muestra_texto(client, alta):
    _postear(client, alta, {"success": True, "data": {}})
    nomina = NominaCentroInfancia.objects.get()
    nomina.validaciones_renaper.all().delete()
    _habilitar_web()
    secciones = {
        s["key"]: s for s in client.get(_ficha_urls(nomina)[1]).json()["sections"]
    }
    assert secciones["validacion_renaper"]["blocks"] == [
        {"kind": "text", "text": "Sin intentos registrados"}
    ]
