"""Independent S8 probes at the session-authenticated REST seam."""

import pytest
from django.test import Client
from django.urls import reverse
from celiaquia.tests.test_api_escrituras import (
    _coordinador,
    _provincial,
    _tecnico,
    _expediente_con_legajo,
    territorio,
)
from celiaquia.tests.test_api import otro_territorio

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def stable_state_catalog(db):
    # State IDs are process-cached; seed the same catalog before every rolled-back test.
    from celiaquia.models import EstadoExpediente

    for name in ["CRUCE_FINALIZADO", "FINALIZADO", "ASIGNADO", "RECEPCIONADO"]:
        EstadoExpediente.objects.get_or_create(nombre=name)


def endpoint(expediente, action="detail"):
    return reverse(f"celiaquia-expediente-{action}", args=[expediente.pk])


def pending(client, user, expediente):
    client.force_login(user)
    response = client.get(endpoint(expediente))
    assert response.status_code == 200, response.content
    return response.json()["novedades_pendientes"]


def finalize(client, coordinator, expediente):
    client.force_login(coordinator)
    response = client.post(endpoint(expediente, "finalizar"))
    assert response.status_code == 200, response.content


def test_s8_csrf_rejection_then_valid_confirmation_preserves_other_users_and_history(
    territorio,
):
    client = Client(enforce_csrf_checks=True)
    setup = Client()
    owner = _provincial("probe_owner", territorio[0])
    peer = _provincial("probe_peer", territorio[0])
    coord = _coordinador("probe_coord")
    exp, _ = _expediente_con_legajo(
        owner, territorio, "38500401", "PROBE", estado="CRUCE_FINALIZADO"
    )
    finalize(setup, coord, exp)
    ids = pending(client, owner, exp)
    assert len(ids) == 1
    client.force_login(owner)
    before = client.get(endpoint(exp, "historial-estados")).json()
    assert client.post(endpoint(exp, "leer-novedades"), {"ids": ids}).status_code == 403
    assert pending(client, owner, exp) == ids
    token = "a" * 32
    client.cookies["csrftoken"] = token
    response = client.post(
        endpoint(exp, "leer-novedades"), {"ids": ids}, HTTP_X_CSRFTOKEN=token
    )
    assert response.status_code == 204, response.content
    assert pending(client, owner, exp) == []
    assert client.get(endpoint(exp, "historial-estados")).json() == before
    assert pending(client, peer, exp) == ids
    assert pending(client, coord, exp) == []


def test_s8_old_detail_confirmation_cannot_consume_new_event_or_other_expediente(
    client, territorio
):
    owner = _provincial("probe_event_owner", territorio[0])
    coord = _coordinador("probe_event_coord")
    a, _ = _expediente_con_legajo(
        owner, territorio, "38500402", "EVENT-A", estado="CRUCE_FINALIZADO"
    )
    b, _ = _expediente_con_legajo(
        owner, territorio, "38500403", "EVENT-B", estado="CRUCE_FINALIZADO"
    )
    finalize(client, coord, a)
    first = pending(client, owner, a)
    finalize(client, coord, b)
    other = pending(client, owner, b)
    client.force_login(coord)
    assert (
        client.post(
            endpoint(a, "reabrir"), {"motivo": "Independent verification"}
        ).status_code
        == 200
    )
    finalize(client, coord, a)
    all_ids = pending(client, owner, a)
    assert len(all_ids) == 2
    assert (
        client.post(
            endpoint(a, "leer-novedades"), {"ids": first + other + first + [999999]}
        ).status_code
        == 204
    )
    remaining = pending(client, owner, a)
    assert remaining == [all_ids[1]]
    assert pending(client, owner, b) == other
    assert client.post(endpoint(a, "leer-novedades"), {"ids": first}).status_code == 204
    assert pending(client, owner, a) == remaining


def test_s8_territory_assignment_and_recipient_are_checked_on_confirmation(
    client, territorio, otro_territorio
):
    owner = _provincial("probe_scope_owner", territorio[0])
    outsider = _provincial("probe_scope_other", otro_territorio[0])
    coord = _coordinador("probe_scope_coord")
    a = _tecnico("probe_tech_a")
    b = _tecnico("probe_tech_b")
    outsider_tech = _tecnico("probe_tech_outside")
    exp, _ = _expediente_con_legajo(
        owner, territorio, "38500404", "SCOPE", estado="RECEPCIONADO"
    )
    for tech in (a, b):
        client.force_login(coord)
        assert (
            client.post(
                endpoint(exp, "asignar-tecnico"), {"tecnico_id": tech.pk}
            ).status_code
            == 200
        )
    a_ids = pending(client, a, exp)
    b_ids = pending(client, b, exp)
    assert len(a_ids) == len(b_ids) == 1
    assert a_ids != b_ids
    for forbidden in (outsider, outsider_tech):
        client.force_login(forbidden)
        assert client.get(endpoint(exp)).status_code == 404
        assert (
            client.post(
                endpoint(exp, "leer-novedades"), {"ids": a_ids + b_ids}
            ).status_code
            == 404
        )
    client.force_login(a)
    assert (
        client.post(endpoint(exp, "leer-novedades"), {"ids": b_ids}).status_code == 204
    )
    assert pending(client, a, exp) == a_ids
    assert pending(client, b, exp) == b_ids
    assert pending(client, owner, exp) == []


@pytest.mark.parametrize(
    "body", [{}, {"ids": ["bad"]}, {"ids": [-1]}, {"ids": "not-a-list"}]
)
def test_s8_invalid_confirmation_does_not_clear_pending(client, territorio, body):
    owner = _provincial("probe_invalid_owner", territorio[0])
    coord = _coordinador("probe_invalid_coord")
    exp, _ = _expediente_con_legajo(
        owner, territorio, "38500405", "INVALID", estado="CRUCE_FINALIZADO"
    )
    finalize(client, coord, exp)
    ids = pending(client, owner, exp)
    response = client.post(
        endpoint(exp, "leer-novedades"), body, content_type="application/json"
    )
    assert response.status_code == 400, response.content
    assert pending(client, owner, exp) == ids


def test_s8_revoked_assignment_cannot_consume_old_notification(client, territorio):
    owner = _provincial("probe_revoke_owner", territorio[0])
    coord = _coordinador("probe_revoke_coord")
    a = _tecnico("probe_revoke_a")
    b = _tecnico("probe_revoke_b")
    exp, _ = _expediente_con_legajo(
        owner, territorio, "38500406", "REVOKE", estado="RECEPCIONADO"
    )
    for tech in (a, b):
        client.force_login(coord)
        assert (
            client.post(
                endpoint(exp, "asignar-tecnico"), {"tecnico_id": tech.pk}
            ).status_code
            == 200
        )
    original = pending(client, a, exp)
    assert len(original) == 1
    client.force_login(coord)
    assert (
        client.post(
            endpoint(exp, "desasignar-tecnico"), {"tecnico_id": a.pk}
        ).status_code
        == 200
    )
    client.force_login(a)
    assert (
        client.post(endpoint(exp, "leer-novedades"), {"ids": original}).status_code
        == 404
    )
    assert client.get(endpoint(exp)).status_code == 404
    client.force_login(coord)
    assert (
        client.post(endpoint(exp, "asignar-tecnico"), {"tecnico_id": a.pk}).status_code
        == 200
    )
    current = pending(client, a, exp)
    assert len(current) == 2
    assert original[0] in current
