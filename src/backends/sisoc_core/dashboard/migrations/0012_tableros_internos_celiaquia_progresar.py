# Django migration filenames use a numeric prefix.
# pylint: disable=invalid-name
from django.db import migrations

# Fichas de los tableros internos de Celiaquía (seguimiento) y Becas Progresar
# (curso obligatorio). Se cargaban a mano en cada ambiente; si faltaban, no
# aparecían en el menú ni en "Administración de tableros".
CELIAQUIA = {
    "codigo": "celiaquia",
    "pk": 44,
    "slug": "celiaquia-seguimiento",
    "nombre": "Celiaquía Seguimiento",
    "ruta": "/celiaquia/tablero/",
    "orden": 44,
}
PROGRESAR = {
    "codigo": "progresar_curso",
    "pk": 291203,
    "slug": "becas-progresar-curso-obligatorio",
    "nombre": "Becas Progresar · Curso obligatorio",
    "ruta": "/dashboard/progresar-curso-obligatorio/",
    "orden": 45,
}


def _ficha(tablero_modelo, alias, datos):
    """Busca la ficha por slug o por ruta; si no existe, la crea suelta en el menú.

    Una ficha existente conserva nombre, orden, activo y permisos; solo se le
    completa la ruta interna si la tiene vacía.
    """
    tableros = tablero_modelo.objects.using(alias)
    tablero = (
        tableros.filter(slug=datos["slug"]).first()
        or tableros.filter(ruta_interna=datos["ruta"]).first()
    )
    if tablero is None:
        campos = {
            "nombre": datos["nombre"],
            "slug": datos["slug"],
            "grupo_menu": "",
            "ruta_interna": datos["ruta"],
            "orden": datos["orden"],
            "activo": True,
            "permisos": [],
        }
        if tableros.filter(pk=datos["pk"]).exists():
            return tableros.create(**campos)
        return tableros.create(pk=datos["pk"], **campos)
    if not tablero.ruta_interna:
        tablero.ruta_interna = datos["ruta"]
        tablero.save(update_fields=["ruta_interna"])
    return tablero


def crear_fichas_y_politicas(apps, schema_editor):
    """Deja las dos fichas con su política activa: ve el tablero quien tenga asignación.

    Son tableros nuevos para la administración (sin asignaciones previas), así
    que arrancan con la política explícita y los accesos los da Datos desde
    "Administración de tableros". Si la configuración ya existe, no se toca.
    """
    alias = schema_editor.connection.alias
    tablero_modelo = apps.get_model("dashboard", "Tablero")
    configuracion_modelo = apps.get_model("dashboard", "ConfiguracionTableroInterno")
    for datos in (CELIAQUIA, PROGRESAR):
        tablero = _ficha(tablero_modelo, alias, datos)
        configuraciones = configuracion_modelo.objects.using(alias)
        if configuraciones.filter(codigo=datos["codigo"]).exists():
            continue
        if configuraciones.filter(tablero=tablero).exists():
            continue
        configuraciones.create(codigo=datos["codigo"], tablero=tablero, activa=True)


class Migration(migrations.Migration):
    dependencies = [("dashboard", "0011_datacalle_configuracion")]

    operations = [
        migrations.RunPython(crear_fichas_y_politicas, migrations.RunPython.noop),
    ]
