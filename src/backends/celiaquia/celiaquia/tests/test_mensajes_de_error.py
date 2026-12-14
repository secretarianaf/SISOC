"""D7: los errores llegan en lenguaje claro, sin `['…']` ni HTML como texto."""

from unittest.mock import patch

import pytest
from django.contrib.messages import get_messages
from django.core.exceptions import ValidationError
from django.urls import reverse

from celiaquia.mensajes import texto_de_error
from celiaquia.tests.test_api_escrituras import (
    _expediente_con_legajo,
    _provincial,
    territorio,  # noqa: F401  # pylint: disable=unused-import
)

pytestmark = pytest.mark.django_db

PROCESAR = "celiaquia.views.expediente.ExpedienteService.procesar_expediente"


def test_texto_de_error_une_los_mensajes_sin_formato_de_lista():
    error = ValidationError(["Documento: tiene que ser el CUIL.", "Falta el sexo."])

    assert texto_de_error(error) == "Documento: tiene que ser el CUIL. Falta el sexo."
    assert texto_de_error(ValueError("Algo falló.")) == "Algo falló."


def test_procesar_devuelve_el_error_sin_corchetes_ni_entidades(
    client, territorio
):  # pylint: disable=redefined-outer-name
    owner = _provincial("prov_msj", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "30999111", "MSJ")
    client.force_login(owner)

    with patch(
        PROCESAR,
        side_effect=ValidationError("El archivo no tiene la columna 'documento'."),
    ):
        response = client.post(
            reverse("expediente_procesar", args=[expediente.pk]),
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )

    assert response.status_code == 400
    assert response.json()["error"] == "El archivo no tiene la columna 'documento'."


def test_procesar_sin_ajax_deja_el_mensaje_en_texto_plano(
    client, territorio
):  # pylint: disable=redefined-outer-name
    owner = _provincial("prov_msj2", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "30999112", "MSJ2")
    client.force_login(owner)

    with patch(PROCESAR, side_effect=ValidationError("Falta el sexo.")):
        response = client.post(reverse("expediente_procesar", args=[expediente.pk]))

    textos = [str(m) for m in get_messages(response.wsgi_request)]
    assert textos == ["Falta el sexo."]
