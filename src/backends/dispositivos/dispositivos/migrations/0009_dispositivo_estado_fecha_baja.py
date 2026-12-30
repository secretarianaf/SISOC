# Baja lógica de dispositivos (RN-18, issue #3060). Aditiva: las filas
# existentes quedan en ``activo`` por el default y ``fecha_baja`` en NULL.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("dispositivos", "0008_merge_20261026_1542"),
    ]

    operations = [
        migrations.AddField(
            model_name="dispositivo",
            name="estado",
            field=models.CharField(
                choices=[("activo", "Activo"), ("baja", "Baja")],
                db_index=True,
                default="activo",
                editable=False,
                max_length=16,
            ),
        ),
        migrations.AddField(
            model_name="dispositivo",
            name="fecha_baja",
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
    ]
