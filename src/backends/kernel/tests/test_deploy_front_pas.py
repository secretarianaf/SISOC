"""PAS v2 (/v2/pas/) se sirve en HML y queda apagado en produccion (#2979)."""

from pathlib import Path

import yaml

COMPOSE_DIR = Path(__file__).resolve().parents[4] / "docker" / "compose"
DEPLOY_WORKFLOW = (
    Path(__file__).resolve().parents[4] / ".github" / "workflows" / "deploy.yml"
)


def _compose(nombre: str) -> dict:
    return yaml.safe_load((COMPOSE_DIR / nombre).read_text(encoding="utf-8"))


def test_compose_de_deploy_construye_front_pas_desde_pas_backoffice():
    front = _compose("docker-compose.deploy.yml")["services"]["front_pas"]

    assert front["build"]["dockerfile"] == "docker/frontends/Dockerfile"
    assert front["build"]["target"] == "prod"
    assert front["build"]["args"]["APP"] == "pas-backoffice"
    assert front["build"]["args"]["APP_ROUTE"] == "pas"
    assert front["image"] == "sisoc/front-pas:${SISOC_RELEASE_SHA:-local}"


def test_hml_habilita_el_proxy_de_pas_v2_y_conserva_el_runtime():
    entorno = _compose("docker-compose.hml-runtime.yml")["services"]["django"][
        "environment"
    ]

    assert entorno["FRONT_PAS_ORIGIN"] == "http://front_pas:8080"
    assert entorno["HOME"] == "/tmp"
    assert entorno["USER"] == "sisoc-app"


def test_produccion_no_habilita_el_proxy_de_pas_v2():
    for nombre in ("docker-compose.deploy.yml", "docker-compose.produccion.yml"):
        django = _compose(nombre)["services"].get("django") or {}
        assert "FRONT_PAS_ORIGIN" not in (django.get("environment") or {})


def test_deploy_de_hml_verifica_que_responda_pas_v2():
    hml = (
        DEPLOY_WORKFLOW.read_text(encoding="utf-8")
        .split("    deploy-homologacion:\n", maxsplit=1)[1]
        .split("\n    deploy-", maxsplit=1)[0]
    )

    assert "Front v2 PAS de HML" in hml
    assert "exec -T front_pas wget -q -O /dev/null http://127.0.0.1:8080/v2/pas/" in hml
