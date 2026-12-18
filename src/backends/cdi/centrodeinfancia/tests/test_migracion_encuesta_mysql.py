from importlib import import_module
from unittest import TestCase
from unittest.mock import MagicMock, patch

from django.db import OperationalError

migracion = import_module(
    "centrodeinfancia.migrations.0059_encuesta_satisfaccion_mysql"
)


class MigracionEncuestaMySQLTests(TestCase):
    def setUp(self):
        self.editor = MagicMock()
        self.editor.connection.vendor = "mysql"
        self.cursor = self.editor.connection.cursor.return_value.__enter__.return_value
        self.cursor.fetchall.return_value = []
        self.sentencias = []
        self.editor.execute.side_effect = self.ejecutar
        self.error = None
        self.fallo = "CREATE TRIGGER"

    def ejecutar(self, sql):
        if self.error and sql.strip().startswith(self.fallo):
            raise self.error
        self.sentencias.append(sql.strip())

    def migrar(self, entorno):
        config = MagicMock(ENVIRONMENT=entorno)
        with patch.object(migracion, "settings", config):
            migracion.crear_objetos_mysql(None, self.editor)

    def test_hml_1419_advierte_y_crea_la_vista(self):
        self.error = OperationalError(1419, "binlog")
        with self.assertWarnsRegex(RuntimeWarning, "1419"):
            self.migrar("homologacion")
        self.assertEqual(self.sentencias, [migracion._sql_vista().strip()])

    def test_hml_conserva_trigger_existente_y_crea_el_faltante(self):
        self.cursor.fetchall.return_value = [(migracion.TRIGGER_UPDATE,)]
        self.migrar("homologacion")
        self.assertEqual(
            self.sentencias,
            [migracion._sql_trigger_delete().strip(), migracion._sql_vista().strip()],
        )

    def test_no_oculta_errores_fuera_de_la_excepcion(self):
        for entorno, codigo, sql in (
            ("prd", 1419, "CREATE TRIGGER"),
            ("qa", 1419, "CREATE TRIGGER"),
            ("homologacion", 1142, "CREATE TRIGGER"),
            ("homologacion", 1419, "CREATE OR REPLACE VIEW"),
        ):
            with self.subTest(entorno=entorno, codigo=codigo, sql=sql):
                self.error = OperationalError(codigo, "error")
                self.fallo = sql
                with self.assertRaises(OperationalError) as fallo:
                    self.migrar(entorno)
                self.assertIs(fallo.exception, self.error)
