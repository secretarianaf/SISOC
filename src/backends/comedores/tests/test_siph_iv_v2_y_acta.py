"""IV Seguimiento SIPH v2 y Acta de Seguimiento SIPH.

El SIPH queda versionado (``datos.version_formulario == 2``: IV vigente; sin
versión: IV original, que se muestra y descarga como antes) y el Acta es otro
``formulario`` de ``SeguimientoPnud`` con el mismo flujo que el IV.
"""

import datetime
import io
import json
import re
import runpy
import sys
import zipfile
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.forms import ValidationError
from django.urls import reverse
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from comedores.api_views_territorial_pnud import formulario_permitido
from comedores.models import Comedor, Programas
from core.models import Provincia
from relevamientos.alta_backoffice import crear_seguimiento_pnud_asignado, opciones_alta
from relevamientos.models import SeguimientoPnud
from relevamientos.pnud_formularios import (
    clave_definicion,
    opciones_exclusivas,
    respuestas_por_seccion,
)
from relevamientos.siph_docx import (
    contexto_docx_acta_siph,
    contexto_docx_siph,
    contexto_docx_siph_v2,
    docx_siph,
    nombre_archivo_siph,
)
from users.models import TerritorialComedorProvincia

pytestmark = pytest.mark.django_db

SECOS = "Abordaje comunitario - Línea Secos"
TRADICIONAL = "Abordaje comunitario - Línea Tradicional"
ALIMENTAR = "Alimentar comunidad"
PENDIENTE = SeguimientoPnud.ESTADO_VALIDACION_PENDIENTE
VALIDADO = SeguimientoPnud.ESTADO_VALIDACION_VALIDADO
ETIQUETA_ACTA = "Acta de Seguimiento SIPH (Línea Tradicional y Módulos Secos)"

FILA = {
    "tipo_actividad": "Culturales y/o artísticas",
    "subtipo_actividad": "Taller de murga",
    "dias_funcionamiento": "Lunes, Miércoles",
    "horario_funcionamiento": "14:00 a 16:00",
}
DATOS_V2 = {
    "version_formulario": 2,
    "codigo_proyecto": "SIPH-77",
    "codigo_externo": "4321",
    "ent_nombre_apellido": "Rosa Díaz",
    "ent_dni": "30111222",
    "ent_cargo": "Coordinadora",
    "actividad_visitada": "Culturales y/o artísticas — Taller de murga",
    **FILA,
    "actividad_en_espacio": True,
    "calle": "Mitre",
    "provincia": "Buenos Aires",
    "financiamiento_planificado": True,
    "financiamiento_componentes": ["Retribución talleristas"],
    "financiamiento_talleristas_cantidad": "2",
    "otros_recursos": True,
    "otros_recursos_origen": ["Donaciones"],
    "otros_recursos_destino": "Vestuario de la murga",
    "mejoras": ["Incorporación de nuevos talleristas", "Ninguna"],
    "dificultades": ["Problemas con las rendiciones de cuentas", "Ninguna"],
    "demandas_otras_actividades": True,
    "demandas_cuales": "Apoyo escolar",
    "comentarios_finales": "Sin novedades v2.",
    "modalidad_entrevista": "Presencial",
}
DATOS_ACTA = {
    "version_formulario": 2,
    "codigo_proyecto": "SIPH-77",
    "actividad_nombre_encabezado": "Murga del barrio",
    "funcionamiento": "Abierto, sin actividad",
    "funcionamiento_motivo": "Feriado local",
    "ent_nombre_apellido": "Rosa Díaz",
    "ent_dni": "30111222",
    "ent_cargo": "Coordinadora",
    "actividad_visitada": "Otra",
    "actividad_visitada_otra": "Taller de murga",
    **FILA,
    "personas_observadas": 18,
    "mejoras_percibidas": "Mejoró la asistencia",
    "dificultades_surgidas": "Demoras en el pago",
    "comentarios_finales": "Sin novedades acta.",
    "modalidad_entrevista": "Virtual",
}
# SIPH anterior a la versión 2: sin ``version_formulario`` y con ``actividades[]``.
DATOS_V1 = {
    "codigo_proyecto": "SIPH-77",
    "funcionamiento": "Abierto, con actividad",
    "ent_nombre_apellido": "Rosa Díaz",
    "actividad_en_espacio": True,
    "actividades": [{**FILA, "personas_observadas": 18}],
    "mejoras": ["Ninguna"],
    "comentarios_finales": "Sin novedades v1.",
    "modalidad_entrevista": "Presencial",
}


def _comedor(programa_nombre):
    provincia = Provincia.objects.create(nombre=f"Prov {programa_nombre}")
    programa = Programas.objects.create(nombre=programa_nombre)
    return Comedor.objects.create(
        nombre="Espacio SIPH",
        provincia=provincia,
        programa=programa,
        codigo_de_proyecto="SIPH-77",
        id_externo=4321,
    )


def _territorial(nombre, provincia):
    user = get_user_model().objects.create_user(
        username=f"terr_{nombre}", password="testpass123"
    )
    user.profile.es_territorial_comedor = True
    user.profile.save(update_fields=["es_territorial_comedor"])
    TerritorialComedorProvincia.objects.create(
        profile=user.profile, provincia=provincia
    )
    token, _ = Token.objects.get_or_create(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    return user, client


def _coordinador(client):
    user = get_user_model().objects.create_user(
        username="coord_siph2", password="testpass123"
    )
    for codename in ("review_relevamiento", "view_relevamiento"):
        user.user_permissions.add(
            Permission.objects.get(
                content_type__app_label="relevamientos", codename=codename
            )
        )
    client.force_login(user)


def _url(comedor, pnud_id=None):
    base = f"/api/territorial/comedores/{comedor.id}/seguimientos-pnud/"
    return f"{base}{pnud_id}/" if pnud_id else base


def _registro(comedor, tecnico, formulario, datos):
    return SeguimientoPnud.objects.create(
        comedor=comedor,
        tecnico=tecnico,
        formulario=formulario,
        datos=datos,
        fecha_hora=datetime.datetime(
            2026, 11, 20, 15, 30, tzinfo=datetime.timezone.utc
        ),
        origen=SeguimientoPnud.ORIGEN_APP,
        asignado_desde_sisoc=False,
        client_uuid=f"siph2-{SeguimientoPnud.objects.count() + 1}",
        estado_validacion=PENDIENTE,
    )


def _texto_pdf(contenido):
    from pypdf import PdfReader  # pylint: disable=import-outside-toplevel

    texto = " ".join(p.extract_text() for p in PdfReader(io.BytesIO(contenido)).pages)
    return " ".join(texto.split())


def _texto_docx(seguimiento):
    xml = zipfile.ZipFile(docx_siph(seguimiento)).read("word/document.xml")
    return " ".join(re.sub(r"<[^>]+>", " ", xml.decode("utf-8")).split())


def _detalle(client, seguimiento):
    return client.get(
        reverse(
            "seguimiento_pnud_detalle",
            kwargs={"comedor_pk": seguimiento.comedor_id, "pk": seguimiento.id},
        )
    ).content.decode()


# ------------------------------------------------------------ choices y flujo


def test_el_acta_es_un_formulario_pnud_de_las_dos_lineas():
    assert SeguimientoPnud.FORMULARIO_ACTA_SIPH == "acta_siph"
    assert "ACTA-SIPH" in dict(SeguimientoPnud.FORMULARIO_CHOICES)["acta_siph"]
    assert SeguimientoPnud._meta.get_field("formulario").max_length == 16
    for programa in (SECOS, TRADICIONAL):
        comedor = _comedor(programa)
        assert formulario_permitido(comedor, "acta_siph"), programa
        assert ("pnud_acta_siph", ETIQUETA_ACTA) in opciones_alta(comedor), programa
    alimentar = _comedor(ALIMENTAR)
    assert not formulario_permitido(alimentar, "acta_siph")
    assert "pnud_acta_siph" not in dict(opciones_alta(alimentar))


@pytest.mark.parametrize("programa", [SECOS, TRADICIONAL])
def test_la_app_da_de_alta_un_acta_en_ambas_lineas(programa):
    comedor = _comedor(programa)
    _, client = _territorial("acta_alta", comedor.provincia)

    response = client.post(
        _url(comedor),
        {
            "client_uuid": "acta-app-1",
            "formulario": "acta_siph",
            "fecha_hora": "20/11/2026 15:30",
            "datos": DATOS_ACTA,
        },
        format="json",
    )

    assert response.status_code == 201, response.data
    acta = SeguimientoPnud.objects.get(client_uuid="acta-app-1")
    assert acta.formulario == "acta_siph"
    assert acta.estado_validacion == PENDIENTE
    assert acta.datos["mejoras_percibidas"] == "Mejoró la asistencia"


def test_un_comedor_de_alimentar_comunidad_no_admite_el_acta():
    comedor = _comedor(ALIMENTAR)
    _, client = _territorial("acta_pac", comedor.provincia)

    response = client.post(
        _url(comedor),
        {"client_uuid": "acta-pac", "formulario": "acta_siph", "datos": DATOS_ACTA},
        format="json",
    )

    assert response.status_code == 400


def test_se_asigna_un_acta_desde_sisoc_y_otra_cuando_la_anterior_termino():
    comedor = _comedor(TRADICIONAL)
    tecnico, _ = _territorial("acta_asignada", comedor.provincia)
    territorial = json.dumps({"gestionar_uid": str(tecnico.id), "nombre": "T"})

    primera = crear_seguimiento_pnud_asignado(comedor, territorial, "acta_siph")
    assert primera.formulario == "acta_siph"
    assert primera.asignado_desde_sisoc is True
    assert primera.sin_cargar
    with pytest.raises(ValidationError):
        crear_seguimiento_pnud_asignado(comedor, territorial, "acta_siph")
    # La regla es por formulario: el IV no queda bloqueado por el Acta.
    crear_seguimiento_pnud_asignado(comedor, territorial, "siph")
    primera.estado_validacion = VALIDADO
    primera.save(update_fields=["estado_validacion"])
    segunda = crear_seguimiento_pnud_asignado(comedor, territorial, "acta_siph")

    assert segunda.pk != primera.pk
    assert comedor.seguimientos_pnud.filter(formulario="acta_siph").count() == 2


def test_la_asignada_se_completa_desde_la_app_con_el_acta():
    comedor = _comedor(SECOS)
    tecnico, client = _territorial("acta_patch", comedor.provincia)
    acta = crear_seguimiento_pnud_asignado(
        comedor,
        json.dumps({"gestionar_uid": str(tecnico.id), "nombre": "T"}),
        "acta_siph",
    )

    response = client.patch(
        _url(comedor, acta.id), {"datos": DATOS_ACTA}, format="json"
    )

    assert response.status_code == 200, response.data
    acta.refresh_from_db()
    assert acta.datos["funcionamiento"] == "Abierto, sin actividad"
    assert acta.estado_validacion == PENDIENTE


# ------------------------------------------------------------- versionado


def test_clave_definicion_versiona_solo_el_siph():
    assert clave_definicion("siph", {"version_formulario": 2, "a": 1}) == "siph"
    assert clave_definicion("siph", DATOS_V1) == "siph_v1"
    assert clave_definicion("siph", {}) == "siph"
    assert clave_definicion("siph", None) == "siph"
    assert clave_definicion("acta_siph", DATOS_ACTA) == "acta_siph"
    assert clave_definicion("iia", {"x": 1}) == "iia"


def test_ninguna_es_combinable_en_v2_y_sigue_exclusiva_en_v1():
    assert opciones_exclusivas("siph") == {}
    assert opciones_exclusivas("acta_siph") == {}
    assert opciones_exclusivas("siph_v1") == {
        "mejoras": "Ninguna",
        "dificultades": "Ninguna",
    }
    comedor = _comedor(TRADICIONAL)
    _, client = _territorial("ninguna_v", comedor.provincia)

    def alta(uuid, datos):
        return client.post(
            _url(comedor),
            {"client_uuid": uuid, "formulario": "siph", "datos": datos},
            format="json",
        )

    v2 = alta("ning-v2", {**DATOS_V2, "mejoras": ["Ninguna", "Otras"]})
    v1 = alta("ning-v1", {**DATOS_V1, "mejoras": ["Ninguna", "Otras"]})

    assert v2.status_code == 201, v2.data
    assert v1.status_code == 400
    assert "mejoras" in v1.data["detail"]


def test_la_tabla_de_actividad_v2_es_plana_y_v1_sigue_con_filas():
    comedor = _comedor(TRADICIONAL)
    _, client = _territorial("tablas", comedor.provincia)

    def alta(uuid, datos):
        return client.post(
            _url(comedor),
            {"client_uuid": uuid, "formulario": "siph", "datos": datos},
            format="json",
        )

    # Una lista de filas mal formada se rechaza con la definición v1.
    malo_v1 = alta("tabla-v1", {**DATOS_V1, "actividades": "no es lista"})
    ok_v2 = alta("tabla-v2", DATOS_V2)

    assert malo_v1.status_code == 400
    assert "actividades" in malo_v1.data["detail"]
    assert ok_v2.status_code == 201, ok_v2.data


def test_el_detalle_de_un_siph_v1_no_cambia(client):
    comedor = _comedor(SECOS)
    tecnico, _ = _territorial("det_v1", comedor.provincia)
    siph = _registro(comedor, tecnico, "siph", DATOS_V1)
    _coordinador(client)

    html = _detalle(client, siph)

    # Estructura vieja: secciones numeradas del papel anterior.
    assert "1. DATOS DEL ENTREVISTADO" in html
    assert "10. LA ENTREVISTA SE REALIZÓ DE FORMA:" in html
    assert "¿La actividad visitada se realiza en el espacio comunitario?" in html
    assert "Funcionamiento" in html
    assert "Sin novedades v1." in html
    assert "Taller de murga" in html
    assert "Version formulario" not in html
    secciones = respuestas_por_seccion("siph", DATOS_V1)
    assert [s["titulo"] for s in secciones][:2] == [
        "FORMULARIO DE SEGUIMIENTO DE ESPACIOS COMUNITARIOS - SERVICIOS INTEGRALES DE PROMOCIÓN HUMANA",
        "1. DATOS DEL ENTREVISTADO",
    ]


def test_el_pdf_de_un_siph_v1_usa_la_plantilla_y_el_contexto_de_siempre(client):
    comedor = _comedor(SECOS)
    tecnico, _ = _territorial("pdf_v1", comedor.provincia)
    siph = _registro(comedor, tecnico, "siph", DATOS_V1)
    _coordinador(client)

    texto_docx = _texto_docx(siph)
    contexto = contexto_docx_siph(siph)
    response = client.get(
        reverse(
            "seguimiento_pnud_pdf", kwargs={"comedor_pk": comedor.id, "pk": siph.id}
        )
    )

    # Plantilla v1: pregunta del papel anterior y casillas de funcionamiento.
    assert "¿La actividad visitada se realiza" in texto_docx
    assert "Abierto, con actividad" in texto_docx
    assert "Cargo o Función" not in texto_docx
    assert contexto["x_abierto_con"] == "X"
    assert contexto["actividades"][0]["personas"] == "18"
    assert nombre_archivo_siph(siph) == f"seguimiento-siph-{siph.id}"
    assert response.status_code == 200
    assert response["Content-Disposition"] == (
        f'attachment; filename="seguimiento-siph-{siph.id}.pdf"'
    )
    texto = _texto_pdf(response.content)
    assert "Sin novedades v1." in texto
    assert "Rosa Díaz" in texto
    assert "¿La actividad visitada se realiza" in texto


def test_un_siph_sin_datos_y_uno_v2_usan_la_plantilla_nueva(client):
    comedor = _comedor(SECOS)
    tecnico, _ = _territorial("plantilla_v2", comedor.provincia)
    vacio = _registro(comedor, tecnico, "siph", {})
    v2 = _registro(comedor, tecnico, "siph", DATOS_V2)

    for seguimiento in (vacio, v2):
        texto = _texto_docx(seguimiento)
        assert "Cargo o Función" in texto
        assert "3.2.1. En caso de responder NO, justificar" in texto
        assert "10. LA ENTREVISTA" not in texto
    assert "¿La actividad visitada se realiza" not in _texto_docx(v2)
    assert "Sin novedades v2." in _texto_docx(v2)


# --------------------------------------------------------------- detalle


def test_el_detalle_v2_usa_las_etiquetas_literales_y_oculta_la_version(client):
    comedor = _comedor(SECOS)
    tecnico, _ = _territorial("det_v2", comedor.provincia)
    siph = _registro(comedor, tecnico, "siph", DATOS_V2)
    _coordinador(client)

    html = _detalle(client, siph)

    assert "1. DATOS DE LA PERSONA ENTREVISTADA" in html
    assert "2.1.Nombre de la actividad:" in html
    assert "3.5.¿Qué dificultades surgieron desde la recepción de los fondos?" in html
    assert "Cargo o Función" in html
    assert "Coordinadora" in html
    assert "Ninguna" in html
    assert "Version formulario" not in html
    assert "10. LA ENTREVISTA" not in html
    assert "Descargar PDF" in html


def test_las_dos_preguntas_3_2_del_acta_guardan_y_recuperan_sin_colisionar(client):
    comedor = _comedor(TRADICIONAL)
    tecnico, api = _territorial("acta_det", comedor.provincia)
    _coordinador(client)
    alta = api.post(
        _url(comedor),
        {"client_uuid": "acta-3-2", "formulario": "acta_siph", "datos": DATOS_ACTA},
        format="json",
    )
    assert alta.status_code == 201, alta.data
    acta = SeguimientoPnud.objects.get(client_uuid="acta-3-2")

    html = _detalle(client, acta)
    recuperado = api.get(_url(comedor)).data

    assert acta.datos["mejoras_percibidas"] == "Mejoró la asistencia"
    assert acta.datos["dificultades_surgidas"] == "Demoras en el pago"
    assert html.count("3.2. ¿") == 2
    assert "3.2. ¿Percibieron mejoras" in html
    assert "3.2. ¿Surgieron dificultades" in html
    assert "Mejoró la asistencia" in html and "Demoras en el pago" in html
    assert "Cargo o función" in html
    assert "1. FUNCIONAMIENTO" in html
    assert "Abierto, sin actividad" in html
    assert "Cantidad de personas observadas" in html
    item = next(i for i in recuperado["items"] if i["formulario"] == "acta_siph")
    assert item["datos"]["dificultades_surgidas"] == "Demoras en el pago"


# ------------------------------------------------------------------- PDF


def test_el_pdf_de_v2_trae_las_respuestas_y_ningun_tag_sin_resolver(client):
    comedor = _comedor(TRADICIONAL)
    tecnico, _ = _territorial("pdf_v2", comedor.provincia)
    siph = _registro(comedor, tecnico, "siph", DATOS_V2)
    _coordinador(client)

    response = client.get(
        reverse(
            "seguimiento_pnud_pdf", kwargs={"comedor_pk": comedor.id, "pk": siph.id}
        )
    )

    assert response.status_code == 200
    assert response["Content-Type"] == "application/pdf"
    texto = _texto_pdf(response.content)
    assert "{{" not in texto and "{%" not in texto
    for esperado in (
        "-Referente Organización y/o Referente del Espacio Comunitario-",
        "Espacio SIPH",
        "SIPH-77",
        "Rosa Díaz",
        "Coordinadora",
        "Taller de murga",
        "Lunes, Miércoles",
        "Mitre",
        "Vestuario de la murga",
        "Apoyo escolar",
        "Sin novedades v2.",
        "3.3.2 ¿En qué consisten o a qué se destinan estos recursos?",
    ):
        assert esperado in texto, esperado


def test_el_pdf_del_acta_trae_las_respuestas_desde_sisoc_y_desde_la_app(client):
    comedor = _comedor(SECOS)
    tecnico, api = _territorial("pdf_acta", comedor.provincia)
    acta = _registro(comedor, tecnico, "acta_siph", DATOS_ACTA)
    _coordinador(client)

    sisoc = client.get(
        reverse(
            "seguimiento_pnud_pdf", kwargs={"comedor_pk": comedor.id, "pk": acta.id}
        )
    )
    app = api.get(f"{_url(comedor, acta.id)}pdf/")

    assert nombre_archivo_siph(acta) == f"acta-seguimiento-siph-{acta.id}"
    assert sisoc["Content-Disposition"] == (
        f'attachment; filename="acta-seguimiento-siph-{acta.id}.pdf"'
    )
    for response in (sisoc, app):
        assert response.status_code == 200
        texto = _texto_pdf(response.content)
        assert "{{" not in texto and "{%" not in texto
        for esperado in (
            "ACTA DE SEGUIMIENTO DE ESPACIOS COMUNITARIOS",
            "-Responsable Actividad SIPH-",
            "Murga del barrio",
            "Feriado local",
            "Rosa Díaz",
            "Cargo o función",
            "Taller de murga",
            "18",
            "Mejoró la asistencia",
            "Demoras en el pago",
            "Sin novedades acta.",
        ):
            assert esperado in texto, esperado


def test_los_contextos_marcan_las_casillas_de_cada_version():
    comedor = _comedor(SECOS)
    tecnico, _ = _territorial("ctx", comedor.provincia)
    v2 = _registro(comedor, tecnico, "siph", DATOS_V2)
    acta = _registro(comedor, tecnico, "acta_siph", DATOS_ACTA)

    contexto = contexto_docx_siph_v2(v2)
    ctx_acta = contexto_docx_acta_siph(acta)

    assert contexto["cb_mejora_2"] == "☒"  # Incorporación de nuevos talleristas
    assert contexto["cb_mejora_8"] == "☒"  # Ninguna, combinable
    assert contexto["cb_mejora_1"] == "□"
    assert contexto["cb_dif_3"] == "☒" and contexto["cb_dif_5"] == "☒"
    assert contexto["tipo"] == "Culturales y/o artísticas"
    assert contexto["actividad_en_espacio_motivo"] == "\t"
    assert ctx_acta["x_abierto_sin"] == "X" and ctx_acta["x_cerrado"] == ""
    assert ctx_acta["actividad_nombre"] == "Taller de murga"
    assert ctx_acta["personas"] == "18"


def test_la_firma_del_acta_va_como_imagen(settings, tmp_path):
    import base64  # pylint: disable=import-outside-toplevel

    from django.core.files.base import (  # pylint: disable=import-outside-toplevel
        ContentFile,
    )
    from django.core.files.storage import (  # pylint: disable=import-outside-toplevel
        default_storage,
    )

    settings.MEDIA_ROOT = str(tmp_path)
    comedor = _comedor(SECOS)
    tecnico, _ = _territorial("firma_acta", comedor.provincia)
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
    )
    nombre = default_storage.save(
        f"firmas/{comedor.id}/entrevistado.png", ContentFile(png)
    )
    con = _registro(
        comedor,
        tecnico,
        "acta_siph",
        {**DATOS_ACTA, "firma_entrevistado": default_storage.url(nombre)},
    )
    sin = _registro(comedor, tecnico, "acta_siph", DATOS_ACTA)

    def medios(seguimiento):
        z = zipfile.ZipFile(docx_siph(seguimiento))
        return [n for n in z.namelist() if n.startswith("word/media/")]

    assert len(medios(con)) == len(medios(sin)) + 1


def test_el_pdf_solo_existe_para_el_siph_y_el_acta(client):
    comedor = _comedor(TRADICIONAL)
    tecnico, api = _territorial("pdf_otros", comedor.provincia)
    otro = _registro(comedor, tecnico, "iia", {"funcionamiento": "Cerrado"})
    _coordinador(client)

    sisoc = client.get(
        reverse(
            "seguimiento_pnud_pdf", kwargs={"comedor_pk": comedor.id, "pk": otro.id}
        )
    )
    app = api.get(f"{_url(comedor, otro.id)}pdf/")

    assert sisoc.status_code == 404
    assert app.status_code == 404


def test_las_plantillas_nuevas_no_traen_comentarios_ni_textos_de_trabajo():
    from django.apps import apps  # pylint: disable=import-outside-toplevel

    base = f"{apps.get_app_config('relevamientos').path}/templates/relevamientos/docx/"
    for nombre in ("seguimiento_siph_v2.docx", "acta_seguimiento_siph.docx"):
        z = zipfile.ZipFile(base + nombre)
        assert not [n for n in z.namelist() if "comment" in n.lower()], nombre
        xml = z.read("word/document.xml").decode("utf-8")
        assert "Gescom" not in xml and "GESCOM" not in xml
        # El logo institucional va en el encabezado de la primera página.
        assert [n for n in z.namelist() if n.startswith("word/media/")], nombre


SCRIPT_PLANTILLAS_2026 = (
    Path(__file__).resolve().parents[1]
    / "relevamientos"
    / "scripts"
    / "armar_plantillas_siph_2026.py"
)
DOCX_VERSIONADOS = (
    SCRIPT_PLANTILLAS_2026.parents[1] / "templates" / "relevamientos" / "docx"
)


@pytest.mark.parametrize(
    "nombre", ["seguimiento_siph_v2.docx", "acta_seguimiento_siph.docx"]
)
def test_el_script_regenera_las_plantillas_versionadas(tmp_path, monkeypatch, nombre):
    monkeypatch.setattr(sys, "argv", ["armar", str(tmp_path)])

    runpy.run_path(str(SCRIPT_PLANTILLAS_2026), run_name="__main__")

    # El cuerpo generado es el mismo que el versionado: la plantilla del repo
    # sale del script y no quedó editada a mano.
    with (
        zipfile.ZipFile(tmp_path / nombre) as generado,
        zipfile.ZipFile(DOCX_VERSIONADOS / nombre) as versionado,
    ):
        xml = generado.read("word/document.xml").decode("utf-8")
        assert xml == versionado.read("word/document.xml").decode("utf-8")
    assert "{{ tecnico_nombre }}" in xml
    assert "{{ comentarios_finales }}" in xml
