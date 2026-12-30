"""D10: sin sesion se redirige al login con ?next=; el 403 queda para quien
tiene sesion pero no tiene el permiso."""

from urllib.parse import quote

import pytest
from django.conf import settings
from django.contrib.auth.models import User
from django.urls import reverse

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize(
    "url_name,args",
    [
        ("expediente_list", []),
        ("expediente_create", []),
        ("expediente_detail", [1]),
    ],
)
def test_sin_sesion_redirige_al_login_con_next(client, url_name, args):
    url = reverse(url_name, args=args)

    response = client.get(url)

    assert response.status_code == 302
    assert response["Location"].startswith(f"{reverse(settings.LOGIN_URL)}?")
    assert f"next={quote(url)}" in response["Location"]


def test_con_sesion_y_sin_permiso_sigue_siendo_403(client):
    client.force_login(User.objects.create_user(username="sin_rol", password="x"))

    response = client.get(reverse("expediente_list"))

    assert response.status_code == 403
