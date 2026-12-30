from django.db import migrations


def cargar_aviso_ddjj(apps, schema_editor):
    alias = schema_editor.connection.alias
    estado = (
        apps.get_model("pas", "PasEstado").objects.using(alias).get(nombre="Suspendido")
    )
    aviso, _ = (
        apps.get_model("pas", "PasAviso")
        .objects.using(alias)
        .get_or_create(
            codigo=57,
            descripcion="No cumplió DDJJ",
        )
    )
    aviso.estados.add(estado)


class Migration(migrations.Migration):
    dependencies = [("pas", "0010_historial_observacion")]

    # Conservar el aviso al revertir para mantener el historial de suspensiones.
    operations = [migrations.RunPython(cargar_aviso_ddjj, migrations.RunPython.noop)]
