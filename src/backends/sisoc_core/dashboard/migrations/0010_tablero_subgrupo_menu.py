from django.db import migrations, models

# Tableros de Power BI de DataCalle (1ra convocatoria). La 2da convocatoria es
# la pantalla /datacalle/tablero/ y va en el mismo grupo, sin subgrupo.
DATACALLE_PRIMERA_CONVOCATORIA_SLUGS = [
    "datacalle-general",
    "datacalle-general-chaco",
    "datacalle-general-misiones",
    "datacalle-general-salta",
    "datacalle-general-corrientes",
    "datacalle-general-chubut",
    "datacalle-general-sanluis",
    "datacalle-general-entrerios",
    "datacalle-general-mendoza",
    "datacalle-general-sanjuan",
    "datacalle-general-santacruz",
    "datacalle-general-santafe",
    "datacalle-general-lapampa",
    "datacalle-general-catamarca",
    "datacalle-general-rionegro",
    "datacalle-general-cordoba-capital",
    "datacalle-general-cordoba-san-francisco",
    "datacalle-general-cordoba-alta-gracia",
    "datacalle-general-tucuman",
    "datacalle-santa-fe-capital",
    "datacalle-santa-fe-rosario",
    "datacalle-santa-fe-rafaela",
]


def backfill_datacalle_primera_convocatoria(apps, schema_editor):
    """Pone los Power BI de DataCalle en el submenú "1ra convocatoria".

    Solo toca filas del grupo "DataCalle" y sin subgrupo, para no pisar
    ediciones manuales.
    """
    Tablero = apps.get_model("dashboard", "Tablero")
    Tablero.objects.filter(
        slug__in=DATACALLE_PRIMERA_CONVOCATORIA_SLUGS,
        grupo_menu="DataCalle",
        subgrupo_menu="",
    ).update(subgrupo_menu="1ra convocatoria")


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("dashboard", "0009_celiaquia_configuracion"),
    ]

    operations = [
        migrations.AddField(
            model_name="tablero",
            name="subgrupo_menu",
            field=models.CharField(
                blank=True,
                default="",
                help_text=(
                    "Submenú dentro del grupo (por ejemplo, una convocatoria o una "
                    "etapa del programa). Vacío = cuelga directo del grupo. Requiere "
                    "grupo de menú."
                ),
                max_length=255,
            ),
        ),
        migrations.RunPython(backfill_datacalle_primera_convocatoria, noop_reverse),
    ]
