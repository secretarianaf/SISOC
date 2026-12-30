from importlib import import_module
from types import SimpleNamespace

import pytest
from django.apps import apps
from django.db import connection

from pas.models import PasEstado


@pytest.fixture
def catalogo_incumplimiento_ddjj(db):
    # SQLite de pruebas omite las migraciones de datos.
    PasEstado.objects.get_or_create(nombre="Suspendido")
    migracion = import_module("pas.migrations.0011_aviso_ddjj_incumplida")
    migracion.cargar_aviso_ddjj(apps, SimpleNamespace(connection=connection))
