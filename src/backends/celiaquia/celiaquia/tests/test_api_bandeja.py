"""Bandeja y reporte de la API v2: filtros, conteos y exportaciones.

Todo respeta el mismo alcance por rol que el listado (`scope_expedientes`):
un conteo o una exportacion que lo saltee filtraria datos de otra provincia.
"""

from io import BytesIO

import pytest
from django.urls import reverse
from openpyxl import load_workbook

from celiaquia.models import AsignacionTecnico, EstadoExpediente
from celiaquia.tests.test_api import (
    _coordinador,
    _expediente_con_legajo,
    _provincial,
    _tecnico,
    otro_territorio,  # noqa: F401  (fixture)
    territorio,  # noqa: F401  (fixture)
)

pytestmark = pytest.mark.django_db

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _estado(expediente, nombre):
    expediente.estado, _ = EstadoExpediente.objects.get_or_create(nombre=nombre)
    expediente.save(update_fields=["estado"])
    return expediente


def _filas(response):
    libro = load_workbook(BytesIO(b"".join(response.streaming_content)))
    return [list(fila) for fila in libro.active.iter_rows(values_only=True)]


def test_filtra_por_id_dentro_del_alcance(client, territorio, otro_territorio):
    coord = _coordinador()
    prov = _provincial("prov_id", territorio[0])
    propio, _ = _expediente_con_legajo(prov, territorio, "30111111", "A")
    ajeno, _ = _expediente_con_legajo(coord, otro_territorio, "30222222", "B")

    client.force_login(prov)
    url = reverse("celiaquia-expediente-list")
    assert [e["id"] for e in client.get(url, {"id": propio.pk}).json()["results"]] == [
        propio.pk
    ]
    # El de otra provincia no aparece aunque se pida su id.
    assert client.get(url, {"id": ajeno.pk}).json()["results"] == []
    # Un id no numerico no rompe: no devuelve nada.
    assert client.get(url, {"id": "abc"}).json()["results"] == []


def test_listado_trae_equipo_tecnico_y_legajos_por_revision(client, territorio):
    coord = _coordinador()
    tec = _tecnico("tec_lista")
    tec.first_name, tec.last_name = "Laura", "Mendez"
    tec.save()
    expediente, legajo = _expediente_con_legajo(coord, territorio, "30333333", "C")
    legajo.revision_tecnico = "SUBSANAR"
    legajo.save(update_fields=["revision_tecnico"])
    _, otro = _expediente_con_legajo(coord, territorio, "30444444", "C2")
    otro.expediente = expediente
    otro.revision_tecnico = "SUBSANADO"
    otro.save(update_fields=["expediente", "revision_tecnico"])
    AsignacionTecnico.objects.create(expediente=expediente, tecnico=tec, activa=True)

    client.force_login(coord)
    fila = next(
        e
        for e in client.get(reverse("celiaquia-expediente-list")).json()["results"]
        if e["id"] == expediente.pk
    )

    assert fila["equipo_tecnico"] == ["Laura Mendez"]
    assert fila["legajos_a_subsanar"] == 1
    assert fila["legajos_subsanados"] == 1


def test_conteos_por_estado_respetan_alcance_y_filtros(
    client, territorio, otro_territorio
):
    coord = _coordinador()
    prov = _provincial("prov_conteo", territorio[0])
    a, _ = _expediente_con_legajo(prov, territorio, "30555555", "D1")
    b, _ = _expediente_con_legajo(prov, territorio, "30666666", "D2")
    c, _ = _expediente_con_legajo(coord, otro_territorio, "30777777", "D3")
    _estado(a, "EN_ESPERA")
    _estado(b, "ASIGNADO")
    _estado(c, "ASIGNADO")

    client.force_login(prov)
    url = reverse("celiaquia-expediente-conteos")
    data = client.get(url).json()
    assert data == {"total": 2, "por_estado": {"EN_ESPERA": 1, "ASIGNADO": 1}}

    # El filtro de estado no se aplica: los chips necesitan todos los estados.
    assert client.get(url, {"estado": "ASIGNADO"}).json()["total"] == 2
    # Los demas filtros si.
    assert client.get(url, {"numero_expediente": "D1"}).json() == {
        "total": 1,
        "por_estado": {"EN_ESPERA": 1},
    }


def test_exportar_busqueda_entrega_xlsx_filtrado_y_acotado(
    client, territorio, otro_territorio
):
    coord = _coordinador()
    prov = _provincial("prov_export", territorio[0])
    propio, _ = _expediente_con_legajo(prov, territorio, "30888888", "E1")
    _expediente_con_legajo(coord, otro_territorio, "30999999", "E2")

    client.force_login(prov)
    response = client.get(reverse("celiaquia-expediente-exportar"))

    assert response.status_code == 200
    assert response["Content-Type"] == XLSX
    assert "attachment" in response["Content-Disposition"]
    filas = _filas(response)
    assert filas[0][:5] == [
        "ID",
        "Número de expediente",
        "Creación",
        "Provincia",
        "Estado",
    ]
    assert [fila[0] for fila in filas[1:]] == [propio.pk]


def test_exportar_reporte_es_solo_resumen_sin_datos_personales(client, territorio):
    coord = _coordinador()
    _expediente_con_legajo(coord, territorio, "27123456789", "R1")

    client.force_login(coord)
    response = client.get(reverse("celiaquia-reporte-exportar"))

    assert response.status_code == 200
    assert response["Content-Type"] == XLSX
    texto = str(_filas(response))
    assert "Legajos" in texto
    assert "27123456789" not in texto
    assert "Perez" not in texto


def test_exportar_reporte_exige_el_permiso_del_reporte(client):
    tec = _tecnico("tec_sin_reporte")
    client.force_login(tec)

    assert client.get(reverse("celiaquia-reporte-exportar")).status_code == 403


def test_conteos_y_exportar_exigen_permiso_de_expedientes(client):
    from django.contrib.auth.models import User

    client.force_login(User.objects.create_user("sin_perm_bandeja", password="x"))
    for nombre in ("celiaquia-expediente-conteos", "celiaquia-expediente-exportar"):
        assert client.get(reverse(nombre)).status_code == 403


def test_id_con_digitos_unicode_no_rompe(client, territorio):
    client.force_login(_coordinador())
    response = client.get(reverse("celiaquia-expediente-list"), {"id": "²"})
    assert response.status_code == 200
    assert response.json()["results"] == []


def test_legajo_dado_de_baja_no_se_cuenta(client, territorio):
    coord = _coordinador()
    expediente, legajo = _expediente_con_legajo(coord, territorio, "30101010", "S")
    legajo.revision_tecnico = "SUBSANAR"
    legajo.save(update_fields=["revision_tecnico"])
    legajo.delete()

    client.force_login(coord)
    fila = next(
        e
        for e in client.get(reverse("celiaquia-expediente-list")).json()["results"]
        if e["id"] == expediente.pk
    )
    assert fila["legajos_total"] == 0
    assert fila["legajos_a_subsanar"] == 0


def test_exportar_neutraliza_formulas(client, territorio):
    prov = _provincial("prov_formula", territorio[0])
    expediente, _ = _expediente_con_legajo(prov, territorio, "30202020", "F")
    expediente.numero_expediente = '=HYPERLINK("http://x","a")'
    expediente.save(update_fields=["numero_expediente"])

    client.force_login(prov)
    response = client.get(reverse("celiaquia-expediente-exportar"))
    libro = load_workbook(BytesIO(b"".join(response.streaming_content)))
    celda = libro.active["B2"]
    assert celda.data_type == "s"
    assert not str(celda.value).startswith("=")


def test_tecnico_solo_cuenta_y_exporta_lo_asignado(client, territorio, otro_territorio):
    coord = _coordinador()
    tec = _tecnico("tec_exportar")
    asignado, _ = _expediente_con_legajo(coord, territorio, "30303030", "T1")
    _expediente_con_legajo(coord, otro_territorio, "30404040", "T2")
    AsignacionTecnico.objects.create(expediente=asignado, tecnico=tec, activa=True)

    client.force_login(tec)
    assert client.get(reverse("celiaquia-expediente-conteos")).json()["total"] == 1
    filas = _filas(client.get(reverse("celiaquia-expediente-exportar")))
    assert [fila[0] for fila in filas[1:]] == [asignado.pk]
