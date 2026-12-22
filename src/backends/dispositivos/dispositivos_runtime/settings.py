"""Settings del backend de Dispositivos (incluye Datacalle)."""

import os

from config.settings import *  # noqa: F401,F403  pylint: disable=wildcard-import,unused-wildcard-import
from config.backend_settings import aplicar

aplicar(globals(), "dispositivos")

# Origen del núcleo en la red privada; nunca proviene de la solicitud. Lo usa el
# tablero de DataCalle para consultar el alcance (core.services.alcance_tablero_remoto).
SISOC_CORE_ORIGIN = os.environ.get("SISOC_CORE_ORIGIN", "")
