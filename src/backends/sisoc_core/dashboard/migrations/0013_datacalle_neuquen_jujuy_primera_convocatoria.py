from django.db import migrations

# Power BI de DataCalle cargados después de 0010: quedaron colgando del grupo
# "DataCalle" en vez del submenú "1ra convocatoria" (#2912).
SLUGS = ["data-calle-neuquen", "data-calle-jujuy"]


def poner_en_primera_convocatoria(apps, schema_editor):
    """Igual que 0010: solo filas del grupo DataCalle sin subgrupo (no pisa ediciones)."""
    Tablero = apps.get_model("dashboard", "Tablero")
    Tablero.objects.filter(
        slug__in=SLUGS,
        grupo_menu="DataCalle",
        subgrupo_menu="",
    ).update(subgrupo_menu="1ra convocatoria")


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("dashboard", "0012_tableros_internos_celiaquia_progresar"),
    ]

    operations = [
        migrations.RunPython(poner_en_primera_convocatoria, noop_reverse),
    ]
