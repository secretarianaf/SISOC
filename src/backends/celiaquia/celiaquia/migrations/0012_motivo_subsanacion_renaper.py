from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("celiaquia", "0011_estado_expediente_finalizado")]

    operations = [
        migrations.AddField(
            model_name="expedienteciudadano",
            name="subsanacion_renaper_motivo",
            field=models.TextField(blank=True, null=True),
        ),
    ]
