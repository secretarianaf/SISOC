"""Lotes principales y complementarios agrupados por período de pago (#2926, RF-4).

Los lotes que ya existen pasan a ser principales y se asocian a su período.
Los períodos importados se dan por cerrados, salvo el último: el sistema
anterior ya evaluó las ausencias al importar cada lote, así que reevaluarlas
no cambiaría nada, y el último período queda abierto para poder sumarle un
complementario.
"""

from django.db import migrations, models
import django.db.models.deletion
from django.utils import timezone

from importarexpediente.models import clave_periodo_pago


def asignar_periodos(apps, schema_editor):
    ArchivosImportados = apps.get_model("importarexpediente", "ArchivosImportados")
    PeriodoPago = apps.get_model("importarexpediente", "PeriodoPago")
    RegistroImportado = apps.get_model("importarexpediente", "RegistroImportado")

    periodos = {}
    importados = set()
    for lote in ArchivosImportados.objects.all().iterator():
        clave = clave_periodo_pago(lote.mes_pago, lote.ano_pago)
        if clave is None:
            registro = (
                RegistroImportado.objects.filter(
                    exito_importacion__archivo_importado_id=lote.pk
                )
                .exclude(expediente_pago__mes_pago__isnull=True)
                .exclude(expediente_pago__ano__isnull=True)
                .values_list("expediente_pago__mes_pago", "expediente_pago__ano")
                .first()
            )
            if registro:
                clave = clave_periodo_pago(*registro)
        if clave is None:
            continue
        if clave not in periodos:
            periodos[clave], _ = PeriodoPago.objects.get_or_create(
                ano=clave[0], mes=clave[1]
            )
        ArchivosImportados.objects.filter(pk=lote.pk).update(
            periodo=periodos[clave]
        )
        if lote.importacion_completada:
            importados.add(clave)

    if not importados:
        return
    ultimo = max(importados)
    cerrar = [periodos[clave].pk for clave in importados if clave != ultimo]
    PeriodoPago.objects.filter(pk__in=cerrar).update(cerrado_en=timezone.now())


class Migration(migrations.Migration):

    dependencies = [
        ("importarexpediente", "0018_duracion_convenio"),
    ]

    operations = [
        migrations.CreateModel(
            name="PeriodoPago",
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
                ("ano", models.PositiveSmallIntegerField()),
                ("mes", models.PositiveSmallIntegerField()),
                ("cerrado_en", models.DateTimeField(blank=True, null=True)),
                (
                    "cerrado_por",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="periodos_cerrados",
                        to="importarexpediente.archivosimportados",
                    ),
                ),
            ],
            options={
                "verbose_name": "Período de pago",
                "verbose_name_plural": "Períodos de pago",
                "ordering": ("ano", "mes"),
            },
        ),
        migrations.AddConstraint(
            model_name="periodopago",
            constraint=models.UniqueConstraint(
                fields=("ano", "mes"), name="importarexpediente_periodo_unico"
            ),
        ),
        migrations.AddField(
            model_name="archivosimportados",
            name="tipo_lote",
            field=models.CharField(
                choices=[
                    ("principal", "Principal"),
                    ("complementario", "Complementario"),
                ],
                default="principal",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="archivosimportados",
            name="lote_principal",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="complementarios",
                to="importarexpediente.archivosimportados",
            ),
        ),
        migrations.AddField(
            model_name="archivosimportados",
            name="motivo_complementario",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="archivosimportados",
            name="periodo",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="lotes",
                to="importarexpediente.periodopago",
            ),
        ),
        migrations.RunPython(asignar_periodos, migrations.RunPython.noop),
    ]
