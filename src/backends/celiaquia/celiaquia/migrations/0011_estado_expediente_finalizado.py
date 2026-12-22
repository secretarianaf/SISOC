from django.db import migrations


def agregar_estado_finalizado(apps, schema_editor):
    EstadoExpediente = apps.get_model("celiaquia", "EstadoExpediente")
    EstadoExpediente.objects.using(schema_editor.connection.alias).get_or_create(
        nombre="FINALIZADO", defaults={"pk": 3004}
    )


class Migration(migrations.Migration):
    dependencies = [("celiaquia", "0010_permiso_tablero_celiaquia")]

    # No borrar al revertir: puede estar referenciado por expedientes e historial.
    operations = [
        migrations.RunPython(agregar_estado_finalizado, migrations.RunPython.noop)
    ]
