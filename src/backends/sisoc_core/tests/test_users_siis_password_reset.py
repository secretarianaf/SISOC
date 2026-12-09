"""Recupero y cambio de contraseña SIIS por enlace al correo registrado."""

import logging
import re
from datetime import datetime, timedelta
from urllib.parse import urlsplit

import pytest
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.core.cache import cache
from django.test import Client, override_settings
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient
from rest_framework_api_key.models import APIKey

OLD_PASSWORD = "UnaClaveSegura568!"
NEW_PASSWORD = "OtraClaveNueva913!"
LOGIN = "/api/users/login/"
RESET = "/api/users/siis/password-reset/request/"
GENERIC = {
    "detail": (
        "Si la cuenta está habilitada para SIIS, se enviará un enlace "
        "al correo registrado."
    )
}
LINK_RE = re.compile(r"https?://\S+")

pytestmark = pytest.mark.usefixtures("locmem_email")


@pytest.fixture
def locmem_email(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.DOMINIO = "https://sisoc.example.gob.ar/"
    settings.DEFAULT_SCHEME = "https"


@pytest.fixture
def integration(db):
    cache.clear()
    _, raw_key = APIKey.objects.create_key(name="Integración SIIS")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Api-Key {raw_key}")
    return client


@pytest.fixture
def siis_user(db):
    user = User.objects.create_user(
        username="solo_siis",
        email="registrado@example.com",
        password=OLD_PASSWORD,
    )
    user.profile.acceso_siis = True
    user.profile.acceso_web = False
    user.profile.save()
    return user


def _request(client, username="solo_siis", **extra):
    return client.post(RESET, {"username": username, **extra}, format="json")


def _login(client, password):
    return client.post(
        LOGIN,
        {"app": "siis", "username": "solo_siis", "password": password},
        format="json",
    )


def _sent_link():
    assert len(mail.outbox) == 1
    links = LINK_RE.findall(mail.outbox[0].body)
    assert len(links) == 1
    return links[0]


def _confirm(link, password, confirmation=None):
    return Client().post(
        urlsplit(link).path,
        {
            "new_password1": password,
            "new_password2": confirmation or password,
        },
    )


def test_eligible_account_receives_link_only_at_registered_email(
    integration, siis_user
):
    response = _request(integration)

    assert response.status_code == 200
    assert response.data == GENERIC
    link = _sent_link()
    assert mail.outbox[0].to == ["registrado@example.com"]
    assert link.startswith("https://sisoc.example.gob.ar/")
    assert link not in str(response.data)
    siis_user.refresh_from_db()
    assert siis_user.check_password(OLD_PASSWORD)


@pytest.mark.parametrize(
    "condition", ["nonexistent", "inactive", "no_siis_access", "no_email"]
)
def test_non_eligible_accounts_get_same_response_and_no_mail(
    integration, siis_user, condition
):
    username = siis_user.username
    if condition == "nonexistent":
        username = "no_existe"
    elif condition == "inactive":
        siis_user.is_active = False
        siis_user.save()
    elif condition == "no_siis_access":
        siis_user.profile.acceso_siis = False
        siis_user.profile.acceso_web = True
        siis_user.profile.save()
    elif condition == "no_email":
        siis_user.email = ""
        siis_user.save()

    response = _request(integration, username)

    assert response.status_code == 200
    assert response.data == GENERIC
    assert mail.outbox == []


@pytest.mark.parametrize("credential", [None, "Api-Key invalida"])
def test_missing_or_invalid_api_key_is_rejected_before_lookup(
    integration, siis_user, credential
):
    client = APIClient()
    if credential:
        client.credentials(HTTP_AUTHORIZATION=credential)

    for _ in range(10):
        response = _request(client)
        assert response.status_code == 403
        assert set(response.data) == {"detail"}
    assert mail.outbox == []

    # Las solicitudes rechazadas no consumen el límite de la cuenta.
    assert _request(integration).status_code == 200
    assert len(mail.outbox) == 1


@pytest.mark.parametrize(
    "payload",
    [
        {"username": "solo_siis", "email": "otro@example.com"},
        {"username": "solo_siis", "password": OLD_PASSWORD},
        {"username": ""},
        {},
        ["solo_siis"],
    ],
)
def test_alternative_destination_or_invalid_body_is_rejected(
    integration, siis_user, payload
):
    response = integration.post(RESET, payload, format="json")

    assert response.status_code == 400
    assert mail.outbox == []
    assert "registrado@example.com" not in str(response.data)
    if isinstance(payload, dict) and len(payload) > 1:
        assert response.data == {"detail": "Solo se admite el campo username."}


def test_requests_are_rate_limited_per_account(integration, siis_user):
    statuses = [_request(integration).status_code for _ in range(6)]

    assert statuses == [200] * 5 + [429]
    assert len(mail.outbox) == 5
    assert set(_request(integration).data) == {"detail"}


def test_requests_are_rate_limited_per_origin(integration, siis_user):
    statuses = [_request(integration, f"otro_{i}").status_code for i in range(60)]
    assert statuses == [200] * 60

    response = _request(integration)

    assert response.status_code == 429
    assert mail.outbox == []


def test_forgotten_or_changed_password_full_flow_without_current_password(
    integration, siis_user, caplog
):
    caplog.set_level(logging.DEBUG)
    assert _login(integration, OLD_PASSWORD).status_code == 200

    assert _request(integration).status_code == 200
    link = _sent_link()
    response = _confirm(link, NEW_PASSWORD)

    assert response.status_code in {302, 303}
    siis_user.refresh_from_db()
    assert siis_user.check_password(NEW_PASSWORD)
    assert not Token.objects.filter(user=siis_user).exists()
    assert siis_user.profile.password_changed_at is not None
    assert _login(integration, NEW_PASSWORD).status_code == 200
    assert _login(integration, OLD_PASSWORD).status_code == 401

    token = urlsplit(link).path.rstrip("/").split("/")[-1]
    for secret in (link, token, NEW_PASSWORD, OLD_PASSWORD):
        assert secret not in caplog.text
    assert f"user_id={siis_user.pk}" in caplog.text


def test_link_cannot_be_reused_after_change(integration, siis_user):
    _request(integration)
    link = _sent_link()
    assert _confirm(link, NEW_PASSWORD).status_code in {302, 303}

    response = _confirm(link, "TerceraClave4471!")

    assert response.status_code == 200
    assert response.context["validlink"] is False
    siis_user.refresh_from_db()
    assert siis_user.check_password(NEW_PASSWORD)
    assert not siis_user.check_password("TerceraClave4471!")


def test_link_expires(integration, siis_user, settings):
    _request(integration)
    link = _sent_link()
    later = datetime.now() + timedelta(seconds=settings.PASSWORD_RESET_TIMEOUT + 60)

    with pytest.MonkeyPatch.context() as monkeypatch:
        monkeypatch.setattr(default_token_generator, "_now", lambda: later)
        response = _confirm(link, NEW_PASSWORD)

    assert response.status_code == 200
    assert response.context["validlink"] is False
    siis_user.refresh_from_db()
    assert siis_user.check_password(OLD_PASSWORD)


@pytest.mark.parametrize(
    "password,confirmation",
    [("123", None), ("solo_siis", None), (NEW_PASSWORD, "NoCoincide9981!")],
)
def test_password_policy_applies(integration, siis_user, password, confirmation):
    _request(integration)
    link = _sent_link()

    response = _confirm(link, password, confirmation)

    assert response.status_code == 200
    assert response.context["form"].errors
    siis_user.refresh_from_db()
    assert siis_user.check_password(OLD_PASSWORD)
    assert _login(integration, OLD_PASSWORD).status_code == 200


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
def test_shared_reset_request_contract_is_unchanged(siis_user):
    cache.clear()

    response = APIClient().post(
        "/api/users/password-reset/request/",
        {"username": "solo_siis", "email": "registrado@example.com"},
        format="json",
    )

    assert response.status_code == 200
    assert response.data == {
        "detail": "Si los datos son correctos, recibirás un enlace de recuperación."
    }
    assert len(mail.outbox) == 1


def test_mail_failure_returns_generic_response_without_leaking(
    integration, siis_user, caplog, monkeypatch
):
    def fail(**_kwargs):
        raise RuntimeError("smtp caido")

    monkeypatch.setattr("usuarios.services_siis.send_password_reset_link", fail)
    caplog.set_level(logging.DEBUG)

    response = _request(integration)

    assert response.status_code == 200
    assert response.data == GENERIC
    assert mail.outbox == []
    assert f"user_id={siis_user.pk}" in caplog.text
    assert "/reset/" not in caplog.text
    assert "smtp caido" not in caplog.text


def test_hostile_host_header_does_not_reach_link(integration, siis_user, settings):
    settings.ALLOWED_HOSTS = ["evil.example", "testserver"]
    settings.USE_X_FORWARDED_HOST = True

    response = integration.post(
        RESET,
        {"username": "solo_siis"},
        format="json",
        HTTP_HOST="evil.example",
        HTTP_X_FORWARDED_HOST="evil.example",
    )

    assert response.status_code == 200
    link = _sent_link()
    assert "evil.example" not in mail.outbox[0].body
    assert urlsplit(link).netloc == "sisoc.example.gob.ar"


def test_username_variants_share_account_rate_limit(integration, siis_user):
    variants = ["solo_siis", "SOLO_SIIS", " solo_siis ", "Solo_Siis", "solo_siis\t"]
    statuses = [_request(integration, variant).status_code for variant in variants]
    assert statuses == [200] * 5

    response = _request(integration, "  SOLO_siis  ")

    assert response.status_code == 429
    assert response.data == {
        "detail": "Demasiados intentos. Intente nuevamente en unos minutos."
    }


def test_siis_email_identifies_siis_and_sisoc_management(integration, siis_user):
    siis_user.first_name = "Ana"
    siis_user.last_name = "Pérez"
    siis_user.save()

    _request(integration)

    link = _sent_link()
    message = mail.outbox[0]
    assert message.subject == "SIIS - Restablecer contrasena"
    assert "Hola Ana Pérez," in message.body
    assert "cuenta de SIIS" in message.body
    assert "La contraseña de SIIS se administra en SISOC" in message.body
    assert "ingresá a SIIS con tu nueva contraseña" in message.body
    assert message.body.count(link) == 1


def test_shared_reset_email_is_unchanged(db):
    from users.services_auth import send_password_reset_link

    user = User.objects.create_user(
        username="web_user", email="web@example.com", first_name="Ana"
    )

    send_password_reset_link(user=user, reset_link="https://sisoc.example/reset/x/y/")

    assert len(mail.outbox) == 1
    assert mail.outbox[0].subject == "SISOC - Restablecer contrasena"
    assert mail.outbox[0].body == (
        "Hola Ana,\n\n"
        "Recibimos una solicitud para restablecer tu contraseña en SISOC.\n\n"
        "Usa este enlace para continuar:\n\n"
        "https://sisoc.example/reset/x/y/\n\n\n"
        "Si no realizaste esta solicitud, puedes ignorar este mensaje.\n\n"
        "Equipo SISOC.\n\n"
    )


SIIS_URL = "https://siis.example.gob.ar/ingresar"
COMPLETE = "/reset/done/"
SIIS_TEXT = "Ya podés ingresar en SIIS con tu nueva contraseña."


def _reset_in_browser(integration):
    """Native flow: open the mailed link, then save the new password."""
    _request(integration)
    browser = Client()
    form_page = browser.get(urlsplit(_sent_link()).path)
    assert form_page.status_code == 302
    response = browser.post(
        form_page["Location"],
        {"new_password1": NEW_PASSWORD, "new_password2": NEW_PASSWORD},
    )
    return browser, response


def _reset_in_json(integration, user):
    """Front v2 flow: same session exchange, JSON confirmation."""
    _request(integration)
    browser = Client()
    assert browser.get(urlsplit(_sent_link()).path).status_code == 302
    uid = urlsplit(_sent_link()).path.strip("/").split("/")[1]
    response = browser.post(
        f"/api/web/password/reset/{uid}/",
        f"new_password1={NEW_PASSWORD}&new_password2={NEW_PASSWORD}",
        content_type="application/x-www-form-urlencoded",
    )
    user.refresh_from_db()
    assert user.check_password(NEW_PASSWORD)
    return response


def _assert_default_complete(page):
    html = page.content.decode()
    assert page.status_code == 200
    assert "Volver al login" in html
    assert "Volver a SIIS" not in html
    assert SIIS_TEXT not in html


def test_siis_only_completion_offers_return_to_siis(integration, siis_user, settings):
    settings.SIIS_LOGIN_URL = SIIS_URL
    browser, response = _reset_in_browser(integration)

    assert response.status_code == 302
    assert response["Location"] == COMPLETE
    page = browser.get(COMPLETE)
    html = page.content.decode()
    assert page.status_code == 200
    assert f'href="{SIIS_URL}"' in html
    assert "Volver a SIIS" in html
    assert "Volver al login" not in html
    assert 'href="/login/"' not in html
    # One-shot: a reload shows the source page.
    _assert_default_complete(browser.get(COMPLETE))


@pytest.mark.parametrize("configured", ["", "javascript:alert(1)", "/relativa"])
def test_siis_only_completion_without_valid_url_shows_text(
    integration, siis_user, settings, configured
):
    settings.SIIS_LOGIN_URL = configured
    browser, response = _reset_in_browser(integration)

    assert response["Location"] == COMPLETE
    html = browser.get(COMPLETE).content.decode()
    assert SIIS_TEXT in html
    assert "Volver a SIIS" not in html
    assert "Volver al login" not in html
    assert "javascript:" not in html


def test_web_account_completion_is_unchanged(integration, siis_user, settings):
    settings.SIIS_LOGIN_URL = SIIS_URL
    siis_user.profile.acceso_web = True
    siis_user.profile.save()
    browser, response = _reset_in_browser(integration)

    assert response["Location"] == COMPLETE
    _assert_default_complete(browser.get(COMPLETE))


def test_query_string_cannot_select_siis_or_inject_url(db, settings):
    settings.SIIS_LOGIN_URL = SIIS_URL

    page = Client().get(
        COMPLETE, {"app": "siis", "login_url": "https://evil.example/", "siis": "1"}
    )

    _assert_default_complete(page)
    assert "evil.example" not in page.content.decode()


def test_json_confirmation_adds_siis_destination_only_for_siis_only(
    integration, siis_user, settings
):
    settings.SIIS_LOGIN_URL = SIIS_URL

    response = _reset_in_json(integration, siis_user)

    assert response.status_code == 200
    assert response.json() == {
        "ok": True,
        "redirect": COMPLETE,
        "destino": {"app": "siis", "login_url": SIIS_URL},
    }


def test_json_confirmation_without_url_sends_null(integration, siis_user, settings):
    settings.SIIS_LOGIN_URL = ""

    response = _reset_in_json(integration, siis_user)

    assert response.json()["destino"] == {"app": "siis", "login_url": None}
    assert response.json()["redirect"] == COMPLETE


def test_json_confirmation_for_web_account_is_unchanged(
    integration, siis_user, settings
):
    settings.SIIS_LOGIN_URL = SIIS_URL
    siis_user.profile.acceso_web = True
    siis_user.profile.save()

    response = _reset_in_json(integration, siis_user)

    assert response.json() == {"ok": True, "redirect": COMPLETE}


def test_default_siis_login_url_is_the_official_siis_login(integration, siis_user):
    # Sin override: vale el default de settings (sin la variable SIIS_LOGIN_URL).
    browser, response = _reset_in_browser(integration)

    assert response["Location"] == COMPLETE
    html = browser.get(COMPLETE).content.decode()
    assert 'href="https://siis.politicassociales.gob.ar/login"' in html
    assert "Volver a SIIS" in html
