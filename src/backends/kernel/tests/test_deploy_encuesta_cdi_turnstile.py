"""La encuesta publica de CDI abre en HML con claves de prueba de Turnstile (#3095)."""

from pathlib import Path

import yaml

COMPOSE_DIR = Path(__file__).resolve().parents[4] / "docker" / "compose"

SITE_KEY_PRUEBA = "1x00000000000000000000AA"
SECRET_KEY_PRUEBA = "1x0000000000000000000000000000000AA"


def _compose(nombre: str) -> dict:
    return yaml.safe_load((COMPOSE_DIR / nombre).read_text(encoding="utf-8"))


def test_hml_usa_claves_de_prueba_salvo_que_el_env_defina_otras():
    entorno = _compose("docker-compose.hml-runtime.yml")["services"]["backend_cdi"][
        "environment"
    ]

    assert entorno["ENCUESTA_CDI_TURNSTILE_SITE_KEY"] == (
        "${ENCUESTA_CDI_TURNSTILE_SITE_KEY:-" + SITE_KEY_PRUEBA + "}"
    )
    assert entorno["ENCUESTA_CDI_TURNSTILE_SECRET_KEY"] == (
        "${ENCUESTA_CDI_TURNSTILE_SECRET_KEY:-" + SECRET_KEY_PRUEBA + "}"
    )


def test_hml_conserva_el_runtime_sin_root_de_backend_cdi():
    cdi = _compose("docker-compose.hml-runtime.yml")["services"]["backend_cdi"]

    assert cdi["user"] == "10001:1016"
    assert cdi["environment"]["HOME"] == "/tmp"
    assert cdi["environment"]["USER"] == "sisoc-app"


def test_produccion_no_recibe_claves_de_prueba():
    for nombre in ("docker-compose.deploy.yml", "docker-compose.produccion.yml"):
        texto = (COMPOSE_DIR / nombre).read_text(encoding="utf-8")
        assert SITE_KEY_PRUEBA not in texto
        assert SECRET_KEY_PRUEBA not in texto
