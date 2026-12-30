from django.apps import AppConfig
from django.urls import register_converter


class CoreConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "core"

    def ready(self):
        """Importa las señales de cache cuando la app está lista."""
        from core.soft_delete.identifiers import (
            TrashIdConverter,
        )  # pylint: disable=import-outside-toplevel

        register_converter(TrashIdConverter, "trash_id")
        import core.cache_utils  # noqa: F401, pylint: disable=import-outside-toplevel,unused-import
        from core.services.sidebar_access import (  # pylint: disable=import-outside-toplevel
            registrar_predicado_sidebar,
        )
        from iam.roles_vat import (  # pylint: disable=import-outside-toplevel
            es_usuario_solo_vat,
        )

        from iam.roles_cdi import (  # pylint: disable=import-outside-toplevel
            es_usuario_solo_cdi_local,
        )
        from users.services_inspecciones import (  # pylint: disable=import-outside-toplevel
            puede_gestionar_inspecciones,
        )

        # Reglas de menú de kernel ("solo VAT", "CDI local"): valen en el core
        # y en cada backend.
        registrar_predicado_sidebar("vat", es_usuario_solo_vat)
        registrar_predicado_sidebar("cdi_local", es_usuario_solo_cdi_local)
        # Inspecciones escolares tiene backend propio: el link del menú se
        # decide acá para que se vea desde el core y desde cualquier backend.
        registrar_predicado_sidebar(
            "inspecciones_gestion", puede_gestionar_inspecciones
        )
