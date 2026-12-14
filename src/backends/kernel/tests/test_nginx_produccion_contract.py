"""Contrato de texto del vhost de produccion: limite de solicitudes y su 429."""

import json
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[4]
NGINX_DIR = REPO_ROOT / "docs/operacion/nginx"
CONF = (NGINX_DIR / "sisoc-produccion.conf").read_text(encoding="utf-8")
README = (NGINX_DIR / "README.md").read_text(encoding="utf-8")


def _block(text, header):
    """Devuelve el cuerpo de la primera `header { ... }` (sin llaves anidadas)."""
    match = re.search(re.escape(header) + r"\s*\{(.*?)\n    \}", text, re.DOTALL)
    assert match, f"no se encontro {header}"
    return match.group(1)


def test_limit_req_burst_se_mantiene_en_location_raiz():
    assert "limit_req zone=default burst=40 nodelay;" in _block(CONF, "location /")


def test_limit_req_responde_429():
    assert "limit_req_status 429;" in CONF


def test_error_page_429_apunta_a_location_nombrada():
    assert "error_page 429 = @sisoc_rate_limited;" in CONF


def test_location_429_es_json_con_retry_after():
    body = _block(CONF, "location @sisoc_rate_limited")
    assert "default_type application/json;" in body
    assert re.search(r"add_header Retry-After \d+ always;", body)
    match = re.search(r"return 429 '(.*)';", body)
    assert match
    payload = json.loads(match.group(1))
    assert payload["detail"]


def test_readme_documenta_la_zona_y_el_burst():
    assert "limit_req_zone" in README
    assert "burst=40 nodelay" in README
    assert "Retry-After" in README
