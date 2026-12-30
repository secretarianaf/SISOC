"""Catálogo de respuestas precargadas del comentario técnico en la API v2 (#3004, S5)."""

import pytest
from django.urls import reverse

from celiaquia.models import HistorialComentarios
from celiaquia.tests.test_api import (  # noqa: F401  (fixtures y helpers compartidos)
    _coordinador,
    _expediente_con_legajo,
    _provincial,
    territorio,
)

pytestmark = pytest.mark.django_db

URL_CATALOGO = "celiaquia-legajo-catalogo-comentarios-tecnicos"


def test_el_catalogo_lista_los_tres_tipos_con_una_sola_opcion_libre(client):
    client.force_login(_coordinador("coord_cat"))

    response = client.get(reverse(URL_CATALOGO))

    assert response.status_code == 200
    tipos = {fila["tipo"]: fila for fila in response.json()}
    assert set(tipos) == {"RENAPER", "ANSES", "CONDICION_DIAGNOSTICA"}
    assert tipos["CONDICION_DIAGNOSTICA"]["etiqueta"] == "Condición diagnóstica"
    for fila in tipos.values():
        assert len(fila["observaciones"]) > 1
        libres = [o for o in fila["observaciones"] if o["libre"]]
        assert [o["codigo"] for o in libres] == ["OTROS"]
        assert all(o["texto"] for o in fila["observaciones"])


def test_el_catalogo_no_se_expone_a_la_provincia(client, territorio):  # noqa: F811
    client.force_login(_provincial("prov_cat", territorio[0]))

    assert client.get(reverse(URL_CATALOGO)).status_code == 403


def _crear(client, legajo, datos):
    return client.post(
        reverse("celiaquia-legajo-crear-comentario-tecnico", kwargs={"pk": legajo.pk}),
        datos,
        content_type="application/json",
    )


def test_comentario_con_codigo_del_catalogo_no_pide_texto_libre(
    client, territorio  # noqa: F811
):
    owner = _provincial("prov_cat_2", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, "40000101", "CAT1", estado="ASIGNADO"
    )
    client.force_login(_coordinador("coord_cat_2"))

    response = _crear(
        client,
        legajo,
        {
            "tipo_documento": "ANSES",
            "tiene_observaciones": "SI",
            "observacion_codigo": "ANSES_REGISTRA_OBRA_SOCIAL",
        },
    )

    assert response.status_code == 201
    comentario = HistorialComentarios.objects.get(legajo=legajo)
    assert comentario.observacion_codigo == "ANSES_REGISTRA_OBRA_SOCIAL"
    assert comentario.comentario == "Según CODEM, registra Obra Social."


def test_comentario_otros_sigue_exigiendo_y_guardando_texto_libre(
    client, territorio  # noqa: F811
):
    owner = _provincial("prov_cat_3", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, "40000102", "CAT2", estado="ASIGNADO"
    )
    client.force_login(_coordinador("coord_cat_3"))

    sin_texto = _crear(
        client,
        legajo,
        {
            "tipo_documento": "ANSES",
            "tiene_observaciones": "SI",
            "observacion_codigo": "OTROS",
        },
    )
    con_texto = _crear(
        client,
        legajo,
        {
            "tipo_documento": "ANSES",
            "tiene_observaciones": "SI",
            "observacion_codigo": "OTROS",
            "observacion_libre": "falta el dorso",
        },
    )

    assert sin_texto.status_code == 400
    assert con_texto.status_code == 201
    assert (
        "falta el dorso" in HistorialComentarios.objects.get(legajo=legajo).comentario
    )
