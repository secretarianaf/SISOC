from django.core.management.base import BaseCommand

from centrodeinfancia.services_encuesta_satisfaccion import purgar_datos_tecnicos


class Command(BaseCommand):
    help = (
        "Encuesta de satisfacción de CDI: borra el hash de la IP pasados 30 días "
        "(respuestas, rechazos y tokens) y los tokens vencidos que nunca se "
        "usaron. Pensado para correr una vez por día."
    )

    def handle(self, *args, **options):
        resultado = purgar_datos_tecnicos()
        self.stdout.write(
            self.style.SUCCESS(
                "Encuesta CDI: ip_hash purgado en "
                f"{resultado['respuestas']} respuestas, "
                f"{resultado['rechazos']} rechazos y "
                f"{resultado['tokens_purgados']} tokens; "
                f"{resultado['tokens_borrados']} tokens vencidos borrados."
            )
        )
