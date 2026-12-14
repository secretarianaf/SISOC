from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("celiaquia", "0012_motivo_subsanacion_renaper"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ExpedienteNovedad",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "tipo",
                    models.CharField(
                        choices=[
                            ("ENVIADO", "Expediente recibido"),
                            ("ASIGNADO", "Expediente asignado"),
                            ("SUBSANACION_PEDIDA", "Subsanación solicitada"),
                            ("SUBSANACION_RESPONDIDA", "Subsanación respondida"),
                            ("FINALIZADO", "Expediente finalizado"),
                        ],
                        max_length=24,
                    ),
                ),
                (
                    "destinatario",
                    models.ForeignKey(
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "expediente",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        to="celiaquia.expediente",
                    ),
                ),
            ],
            options={
                "indexes": [
                    models.Index(
                        fields=["expediente", "tipo"], name="cel_novedad_exp_tipo"
                    )
                ]
            },
        ),
        migrations.CreateModel(
            name="ExpedienteNovedadLectura",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "novedad",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="lecturas",
                        to="celiaquia.expedientenovedad",
                    ),
                ),
                (
                    "usuario",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("novedad", "usuario"), name="cel_novedad_usuario_uniq"
                    )
                ]
            },
        ),
    ]
