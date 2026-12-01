from django.db import migrations


class Migration(migrations.Migration):
    """Permisos del Tablero de DataCalle (solo opciones del modelo: no toca tablas)."""

    dependencies = [
        ("datacalle", "0004_encuesta_datacalle_e_relevam_c0184c_idx_and_more"),
    ]

    operations = [
        migrations.AlterModelOptions(
            name="relevamiento",
            options={
                "ordering": ["-fecha_inicio", "denominacion"],
                "permissions": [
                    (
                        "view_tablero_datacalle",
                        "Puede ver el tablero Personas en situación de calle"
                        " - 2da convocatoria",
                    ),
                    (
                        "view_tablero_datacalle_nacional",
                        "Puede ver el tablero Personas en situación de calle"
                        " - 2da convocatoria de todo el país",
                    ),
                ],
                "verbose_name": "Relevamiento DataCalle",
                "verbose_name_plural": "Relevamientos DataCalle",
            },
        ),
    ]
