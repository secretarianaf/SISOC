"""Resolver listas pegadas (usuarios o emails) a personas de SISOC.

Coincidencia exacta sin mayúsculas: nunca "parecido", para no sumar a la persona equivocada.
"""

import unicodedata

from django.contrib.auth import get_user_model
from django.db.models.functions import Lower

from dashboard.services.administracion import nombre_persona
from dashboard.services.selector_cdi import buscar_centros, centros_por_ids

MAX_VALORES = 500
MAX_LARGO = 254
MAX_CDIS = 100
PAGINAS_POR_NOMBRE = 4


def valores_validos(valores, maximo=MAX_VALORES, largo=MAX_LARGO):
    return (
        isinstance(valores, list)
        and 0 < len(valores) <= maximo
        and all(isinstance(v, str) and 0 < len(v.strip()) <= largo for v in valores)
    )


def resolver_personas(valores):
    """Devuelve {"encontrados": [...], "no_encontrados": [...], "ambiguos": [...]}.

    Un valor que coincide con el usuario de alguien gana sobre el email. Un email que comparten
    varias cuentas queda como ambiguo (hay que buscarlas de a una).
    """
    modelo = get_user_model()
    claves = {v.strip().lower(): v.strip() for v in valores}
    por_usuario = {
        u.usuario_min: u
        for u in modelo.objects.annotate(usuario_min=Lower("username")).filter(
            usuario_min__in=claves
        )
    }
    por_email = {}
    for u in modelo.objects.annotate(email_min=Lower("email")).filter(
        email_min__in=set(claves) - set(por_usuario)
    ):
        por_email.setdefault(u.email_min, []).append(u)

    encontrados, no_encontrados, ambiguos, vistos = [], [], [], set()
    for clave, original in claves.items():
        coincidencias = (
            [por_usuario[clave]] if clave in por_usuario else por_email.get(clave, [])
        )
        if len(coincidencias) > 1:
            ambiguos.append(original)
        elif not coincidencias:
            no_encontrados.append(original)
        elif coincidencias[0].pk not in vistos:
            persona = coincidencias[0]
            vistos.add(persona.pk)
            encontrados.append(
                {
                    "id": persona.pk,
                    "username": persona.username,
                    "nombre": nombre_persona(persona),
                    "email": persona.email,
                    "activo": persona.is_active,
                }
            )
    return {
        "encontrados": encontrados,
        "no_encontrados": no_encontrados,
        "ambiguos": ambiguos,
    }


def _normalizar(texto):
    """Sin mayúsculas, sin tildes y con los espacios de más sacados."""
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return " ".join(sin_tildes.lower().split())


def _cdis_por_nombre(request, nombre):
    """Ids de los CDI cuyo nombre coincide exacto (sin mayúsculas ni tildes)."""
    buscado, ids = _normalizar(nombre), []
    for pagina in range(1, PAGINAS_POR_NOMBRE + 1):
        datos = buscar_centros(request, nombre[:100], pagina)
        ids += [
            (c["id"], c["nombre"])
            for c in datos["centros"]
            if _normalizar(c["nombre"]) == buscado
        ]
        if not datos["hay_mas"]:
            break
    return ids


def resolver_cdis(request, valores):
    """Número de CDI o nombre exacto → {"encontrados", "no_encontrados", "ambiguos"}.

    Los números se consultan todos juntos; cada nombre es una búsqueda en el servicio de CDI.
    La comparación ignora mayúsculas y tildes, pero solo entre lo que devuelve esa búsqueda: si el
    buscador de CDI distingue tildes, un nombre pegado sin tilde puede no encontrarse.
    """
    limpios = list(dict.fromkeys(v.strip() for v in valores))
    numeros = {
        v: int(v)
        for v in limpios
        if v.isascii() and v.isdecimal() and len(v) <= 18 and int(v) > 0
    }
    por_id = centros_por_ids(request, list(numeros.values()))
    encontrados, no_encontrados, ambiguos, vistos = [], [], [], set()
    for valor in limpios:
        if valor in numeros:
            coincidencias = (
                [(numeros[valor], por_id[numeros[valor]])]
                if numeros[valor] in por_id
                else []
            )
        else:
            coincidencias = _cdis_por_nombre(request, valor)
        if len(coincidencias) > 1:
            ambiguos.append(valor)
        elif not coincidencias:
            no_encontrados.append(valor)
        elif coincidencias[0][0] not in vistos:
            vistos.add(coincidencias[0][0])
            encontrados.append(
                {"id": coincidencias[0][0], "nombre": coincidencias[0][1]}
            )
    return {
        "encontrados": encontrados,
        "no_encontrados": no_encontrados,
        "ambiguos": ambiguos,
    }
