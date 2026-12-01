# Django migration filenames use a numeric prefix.
# pylint: disable=invalid-name
from django.db import migrations, models

# Ficha del tablero "Personas en situación de calle - 2da convocatoria"; la misma
# identidad (pk y slug) que en catalogo/tableros.json.
FICHA_PK = 300501
FICHA_SLUG = "datacalle-2da-convocatoria"
RUTA = "/datacalle/tablero/"


def crear_politica_datacalle(apps, schema_editor):
    """Crea la ficha y su política activa: ve el tablero quien tenga asignación.

    El tablero es nuevo (nadie lo usa con la política anterior), así que arranca
    con la política explícita: los accesos los da Datos desde "Administración de
    tableros". Si la ficha o la configuración ya existen, no se tocan.
    """
    alias = schema_editor.connection.alias
    tablero_modelo = apps.get_model("dashboard", "Tablero")
    configuracion_modelo = apps.get_model("dashboard", "ConfiguracionTableroInterno")
    tablero = tablero_modelo.objects.using(alias).filter(slug=FICHA_SLUG).first()
    if tablero is None:
        if tablero_modelo.objects.using(alias).filter(pk=FICHA_PK).exists():
            return
        tablero = tablero_modelo.objects.using(alias).create(
            pk=FICHA_PK,
            nombre="2da convocatoria",
            slug=FICHA_SLUG,
            grupo_menu="DataCalle",
            ruta_interna=RUTA,
            orden=32,
            activo=True,
            permisos=["datacalle.view_tablero_datacalle"],
        )
    if (
        not configuracion_modelo.objects.using(alias)
        .filter(codigo="datacalle")
        .exists()
    ):
        configuracion_modelo.objects.using(alias).create(
            codigo="datacalle", tablero=tablero, activa=True
        )


def verificar_reversion(apps, schema_editor):
    configuracion = apps.get_model("dashboard", "ConfiguracionTableroInterno")
    if (
        configuracion.objects.using(schema_editor.connection.alias)
        .filter(codigo="datacalle")
        .exists()
    ):
        raise RuntimeError(
            "No se puede revertir: existen configuraciones de DataCalle. "
            "Resolverlas antes de restaurar la restricción anterior."
        )


class Migration(migrations.Migration):
    dependencies = [("dashboard", "0010_tablero_subgrupo_menu")]

    operations = [
        migrations.RemoveConstraint(
            model_name="configuraciontablerointerno",
            name="dashboard_interno_codigo_valido",
        ),
        migrations.AddConstraint(
            model_name="configuraciontablerointerno",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    codigo__in=("progresar_curso", "celiaquia", "datacalle")
                ),
                name="dashboard_interno_codigo_valido",
            ),
        ),
        migrations.RunPython(migrations.RunPython.noop, verificar_reversion),
        migrations.RunPython(crear_politica_datacalle, migrations.RunPython.noop),
    ]
