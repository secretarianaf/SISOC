"""Configuración de Turnstile para la encuesta pública de CDI."""

_TURNSTILE_PRUEBA_SITE_KEY = "1x00000000000000000000AA"
_TURNSTILE_PRUEBA_SECRET_KEY = "1x0000000000000000000000000000000AA"


def claves_turnstile_encuesta_cdi(environ, *, permitir_claves_de_prueba):
    """Devuelve las claves de Turnstile, con valores de prueba solo si se habilitan."""
    site_key = environ.get("ENCUESTA_CDI_TURNSTILE_SITE_KEY", "").strip()
    secret_key = environ.get("ENCUESTA_CDI_TURNSTILE_SECRET_KEY", "").strip()
    if permitir_claves_de_prueba:
        site_key = site_key or _TURNSTILE_PRUEBA_SITE_KEY
        secret_key = secret_key or _TURNSTILE_PRUEBA_SECRET_KEY
    return site_key, secret_key
