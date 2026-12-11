from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("pas", "0011_aviso_ddjj_incumplida")]

    operations = [
        migrations.AddField(
            model_name="paspersona",
            name="fecha_nacimiento",
            field=models.DateField(blank=True, null=True),
        )
    ]
