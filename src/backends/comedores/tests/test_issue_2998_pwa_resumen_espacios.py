"""#2998: resumen agregado de estado por espacio para la PWA."""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from comedores.models import CapacitacionComedorCertificado, Comedor, Programas
from comunicados.models import (
    Comunicado,
    EstadoComunicado,
    SubtipoComunicado,
    TipoComunicado,
)
from core.models import Provincia
from organizaciones.models import Organizacion
from pwa.models import (
    AccesoComedorPWA,
    AccesoOrganizacionPWA,
    CoordinadorEquipoTecnicoPWA,
    LecturaMensajePWA,
)
from rendicioncuentasmensual.models import RendicionCuentaMensual

URL = "/api/pwa/espacios/resumen/"
CLAVES_SUMMARY = (
    "unread_count",
    "unread_general_count",
    "unread_espacio_count",
    "unread_organizacion_count",
    "unread_grouped_count",
    "unread_general_ids",
    "unread_organizacion_ids",
    "unread_rendicion_ids",
    "unread_espacio_non_rendicion_count",
)


def _user(username):
    return get_user_model().objects.create_user(
        username=username, email=f"{username}@example.com", password="testpass123"
    )


def _client(user):
    token, _ = Token.objects.get_or_create(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    return client


def _acceso(user, comedor, **extra):
    # Una organización con acceso puede haber creado ya el acceso del espacio.
    acceso, _ = AccesoComedorPWA.objects.update_or_create(
        user=user,
        comedor=comedor,
        defaults={
            "rol": extra.pop("rol", AccesoComedorPWA.ROL_REPRESENTANTE),
            "activo": True,
            **extra,
        },
    )
    return acceso


def _comunicado(creador, titulo, *, comedor=None, organizaciones=None, **extra):
    comunicado = Comunicado.objects.create(
        titulo=titulo,
        cuerpo=extra.pop("cuerpo", "Contenido"),
        estado=extra.pop("estado", EstadoComunicado.PUBLICADO),
        tipo=TipoComunicado.EXTERNO,
        subtipo=extra.pop("subtipo", SubtipoComunicado.COMEDORES),
        para_todos_comedores=extra.pop("para_todos_comedores", False),
        fecha_publicacion=timezone.now(),
        fecha_vencimiento=extra.pop("fecha_vencimiento", None),
        usuario_creador=creador,
        usuario_ultima_modificacion=creador,
    )
    if comedor is not None:
        comunicado.comedores.add(comedor)
    if organizaciones:
        comunicado.organizaciones.set(organizaciones)
    return comunicado


def _rendicion(comedor, *, estado, numero):
    return RendicionCuentaMensual.objects.create(
        comedor=comedor,
        mes=4,
        anio=2026,
        convenio=f"Convenio {numero}",
        numero_rendicion=numero,
        periodo_inicio=timezone.now().date(),
        periodo_fin=timezone.now().date(),
        estado=estado,
    )


def _marcador(rendicion):
    return f"Revisar.\n[SISOC_ACCION]rendicion_detalle:{rendicion.id}[/SISOC_ACCION]"


def _leer(user, comunicado, comedor):
    LecturaMensajePWA.objects.create(
        user=user,
        comunicado=comunicado,
        comedor=comedor,
        visto=True,
        fecha_visto=timezone.now(),
    )


def _certificado(comedor, capacitacion, estado, *, con_archivo):
    return CapacitacionComedorCertificado.objects.create(
        comedor=comedor,
        capacitacion=capacitacion,
        estado=estado,
        archivo=(
            SimpleUploadedFile("cert.pdf", b"pdf", content_type="application/pdf")
            if con_archivo
            else None
        ),
    )


@pytest.fixture
def escenario(db):
    """Representante con espacios por organización y directos, más ruido fuera de alcance."""
    provincia = Provincia.objects.create(nombre="Buenos Aires")
    programa = Programas.objects.create(nombre="Abordaje Comunitario")
    alimentar = Programas.objects.create(nombre="Alimentar Comunidad")
    organizacion = Organizacion.objects.create(nombre="Organizacion Resumen")
    otra_organizacion = Organizacion.objects.create(nombre="Otra Organizacion")

    def comedor(nombre, **extra):
        return Comedor.objects.create(
            nombre=nombre,
            provincia=provincia,
            programa=extra.pop("programa", programa),
            **extra,
        )

    org_a = comedor("A org", organizacion=organizacion)
    org_b = comedor("B org", organizacion=organizacion)
    directo = comedor("C directo", organizacion=otra_organizacion)
    ajeno = comedor("D ajeno")
    no_visible = comedor("E no visible", programa=alimentar)

    user = _user("rep_resumen")
    user.user_permissions.add(
        Permission.objects.get(
            content_type__app_label="rendicioncuentasmensual",
            codename="manage_mobile_rendicion",
        )
    )
    AccesoOrganizacionPWA.objects.create(user=user, organizacion=organizacion)
    for espacio in (org_a, org_b):
        _acceso(
            user,
            espacio,
            organizacion=organizacion,
            tipo_asociacion=AccesoComedorPWA.TIPO_ASOCIACION_ORGANIZACION,
        )
    _acceso(user, directo)
    _acceso(user, no_visible)
    _acceso(_user("otro_rep"), ajeno)

    institucional = _comunicado(
        user, "Institucional", subtipo=SubtipoComunicado.INSTITUCIONAL
    )
    _leer(user, institucional, org_a)
    _comunicado(user, "Para todos", para_todos_comedores=True)
    _comunicado(user, "Solo A", comedor=org_a)
    leido_en_c = _comunicado(user, "Solo C", comedor=directo)
    _leer(user, leido_en_c, directo)
    _comunicado(user, "Solo ajeno", comedor=ajeno)
    _comunicado(
        user,
        "Organizacion",
        subtipo=SubtipoComunicado.ORGANIZACIONES,
        organizaciones=[organizacion],
    )
    _comunicado(
        user,
        "Otra organizacion",
        subtipo=SubtipoComunicado.ORGANIZACIONES,
        organizaciones=[otra_organizacion],
    )
    _comunicado(
        user,
        "Vencido",
        comedor=org_a,
        fecha_vencimiento=timezone.now() - timedelta(days=1),
    )
    _comunicado(user, "Borrador", comedor=org_a, estado=EstadoComunicado.BORRADOR)
    abierta = _rendicion(org_a, estado=RendicionCuentaMensual.ESTADO_REVISION, numero=1)
    finalizada = _rendicion(
        directo, estado=RendicionCuentaMensual.ESTADO_FINALIZADA, numero=2
    )
    _comunicado(user, "Rendicion A", comedor=org_a, cuerpo=_marcador(abierta))
    _comunicado(user, "Rendicion C", comedor=directo, cuerpo=_marcador(finalizada))

    rechazado = CapacitacionComedorCertificado.ESTADO_RECHAZADO
    _certificado(
        org_a,
        CapacitacionComedorCertificado.CAPACITACION_PAUTAS_HIGIENE,
        rechazado,
        con_archivo=True,
    )
    _certificado(
        org_a,
        CapacitacionComedorCertificado.CAPACITACION_SEGURIDAD_COCINA,
        CapacitacionComedorCertificado.ESTADO_ACEPTADO,
        con_archivo=True,
    )
    _certificado(
        directo,
        CapacitacionComedorCertificado.CAPACITACION_RETIRO_USO_TARJETA,
        rechazado,
        con_archivo=False,
    )
    _certificado(
        ajeno,
        CapacitacionComedorCertificado.CAPACITACION_PAUTAS_HIGIENE,
        rechazado,
        con_archivo=True,
    )
    return {
        "user": user,
        "visibles": [org_a, org_b, directo],
        "ajeno": ajeno,
        "no_visible": no_visible,
    }


@pytest.mark.django_db
def test_resumen_coincide_con_los_endpoints_por_espacio(escenario):
    client = _client(escenario["user"])

    response = client.get(URL)

    assert response.status_code == 200
    por_espacio = {item["espacio_id"]: item for item in response.json()}
    for espacio in escenario["visibles"]:
        item = por_espacio[espacio.id]
        mensajes = client.get(f"/api/pwa/espacios/{espacio.id}/mensajes/").json()
        capacitaciones = client.get(f"/api/comedores/{espacio.id}/capacitaciones/")
        rechazadas = [
            row
            for row in capacitaciones.json()["results"]
            if row["estado"] == CapacitacionComedorCertificado.ESTADO_RECHAZADO
        ]
        assert {clave: item[clave] for clave in CLAVES_SUMMARY} == {
            clave: mensajes[clave] for clave in CLAVES_SUMMARY
        }
        assert item["mensajes_no_leidos"] == mensajes["unread_count"]
        assert item["capacitaciones_rechazadas"] == len(rechazadas)


@pytest.mark.django_db
def test_resumen_devuelve_valores_esperados(escenario):
    org_a, org_b, directo = escenario["visibles"]

    data = _client(escenario["user"]).get(URL).json()

    por_espacio = {item["espacio_id"]: item for item in data}
    # A: para todos, solo A, organizacion, rendicion abierta (institucional leído).
    assert por_espacio[org_a.id]["unread_count"] == 4
    assert por_espacio[org_a.id]["unread_general_ids"] == []
    assert len(por_espacio[org_a.id]["unread_rendicion_ids"]) == 1
    assert por_espacio[org_a.id]["capacitaciones_rechazadas"] == 1
    # B: para todos y organizacion.
    assert por_espacio[org_b.id]["unread_count"] == 2
    assert len(por_espacio[org_b.id]["unread_organizacion_ids"]) == 1
    assert por_espacio[org_b.id]["capacitaciones_rechazadas"] == 0
    # C: para todos (solo C leído, rendición finalizada oculta, sin la otra organización).
    assert por_espacio[directo.id]["unread_count"] == 1
    assert por_espacio[directo.id]["unread_organizacion_ids"] == []
    assert por_espacio[directo.id]["capacitaciones_rechazadas"] == 1


@pytest.mark.django_db
def test_resumen_respeta_el_alcance(escenario):
    data = _client(escenario["user"]).get(URL).json()

    ids = [item["espacio_id"] for item in data]
    assert ids == sorted(espacio.id for espacio in escenario["visibles"])
    assert escenario["ajeno"].id not in ids
    assert escenario["no_visible"].id not in ids


@pytest.mark.django_db
def test_resumen_de_coordinador_solo_ve_su_alcance(escenario):
    org_a = escenario["visibles"][0]
    coordinador = _user("coord_resumen")
    scope = CoordinadorEquipoTecnicoPWA.objects.create(user=coordinador, activo=True)
    scope.comedores_adicionales.add(org_a)

    data = _client(coordinador).get(URL).json()

    assert [item["espacio_id"] for item in data] == [org_a.id]


@pytest.mark.django_db
def test_resumen_rechaza_usuario_sin_acceso_pwa_y_anonimo(db):
    assert APIClient().get(URL).status_code == 401
    assert _client(_user("sin_pwa")).get(URL).status_code == 403


@pytest.mark.django_db
def test_resumen_sin_espacios_devuelve_lista_vacia(db):
    coordinador = _user("coord_vacio")
    CoordinadorEquipoTecnicoPWA.objects.create(user=coordinador, activo=True)

    response = _client(coordinador).get(URL)

    assert response.status_code == 200
    assert response.json() == []


def _queries_resumen(cantidad, sufijo):
    provincia = Provincia.objects.create(nombre=f"Provincia {sufijo}")
    programa = Programas.objects.create(nombre="Abordaje Comunitario")
    organizacion = Organizacion.objects.create(nombre=f"Org {sufijo}")
    user = _user(f"rep_{sufijo}")
    AccesoOrganizacionPWA.objects.create(user=user, organizacion=organizacion)
    for indice in range(cantidad):
        espacio = Comedor.objects.create(
            nombre=f"Espacio {sufijo} {indice}",
            provincia=provincia,
            programa=programa,
            organizacion=organizacion,
        )
        _acceso(
            user,
            espacio,
            organizacion=organizacion,
            tipo_asociacion=AccesoComedorPWA.TIPO_ASOCIACION_ORGANIZACION,
        )
        mensaje = _comunicado(user, f"Mensaje {indice}", comedor=espacio)
        _leer(user, mensaje, espacio)
        rendicion = _rendicion(
            espacio, estado=RendicionCuentaMensual.ESTADO_REVISION, numero=indice + 1
        )
        _comunicado(
            user, f"Rendicion {indice}", comedor=espacio, cuerpo=_marcador(rendicion)
        )
        _certificado(
            espacio,
            CapacitacionComedorCertificado.CAPACITACION_PAUTAS_HIGIENE,
            CapacitacionComedorCertificado.ESTADO_RECHAZADO,
            con_archivo=False,
        )
    _comunicado(
        user,
        "Organizacion",
        subtipo=SubtipoComunicado.ORGANIZACIONES,
        organizaciones=[organizacion],
    )
    client = _client(user)
    client.get(URL)
    with CaptureQueriesContext(connection) as contexto:
        response = client.get(URL)
    assert response.status_code == 200
    assert len(response.json()) == cantidad
    return len(contexto.captured_queries)


@pytest.mark.django_db
def test_resumen_hace_las_mismas_queries_con_1_y_con_n_espacios(
    django_assert_max_num_queries,
):
    con_uno = _queries_resumen(1, "uno")
    con_muchos = _queries_resumen(30, "muchos")

    assert con_uno == con_muchos
    with django_assert_max_num_queries(20):
        _client(get_user_model().objects.get(username="rep_muchos")).get(URL)


@pytest.mark.django_db
def test_rechazada_sin_archivo_con_intervencion_historica_no_cuenta(escenario):
    from catalogo_intervenciones.models import SubIntervencion, TipoIntervencion
    from intervenciones.models.intervenciones import Intervencion

    directo = escenario["visibles"][2]
    tipo = TipoIntervencion.objects.create(nombre="Formando Capital Humano")
    sub = SubIntervencion.objects.create(
        nombre="Retiro y Uso de la Tarjeta Alimentar Comunidad",
        tipo_intervencion=tipo,
    )
    Intervencion.objects.create(
        comedor=directo,
        tipo_intervencion=tipo,
        subintervencion=sub,
        tiene_documentacion=True,
        documentacion=SimpleUploadedFile(
            "legacy.pdf", b"pdf", content_type="application/pdf"
        ),
    )
    client = _client(escenario["user"])

    item = next(
        row for row in client.get(URL).json() if row["espacio_id"] == directo.id
    )
    capacitaciones = client.get(f"/api/comedores/{directo.id}/capacitaciones/").json()

    assert item["capacitaciones_rechazadas"] == 0
    assert all(
        row["estado"] != CapacitacionComedorCertificado.ESTADO_RECHAZADO
        for row in capacitaciones["results"]
    )


@pytest.mark.django_db
def test_para_todos_en_comunicado_de_organizacion_no_llega_a_otros_espacios(
    escenario,
):
    """'Para todos' sólo vale para comunicados de espacios, como en el listado."""
    org_a, _org_b, directo = escenario["visibles"]
    client = _client(escenario["user"])
    antes = {item["espacio_id"]: item for item in client.get(URL).json()}
    _comunicado(
        escenario["user"],
        "Organizacion con para todos",
        subtipo=SubtipoComunicado.ORGANIZACIONES,
        organizaciones=[org_a.organizacion],
        para_todos_comedores=True,
    )

    despues = {item["espacio_id"]: item for item in client.get(URL).json()}
    mensajes_directo = client.get(f"/api/pwa/espacios/{directo.id}/mensajes/").json()

    assert despues[directo.id]["unread_count"] == antes[directo.id]["unread_count"]
    assert despues[directo.id]["unread_count"] == mensajes_directo["unread_count"]
    assert despues[org_a.id]["unread_count"] == antes[org_a.id]["unread_count"] + 1
