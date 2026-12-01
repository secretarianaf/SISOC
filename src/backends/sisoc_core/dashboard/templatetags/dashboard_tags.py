from django import template

from dashboard.models import Tablero
from dashboard.services.politicas import (
    configuracion_progresar,
    configuraciones_remotas_activas,
    ids_embeds_nacionales,
)

register = template.Library()


def _colapsar(item):
    """Un grupo o subgrupo con un solo elemento visible no agrega un escalón.

    - Subgrupo con un solo tablero: queda el tablero, como enlace directo.
    - Grupo con un solo elemento: queda ese elemento. Si es un subgrupo, sus
      tableros pasan a colgar directo del grupo (el usuario ve el programa, no
      un escalón que no separa nada).
    """
    if item["tipo"] != "grupo":
        return item
    hijos = [_colapsar(hijo) for hijo in item["hijos"]]
    if len(hijos) == 1:
        unico = hijos[0]
        if unico["tipo"] != "grupo":
            return unico
        hijos = unico["hijos"]
    return {**item, "hijos": hijos}


def _colapsar_grupos_individuales(items):
    return [_colapsar(item) for item in items]


def _grupo(nombre):
    return {"tipo": "grupo", "nombre": nombre, "activo": False, "hijos": []}


@register.simple_tag(takes_context=True)
def tableros_para_sidebar(context):
    """Devuelve los tableros visibles agrupados para el menú lateral.

    Cada elemento de la lista es un dict con ``tipo``:

    - ``single``: enlace directo (``nombre``, ``url``, ``activo``).
    - ``grupo``: submenú colapsable (``nombre``, ``activo`` y ``hijos``).
      Sus ``hijos`` son dicts ``single`` o, si los tableros tienen
      ``subgrupo_menu``, otro ``grupo`` (un solo nivel más).

    Los tableros sin ``grupo_menu`` (o cuyo grupo tiene un único tablero
    visible) se muestran como enlaces directos, sin el "Ver" intermedio. Lo
    mismo con los subgrupos: ver ``_colapsar``.

    La posición de un grupo queda anclada al primer tablero encontrado de ese
    grupo (menor ``orden`` según el queryset). Los tableros posteriores del
    mismo grupo se agregan a sus ``hijos`` y no mueven la posición del grupo,
    aunque su propio ``orden`` los ubicaría después de otros elementos.
    """
    request = context.get("request")
    if not request:
        return []
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return []

    tableros = _tableros_visibles(user)
    # Un grupo con un solo tablero visible se colapsa a enlace directo.
    return _colapsar_grupos_individuales(_agrupar(tableros, request.get_full_path()))


def _tableros_visibles(user):
    tableros = list(
        Tablero.objects.filter(activo=True, visible_menu=True).order_by(
            "orden", "nombre"
        )
    )
    configuracion = configuracion_progresar()
    remotas = configuraciones_remotas_activas()
    tableros_nacionales = ids_embeds_nacionales(user, tableros)
    return [
        tablero
        for tablero in tableros
        if tablero.usuario_puede_ver(
            user,
            configuracion=configuracion,
            configuraciones_remotas=remotas,
            tableros_nacionales=tableros_nacionales,
        )
    ]


def _agrupar(tableros, current_path):
    """Arma grupos y subgrupos, cada uno anclado a su primer tablero."""
    items = []
    grupos = {}  # (grupo,) y (grupo, subgrupo) -> dict del grupo
    for tablero in tableros:
        url = tablero.get_absolute_url()
        hijo = {
            "tipo": "single",
            "nombre": tablero.nombre,
            "url": url,
            "activo": current_path == url,
        }

        grupo_menu = (tablero.grupo_menu or "").strip()
        if not grupo_menu:
            items.append(hijo)
            continue
        if (grupo_menu,) not in grupos:
            grupos[(grupo_menu,)] = _grupo(grupo_menu)
            items.append(grupos[(grupo_menu,)])
        grupo = grupos[(grupo_menu,)]

        subgrupo_menu = (tablero.subgrupo_menu or "").strip()
        destino = grupo
        if subgrupo_menu:
            clave = (grupo_menu, subgrupo_menu)
            if clave not in grupos:
                grupos[clave] = _grupo(subgrupo_menu)
                grupo["hijos"].append(grupos[clave])
            destino = grupos[clave]
        destino["hijos"].append(hijo)
        if hijo["activo"]:
            destino["activo"] = True
            grupo["activo"] = True
    return items
