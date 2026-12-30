"""API pública de la Encuesta de satisfacción de CDI (sin login).

Recorre lo que hace el formulario: abrir (token), elegir provincia,
departamento, CDI y sala, y enviar. Cada motivo de rechazo de la
especificación (1 a 5) se prueba con su código de error y su registro.
"""

import json
from datetime import date, timedelta
from unittest.mock import Mock, patch

import pytest
import requests
from django.core.management import call_command
from django.test import Client, RequestFactory
from django.urls import reverse
from django.utils import timezone

from centrodeinfancia import services_encuesta_satisfaccion as servicio
from centrodeinfancia.encuesta_satisfaccion_schema import (
    CAMPOS_PREGUNTAS,
    Canal,
    Dispositivo,
    MotivoRechazo,
    Sala,
    SalaOrigen,
)
from centrodeinfancia.models import (
    CentroDeInfancia,
    DepartamentoIpi,
    EncuestaSatisfaccionRechazo,
    EncuestaSatisfaccionRespuesta,
    EncuestaSatisfaccionToken,
    NominaCentroInfancia,
)
from ciudadanos.models import Ciudadano
from core.models import Provincia

pytestmark = pytest.mark.django_db

UA_ANDROID = "Mozilla/5.0 (Linux; Android 13) Mobile Safari/537.36"
# La real, antes de que el fixture la reemplace en cada test.
VERIFICAR_CAPTCHA = servicio.verificar_captcha


def _url(nombre):
    return reverse(f"cdi_encuesta_satisfaccion_{nombre}")


@pytest.fixture(autouse=True)
def _captcha(settings):
    settings.ENCUESTA_CDI_TURNSTILE_SITE_KEY = "clave-sitio"
    settings.ENCUESTA_CDI_TURNSTILE_SECRET_KEY = "clave-secreta"
    settings.ENCUESTA_CDI_LIMITE_IP_24H = 10
    with patch.object(servicio, "verificar_captcha", return_value=True) as captcha:
        yield captcha


@pytest.fixture
def salta():
    return Provincia.objects.create(nombre="Salta")


@pytest.fixture
def capital(salta):
    return DepartamentoIpi.objects.create(
        codigo_departamento="66028", provincia=salta, nombre="Capital"
    )


@pytest.fixture
def centro(salta, capital):
    return CentroDeInfancia.objects.create(
        nombre="CDI Los Horneritos",
        codigo_cdi="CDI-000101",
        provincia=salta,
        departamento=capital,
    )


def _ficha(centro, sala, documento, estado=NominaCentroInfancia.ESTADO_ACTIVO):
    ciudadano = Ciudadano.objects.create(
        apellido="Gómez",
        nombre=f"Niño {documento}",
        fecha_nacimiento=date(2024, 3, 1),
        documento=documento,
    )
    return NominaCentroInfancia.objects.create(
        centro=centro, ciudadano=ciudadano, sala=sala, estado=estado
    )


def _abrir(client, canal="qr"):
    respuesta = client.get(_url("iniciar"), {"canal": canal})
    assert respuesta.status_code == 200
    return respuesta.json()["token"]


def _envio(centro, token, **cambios):
    datos = {
        "token": token,
        "captcha": "respuesta-del-captcha",
        "provincia": centro.provincia_id,
        "departamento": centro.departamento_id,
        "centro": centro.pk,
        "sala": int(Sala.DOS_ANOS),
        "respuestas": {campo: 5 for campo in CAMPOS_PREGUNTAS},
        "comentarios": "",
    }
    datos.update(cambios)
    return datos


def _enviar(client, datos, **extra):
    return client.post(
        _url("enviar"),
        data=json.dumps(datos),
        content_type="application/json",
        **extra,
    )


def _rechazo():
    return EncuestaSatisfaccionRechazo.objects.get()


# --------------------------------------------------------------- anonimato


def test_ip_real_detras_de_nginx_y_el_core(settings):
    settings.ENCUESTA_CDI_PROXIES_CONFIABLES = 2
    factory = RequestFactory()

    falsa = factory.get("/", HTTP_X_FORWARDED_FOR="1.1.1.1, 200.10.20.30, 10.0.0.2")
    directa = factory.get("/", HTTP_X_FORWARDED_FOR="200.10.20.30")
    sin_proxy = factory.get("/", REMOTE_ADDR="10.9.8.7")

    # El 1.1.1.1 lo puede inventar el navegador: no se usa.
    assert servicio.ip_cliente(falsa) == "200.10.20.30"
    assert servicio.ip_cliente(directa) == "200.10.20.30"
    assert servicio.ip_cliente(sin_proxy) == "10.9.8.7"


def test_la_ip_se_guarda_solo_como_hmac(settings):
    settings.ENCUESTA_CDI_IP_HMAC_KEY = "clave-ip"

    valor = servicio.hash_ip("200.10.20.30")

    assert len(valor) == 64
    assert "200.10.20.30" not in valor
    assert valor == servicio.hash_ip("200.10.20.30")
    assert valor != servicio.hash_ip("200.10.20.31")
    assert servicio.hash_ip("") is None


@pytest.mark.parametrize(
    "agente, esperado",
    [
        (UA_ANDROID, Dispositivo.MOVIL),
        ("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", Dispositivo.TABLET),
        ("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", Dispositivo.ESCRITORIO),
        ("", Dispositivo.SIN_IDENTIFICAR),
    ],
)
def test_tipo_de_dispositivo(agente, esperado):
    assert servicio.tipo_dispositivo(agente) == esperado


def test_la_version_de_la_aplicacion_sale_del_changelog():
    servicio.app_version.cache_clear()

    version = servicio.app_version()

    assert version
    assert len(version) <= 20


# --------------------------------------------------------------- selectores


def test_los_selectores_ofrecen_solo_cdi_activos_o_pendientes(salta, capital):
    jujuy = Provincia.objects.create(nombre="Jujuy")
    palpala = DepartamentoIpi.objects.create(
        codigo_departamento="38042", provincia=jujuy, nombre="Palpalá"
    )
    activo = CentroDeInfancia.objects.create(
        nombre="B Activo", provincia=salta, departamento=capital
    )
    pendiente = CentroDeInfancia.objects.create(
        nombre="A Pendiente",
        provincia=salta,
        departamento=capital,
        estado=CentroDeInfancia.Estado.PENDIENTE,
    )
    CentroDeInfancia.objects.create(
        nombre="De baja",
        provincia=jujuy,
        departamento=palpala,
        estado=CentroDeInfancia.Estado.BAJA,
    )
    CentroDeInfancia.objects.create(nombre="Sin departamento", provincia=jujuy)
    borrado = CentroDeInfancia.objects.create(
        nombre="Borrado", provincia=jujuy, departamento=palpala
    )
    borrado.delete()

    assert servicio.provincias() == [{"id": salta.pk, "nombre": "Salta"}]
    assert servicio.departamentos(salta.pk) == [{"id": capital.pk, "nombre": "Capital"}]
    assert servicio.departamentos(jujuy.pk) == []
    assert [c["id"] for c in servicio.centros(capital.pk)] == [pendiente.pk, activo.pk]
    assert servicio.centros(palpala.pk) == []


def test_las_salas_salen_de_la_nomina_activa(centro):
    _ficha(centro, "tres_anos", 50000001)
    _ficha(centro, "un_ano", 50000002)
    _ficha(centro, "tres_anos", 50000003)
    _ficha(centro, "multiedad", 50000004, estado=NominaCentroInfancia.ESTADO_PENDIENTE)
    _ficha(centro, "sala 3", 50000005)  # valor libre heredado: no ofrece sala

    salas, origen = servicio.salas_del_centro(centro.pk)

    assert salas == [Sala.UN_ANO, Sala.TRES_ANOS]
    assert origen == SalaOrigen.NOMINA


def test_sin_nomina_activa_se_ofrece_la_lista_completa(centro):
    salas, origen = servicio.salas_del_centro(centro.pk)

    assert salas == list(Sala)
    assert origen == SalaOrigen.LISTA_COMPLETA


# --------------------------------------------------------------- abrir


def test_abrir_emite_token_sin_login_con_canal_y_preguntas(centro):
    client = Client()

    respuesta = client.get(_url("iniciar"), {"canal": "qr"})

    assert respuesta.status_code == 200
    assert "csrftoken" in respuesta.cookies
    assert "no-store" in respuesta["Cache-Control"]
    datos = respuesta.json()
    token = EncuestaSatisfaccionToken.objects.get()
    assert token.token_hash == servicio.hash_token(datos["token"])
    assert datos["token"] not in token.token_hash
    assert token.canal_ingreso == Canal.QR
    assert token.expira_en - token.emitido_en == timedelta(minutes=60)
    assert datos["captcha_site_key"] == "clave-sitio"
    assert len(datos["preguntas"]) == 15
    p13 = datos["preguntas"][12]
    assert p13["campo"] == "p13_alimentacion"
    assert p13["opciones"][-1] == {"valor": 9, "etiqueta": "No brinda alimentación"}
    assert len(datos["preguntas"][11]["opciones"]) == 5
    assert datos["provincias"] == [{"id": centro.provincia_id, "nombre": "Salta"}]


@pytest.mark.parametrize(
    "canal, esperado",
    [("url", Canal.URL), ("otro", Canal.SIN_IDENTIFICAR), ("", Canal.SIN_IDENTIFICAR)],
)
def test_abrir_registra_el_canal_de_ingreso(canal, esperado):
    _abrir(Client(), canal)

    assert EncuestaSatisfaccionToken.objects.get().canal_ingreso == esperado


def test_sin_captcha_configurado_la_encuesta_no_se_abre(settings):
    settings.ENCUESTA_CDI_TURNSTILE_SECRET_KEY = ""

    respuesta = Client().get(_url("iniciar"))

    assert respuesta.status_code == 503
    assert respuesta.json() == {"error": "no_disponible"}
    assert not EncuestaSatisfaccionToken.objects.exists()


def test_los_selectores_responden_en_cascada(centro):
    client = Client()
    _ficha(centro, "dos_anos", 50000010)

    departamentos = client.get(
        _url("departamentos"), {"provincia": centro.provincia_id}
    ).json()
    centros = client.get(_url("centros"), {"departamento": centro.departamento_id})
    salas = client.get(_url("salas"), {"centro": centro.pk}).json()

    assert departamentos == {
        "departamentos": [{"id": centro.departamento_id, "nombre": "Capital"}]
    }
    assert centros.json() == {
        "centros": [
            {"id": centro.pk, "nombre": "CDI Los Horneritos", "codigo": "CDI-000101"}
        ]
    }
    assert salas == {"salas": [{"valor": 3, "etiqueta": "2 años"}], "origen": 1}
    assert client.get(_url("departamentos"), {"provincia": "x"}).json() == {
        "departamentos": []
    }
    assert client.get(_url("centros")).json() == {"centros": []}


def test_las_salas_de_un_cdi_de_baja_no_se_ofrecen(centro):
    centro.estado = CentroDeInfancia.Estado.BAJA
    centro.save(update_fields=["estado"])

    respuesta = Client().get(_url("salas"), {"centro": centro.pk})

    assert respuesta.status_code == 409
    assert respuesta.json() == {"error": "centro_no_disponible"}


# --------------------------------------------------------------- enviar


def test_envio_valido_registra_la_respuesta_y_devuelve_el_comprobante(centro):
    _ficha(centro, "dos_anos", 50000020)
    client = Client(HTTP_USER_AGENT=UA_ANDROID, REMOTE_ADDR="200.10.20.30")
    token = _abrir(client)

    respuesta = _enviar(
        client,
        _envio(
            centro,
            token,
            respuestas={**{c: 4 for c in CAMPOS_PREGUNTAS}, "p13_alimentacion": 9},
        ),
    )

    assert respuesta.status_code == 201
    guardada = EncuestaSatisfaccionRespuesta.objects.get()
    assert respuesta.json() == {"comprobante": guardada.comprobante}
    assert guardada.centro == centro
    assert (guardada.jurisdiccion, guardada.departamento) == ("Salta", "Capital")
    assert guardada.institucion == "CDI Los Horneritos"
    assert guardada.codigo_institucion == "CDI-000101"
    assert guardada.sala == Sala.DOS_ANOS
    assert guardada.sala_origen == SalaOrigen.NOMINA
    assert guardada.p13_alimentacion == 9
    assert guardada.p01_informacion_avances == 4
    assert guardada.comentarios is None
    assert guardada.canal_ingreso == Canal.QR
    assert guardada.dispositivo_tipo == Dispositivo.MOVIL
    assert guardada.ip_hash == servicio.hash_ip("200.10.20.30")
    assert guardada.ts_inicio == guardada.token.emitido_en
    assert guardada.duracion_seg is not None
    assert guardada.captcha_proveedor == "turnstile"
    assert guardada.hash_integridad == servicio.hash_integridad(guardada)
    assert guardada.token.usado_en is not None
    assert not EncuestaSatisfaccionRechazo.objects.exists()


def test_cdi_sin_nomina_acepta_cualquier_sala_y_lo_marca(centro):
    client = Client()
    token = _abrir(client)

    respuesta = _enviar(client, _envio(centro, token, sala=int(Sala.MULTIEDAD)))

    assert respuesta.status_code == 201
    guardada = EncuestaSatisfaccionRespuesta.objects.get()
    assert guardada.sala_origen == SalaOrigen.LISTA_COMPLETA


def test_el_mismo_token_no_registra_dos_respuestas(centro):
    client = Client()
    token = _abrir(client)
    assert _enviar(client, _envio(centro, token)).status_code == 201

    repetido = _enviar(client, _envio(centro, token))

    assert repetido.status_code == 409
    assert repetido.json() == {"error": "token_usado"}
    assert EncuestaSatisfaccionRespuesta.objects.count() == 1
    assert _rechazo().motivo == MotivoRechazo.TOKEN


def test_token_vencido_o_inexistente(centro):
    client = Client()
    token = _abrir(client)
    EncuestaSatisfaccionToken.objects.update(expira_en=timezone.now())

    vencido = _enviar(client, _envio(centro, token))
    inexistente = _enviar(client, _envio(centro, "no-existe"))

    assert vencido.status_code == inexistente.status_code == 410
    assert vencido.json() == {"error": "token_vencido"}
    assert not EncuestaSatisfaccionRespuesta.objects.exists()
    assert set(
        EncuestaSatisfaccionRechazo.objects.values_list("motivo", flat=True)
    ) == {MotivoRechazo.TOKEN}


def test_captcha_no_superado(centro, _captcha):
    _captcha.return_value = False
    client = Client()
    token = _abrir(client)

    respuesta = _enviar(client, _envio(centro, token))

    assert respuesta.status_code == 403
    assert respuesta.json() == {"error": "captcha"}
    assert not EncuestaSatisfaccionRespuesta.objects.exists()
    rechazo = _rechazo()
    assert rechazo.motivo == MotivoRechazo.CAPTCHA
    assert rechazo.canal_ingreso == Canal.QR
    assert rechazo.cdi_id == centro.pk
    # El token sigue disponible: la familia puede volver a tocar Enviar.
    assert EncuestaSatisfaccionToken.objects.get().usado_en is None


def test_limite_de_envios_por_ip(centro, settings):
    settings.ENCUESTA_CDI_LIMITE_IP_24H = 1
    client = Client(REMOTE_ADDR="200.10.20.30")
    assert _enviar(client, _envio(centro, _abrir(client))).status_code == 201

    respuesta = _enviar(client, _envio(centro, _abrir(client)))
    otra_red = Client(REMOTE_ADDR="190.1.2.3")
    permitida = _enviar(otra_red, _envio(centro, _abrir(otra_red)))

    assert respuesta.status_code == 429
    assert respuesta.json() == {"error": "limite"}
    assert _rechazo().motivo == MotivoRechazo.LIMITE_IP
    assert permitida.status_code == 201


@pytest.mark.parametrize(
    "cambios, campo",
    [
        (
            {"respuestas": {c: 5 for c in CAMPOS_PREGUNTAS[:6]}},
            "p07_deteccion_malestar",
        ),
        (
            {
                "respuestas": {
                    **{c: 5 for c in CAMPOS_PREGUNTAS},
                    "p12_limpieza_orden": 9,
                }
            },
            "p12_limpieza_orden",
        ),
        ({"sala": None}, "sala"),
    ],
    ids=["falta_p07", "p12_no_admite_9", "sin_sala"],
)
def test_faltan_respuestas_o_son_invalidas(centro, cambios, campo):
    client = Client()

    respuesta = _enviar(client, _envio(centro, _abrir(client), **cambios))

    assert respuesta.status_code == 400
    assert respuesta.json()["error"] == "faltan_respuestas"
    assert campo in respuesta.json()["campos"]
    assert _rechazo().motivo == MotivoRechazo.VALIDACION
    assert EncuestaSatisfaccionToken.objects.get().usado_en is None


def test_no_recibe_texto_libre_ni_consume_el_token(centro):
    client = Client()
    token = _abrir(client)

    rechazo = _enviar(client, _envio(centro, token, comentarios="Texto de prueba"))

    assert rechazo.status_code == 400
    assert rechazo.json() == {"error": "faltan_respuestas", "campos": ["comentarios"]}
    assert _rechazo().motivo == MotivoRechazo.VALIDACION
    assert EncuestaSatisfaccionToken.objects.get().usado_en is None
    assert not EncuestaSatisfaccionRespuesta.objects.exists()

    corregido = _envio(centro, token)
    del corregido["comentarios"]
    assert _enviar(client, corregido).status_code == 201
    assert EncuestaSatisfaccionRespuesta.objects.get().comentarios is None


def test_una_sala_que_el_cdi_no_tiene_se_rechaza(centro):
    _ficha(centro, "dos_anos", 50000030)
    client = Client()

    respuesta = _enviar(
        client, _envio(centro, _abrir(client), sala=int(Sala.MULTIEDAD))
    )

    assert respuesta.status_code == 400
    assert respuesta.json() == {"error": "faltan_respuestas", "campos": ["sala"]}


def test_cdi_dado_de_baja_mientras_se_respondia(centro):
    client = Client()
    token = _abrir(client)
    centro.estado = CentroDeInfancia.Estado.BAJA
    centro.save(update_fields=["estado"])

    respuesta = _enviar(client, _envio(centro, token))

    assert respuesta.status_code == 409
    assert respuesta.json() == {"error": "centro_no_disponible"}
    rechazo = _rechazo()
    assert rechazo.motivo == MotivoRechazo.CDI_NO_DISPONIBLE
    assert rechazo.cdi_id == centro.pk


def test_datos_del_centro_que_no_coinciden(centro):
    otra = Provincia.objects.create(nombre="Jujuy")
    client = Client()

    respuesta = _enviar(client, _envio(centro, _abrir(client), provincia=otra.pk))

    assert respuesta.status_code == 400
    assert respuesta.json() == {"error": "centro_no_coincide"}
    assert _rechazo().motivo == MotivoRechazo.VALIDACION


def test_body_que_no_es_json_se_rechaza_como_token_vencido():
    respuesta = Client().post(
        _url("enviar"), data="no es json", content_type="application/json"
    )

    assert respuesta.status_code == 410
    assert _rechazo().motivo == MotivoRechazo.TOKEN


def test_enviar_exige_csrf(centro):
    client = Client(enforce_csrf_checks=True)
    token = _abrir(client)

    sin_csrf = _enviar(client, _envio(centro, token))
    con_csrf = _enviar(
        client,
        _envio(centro, token),
        HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
    )

    assert sin_csrf.status_code == 403
    assert con_csrf.status_code == 201


def test_sin_captcha_configurado_no_se_registra_nada(centro, settings):
    client = Client()
    token = _abrir(client)
    settings.ENCUESTA_CDI_TURNSTILE_SITE_KEY = ""

    respuesta = _enviar(client, _envio(centro, token))

    assert respuesta.status_code == 503
    assert not EncuestaSatisfaccionRespuesta.objects.exists()


# --------------------------------------------------------------- captcha


def test_verificar_captcha_contra_turnstile_sin_mandar_la_ip(settings):
    settings.ENCUESTA_CDI_TURNSTILE_SECRET_KEY = "clave-secreta"
    ok = Mock()
    ok.json.return_value = {"success": True}
    falla = Mock()
    falla.json.return_value = {"success": False}

    with patch.object(servicio.requests, "post", side_effect=[ok, falla]) as post:
        assert VERIFICAR_CAPTCHA("tok") is True
        assert VERIFICAR_CAPTCHA("tok") is False

    enviado = post.call_args.kwargs["data"]
    assert enviado == {"secret": "clave-secreta", "response": "tok"}
    assert post.call_args.kwargs["timeout"] == 5


def test_verificar_captcha_sin_respuesta_o_con_error_de_red():
    with patch.object(
        servicio.requests, "post", side_effect=requests.ConnectionError
    ) as post:
        assert VERIFICAR_CAPTCHA("") is False
        assert VERIFICAR_CAPTCHA("tok") is False

    assert post.call_count == 1


# --------------------------------------------------------------- purga


def test_la_purga_borra_ip_hash_viejos_y_tokens_vencidos_sin_usar(centro):
    client = Client(REMOTE_ADDR="200.10.20.30")
    assert _enviar(client, _envio(centro, _abrir(client))).status_code == 201
    _abrir(client)  # token que nunca se usó
    EncuestaSatisfaccionRechazo.objects.create(
        ts=timezone.now(), motivo=MotivoRechazo.CAPTCHA, ip_hash="a" * 64
    )

    hoy = servicio.purgar_datos_tecnicos()
    dentro_de_31_dias = servicio.purgar_datos_tecnicos(
        timezone.now() + timedelta(days=31)
    )

    assert hoy == {
        "respuestas": 0,
        "rechazos": 0,
        "tokens_purgados": 0,
        "tokens_borrados": 0,
    }
    assert dentro_de_31_dias == {
        "respuestas": 1,
        "rechazos": 1,
        "tokens_purgados": 2,
        "tokens_borrados": 1,
    }
    respuesta = EncuestaSatisfaccionRespuesta.objects.get()
    assert respuesta.ip_hash is None
    assert EncuestaSatisfaccionToken.objects.get() == respuesta.token


def test_el_comando_de_purga_informa_lo_que_hizo(capsys):
    call_command("purgar_encuesta_satisfaccion_cdi")

    salida = capsys.readouterr().out
    assert "ip_hash purgado en 0 respuestas" in salida
    assert "0 tokens vencidos borrados" in salida


# --------------------------------------------------------------- página


def test_sin_react_la_pagina_dice_que_la_encuesta_no_esta_disponible():
    respuesta = Client().get(reverse("cdi_encuesta_satisfaccion"))

    assert respuesta.status_code == 200
    assert (
        "La encuesta no está disponible en este momento" in respuesta.content.decode()
    )
    assert "no-store" in respuesta["Cache-Control"]
    assert b"<form" not in respuesta.content


def test_un_enlace_mal_escrito_dice_que_no_es_valido():
    respuesta = Client().get("/centrodeinfancia/encuesta-satisfaccion/qr/")

    assert respuesta.status_code == 404
    assert "Este enlace no es válido" in respuesta.content.decode()


def test_el_enlace_mal_escrito_no_tapa_la_api():
    respuesta = Client().get(_url("iniciar"), {"canal": "qr"})

    assert respuesta.status_code == 200
    assert "token" in respuesta.json()


def _csp(respuesta):
    return respuesta.get("Content-Security-Policy") or respuesta.get(
        "Content-Security-Policy-Report-Only", ""
    )


def test_la_csp_habilita_el_captcha_solo_en_la_encuesta(settings):
    settings.ENABLE_CSP = True
    encuesta = _csp(Client().get(reverse("cdi_encuesta_satisfaccion")))
    otra = _csp(Client().get("/centrodeinfancia/listar"))

    script = next(d for d in encuesta.split(";") if d.strip().startswith("script-src"))
    frame = next(d for d in encuesta.split(";") if d.strip().startswith("frame-src"))
    assert "https://challenges.cloudflare.com" in script
    assert "https://challenges.cloudflare.com" in frame
    assert otra
    assert "challenges.cloudflare.com" not in otra


def test_la_entrada_react_sirve_la_pagina_de_la_encuesta(tmp_path):
    from centrodeinfancia.web_preview_encuesta_satisfaccion import (  # pylint: disable=import-outside-toplevel
        encuesta_satisfaccion_preview_patterns,
    )

    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "encuesta-1.js").write_text("1", encoding="utf-8")
    (tmp_path / "encuesta-cdi.html").write_text(
        '<script src="/v2/sisoc/assets/encuesta-1.js"></script>', encoding="utf-8"
    )
    pagina, assets = encuesta_satisfaccion_preview_patterns(tmp_path)

    respuesta = pagina.callback(
        RequestFactory().get("/centrodeinfancia/encuesta-satisfaccion/")
    )

    assert str(pagina.pattern) == "centrodeinfancia/encuesta-satisfaccion/"
    assert respuesta.status_code == 200
    assert b"/centrodeinfancia/react/assets/encuesta-1.js" in respuesta.content
    assert "csrftoken" in respuesta.cookies
    assert str(assets.pattern) == "centrodeinfancia/react/<path:asset_path>"


def test_sin_la_pagina_en_el_build_no_se_monta_la_entrada(tmp_path):
    from centrodeinfancia.web_preview_encuesta_satisfaccion import (  # pylint: disable=import-outside-toplevel
        encuesta_satisfaccion_preview_patterns,
    )

    with pytest.raises(ValueError):
        encuesta_satisfaccion_preview_patterns(tmp_path)


def test_el_css_sirve_las_fuentes_por_la_ruta_publica(tmp_path):
    """Sin la reescritura, Roboto pedía /v2/sisoc/assets/, que exige sesión."""
    from centrodeinfancia.web_preview_encuesta_satisfaccion import (  # pylint: disable=import-outside-toplevel
        encuesta_satisfaccion_preview_patterns,
    )

    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "encuesta.css").write_text(
        "@font-face{src:url(/v2/sisoc/assets/roboto.woff2)}", encoding="utf-8"
    )
    (tmp_path / "encuesta-cdi.html").write_text("<p></p>", encoding="utf-8")
    _, assets = encuesta_satisfaccion_preview_patterns(tmp_path)

    respuesta = assets.callback(
        RequestFactory().get("/centrodeinfancia/react/assets/encuesta.css"),
        asset_path="assets/encuesta.css",
    )

    assert respuesta.status_code == 200
    assert b"url(/centrodeinfancia/react/assets/roboto.woff2)" in respuesta.content
    assert b"/v2/sisoc/" not in respuesta.content
