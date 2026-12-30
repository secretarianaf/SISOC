import pytest
from django.urls import reverse
from celiaquia.models import AsignacionTecnico
from celiaquia.tests.test_api_escrituras import (
    _coordinador,
    _tecnico,
    _provincial,
    _expediente_con_legajo,
    territorio,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def team(client, territorio):
    owner = _provincial("owner_probe", territorio[0])
    exp, leg = _expediente_con_legajo(
        owner, territorio, "38221212", "PROBE", estado="ASIGNADO"
    )
    coord = _coordinador("coord_probe")
    a, b, c = [_tecnico("tech_probe_" + x) for x in "abc"]
    for user in (a, b):
        AsignacionTecnico.objects.create(expediente=exp, tecnico=user)
    client.force_login(coord)
    return exp, leg, coord, a, b, c


def snapshot(exp):
    return list(
        AsignacionTecnico.all_objects.filter(expediente=exp)
        .order_by("pk")
        .values_list("pk", "tecnico_id", "activa", "deleted_at")
    )


def remove(client, exp, tech, surface, preview=False):
    if surface == "drf":
        return client.post(
            reverse("celiaquia-expediente-desasignar-tecnico", args=[exp.pk]),
            {"tecnico_id": tech.pk},
        )
    return client.delete(
        reverse("expediente_asignar_tecnico", args=[exp.pk])
        + f"?tecnico_id={tech.pk}"
        + ("&preview=true" if preview else "")
    )


@pytest.mark.parametrize("surface", ["drf", "native"])
def test_last_assignment_preserved_after_targeted_removal(client, team, surface):
    exp, leg, coord, a, b, c = team
    assert remove(client, exp, a, surface).status_code == 200
    before = snapshot(exp)
    denied = remove(client, exp, b, surface)
    assert denied.status_code == 400, denied.content
    assert snapshot(exp) == before
    client.force_login(b)
    assert (
        client.get(reverse("celiaquia-expediente-detail", args=[exp.pk])).status_code
        == 200
    )
    client.force_login(a)
    assert (
        client.get(reverse("celiaquia-expediente-detail", args=[exp.pk])).status_code
        == 404
    )


@pytest.mark.parametrize("surface", ["drf", "native"])
def test_technician_cannot_change_team(client, team, surface):
    exp, leg, coord, a, b, c = team
    client.force_login(a)
    before = snapshot(exp)
    assert remove(client, exp, b, surface).status_code == 403
    assign_name = (
        "celiaquia-expediente-asignar-tecnico"
        if surface == "drf"
        else "expediente_asignar_tecnico"
    )
    assert (
        client.post(
            reverse(assign_name, args=[exp.pk]),
            {"tecnico_id": c.pk},
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        ).status_code
        == 403
    )
    assert snapshot(exp) == before


@pytest.mark.parametrize("surface", ["drf", "native"])
def test_duplicate_assignment_and_reactivation_preserve_other_member(
    client, team, surface
):
    exp, leg, coord, a, b, c = team
    name = (
        "celiaquia-expediente-asignar-tecnico"
        if surface == "drf"
        else "expediente_asignar_tecnico"
    )
    url = reverse(name, args=[exp.pk])
    assert (
        client.post(
            url, {"tecnico_id": a.pk}, HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        ).status_code
        == 200
    )
    assert len(snapshot(exp)) == 2
    assert remove(client, exp, a, surface).status_code == 200
    assert (
        client.post(
            url, {"tecnico_id": a.pk}, HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        ).status_code
        == 200
    )
    assert client.get(reverse("celiaquia-expediente-detail", args=[exp.pk])).json()[
        "equipo_tecnico"
    ] == [a.username, b.username]
    assert len(snapshot(exp)) == 2


def test_soft_deleted_assignment_does_not_grant_direct_or_list_access(client, team):
    exp, leg, coord, a, b, c = team
    AsignacionTecnico.objects.get(expediente=exp, tecnico=a).delete(
        user=coord, cascade=False
    )
    client.force_login(a)
    for name in ["celiaquia-expediente-detail", "expediente_detail"]:
        assert client.get(reverse(name, args=[exp.pk])).status_code == 404
    payload = client.get(reverse("celiaquia-expediente-list")).json()
    assert payload["results"] == []
    client.force_login(b)
    assert (
        client.get(reverse("celiaquia-expediente-detail", args=[exp.pk])).status_code
        == 200
    )


def test_native_preview_and_invalid_target_leave_team_unchanged(client, team):
    exp, leg, coord, a, b, c = team
    before = snapshot(exp)
    assert remove(client, exp, a, "native", preview=True).status_code == 200
    assert snapshot(exp) == before
    for surface in ["drf", "native"]:
        assert remove(client, exp, c, surface).status_code == 404
        assert snapshot(exp) == before
