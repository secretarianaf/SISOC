"""Lecturas para las pantallas de Administración de tableros (rol "Equipo de Datos").

Solo arma lo que se muestra: no cambia quién ve qué (``alcance_efectivo`` y las
políticas quedan igual). Las consultas son fijas por pantalla, sin N+1.
"""

import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field

from django.contrib.auth import get_user_model
from django.db.models import Count, Q

from dashboard.models import (
    AudienciaTableros,
    ConcesionTablero,
    MiembroAudienciaTableros,
    Tablero,
)
from dashboard.services.estado_asignaciones import (
    USO_ANTERIOR,
    USO_ENTRADA,
    USO_FILTRA,
    USO_SIN_URL,
    CalculadorUso,
)
from dashboard.services.politicas import configuracion_progresar

NACIONAL = ConcesionTablero.Tipo.NACIONAL
PROVINCIA = ConcesionTablero.Tipo.PROVINCIA
CDI = ConcesionTablero.Tipo.CDI
SIN_GRUPO = "Enlaces directos del menú"
MAX_BUSQUEDA = 100
MAX_PALABRAS = 5


def nombre_persona(usuario):
    return usuario.get_full_name().strip() or usuario.username


def valor_concesion(concesion):
    if concesion.tipo == PROVINCIA:
        return concesion.provincia.nombre
    if concesion.tipo == CDI:
        return f"CDI {concesion.cdi_id}"
    return ""


def texto_alcance(concesiones, *, con_prefijo=True):
    """'Todo el país', 'Provincia: Chaco', 'Provincias: Chaco, Formosa' o 'CDI: 1, 2'.

    Sin prefijo: 'Chaco, Formosa' o 'CDI 1, 2'.
    """
    concesiones = list(concesiones)
    if not concesiones:
        return ""
    if any(c.tipo == NACIONAL for c in concesiones):
        return "Todo el país"
    provincias = sorted(
        {valor_concesion(c) for c in concesiones if c.tipo == PROVINCIA}
    )
    cdis = sorted({c.cdi_id for c in concesiones if c.tipo == CDI})
    partes = []
    if provincias:
        prefijo = "Provincia: " if len(provincias) == 1 else "Provincias: "
        partes.append((prefijo if con_prefijo else "") + ", ".join(provincias))
    if cdis:
        partes.append(
            ("CDI: " if con_prefijo else "CDI ") + ", ".join(str(cdi) for cdi in cdis)
        )
    return " · ".join(partes)


def datos_edicion(concesiones):
    """Lo que tiene el sujeto en un tablero, para precargar la ventana Editar."""
    concesiones = list(concesiones)
    return {
        "nacional": any(c.tipo == NACIONAL for c in concesiones),
        "provincias": "|".join(
            sorted({c.provincia.nombre for c in concesiones if c.tipo == PROVINCIA})
        ),
        "cdis": "|".join(
            str(cdi) for cdi in sorted({c.cdi_id for c in concesiones if c.tipo == CDI})
        ),
    }


# ---------------------------------------------------------------- A · catálogo


@dataclass
class FilaCatalogo:
    tablero: Tablero
    uso: object
    personas: int
    audiencias: int


def resumen_catalogo():
    """Tableros en el orden del menú con su uso y cuántos usuarios y audiencias los ven."""
    tableros = list(
        Tablero.objects.order_by("grupo_menu", "subgrupo_menu", "orden", "nombre", "pk")
    )
    personas = defaultdict(set)
    for tablero_id, usuario_id in ConcesionTablero.objects.filter(
        usuario__isnull=False
    ).values_list("tablero_id", "usuario_id"):
        personas[tablero_id].add(usuario_id)
    for tablero_id, usuario_id in ConcesionTablero.objects.filter(
        audiencia__isnull=False, audiencia__membresias__usuario__isnull=False
    ).values_list("tablero_id", "audiencia__membresias__usuario_id"):
        personas[tablero_id].add(usuario_id)
    audiencias = dict(
        ConcesionTablero.objects.filter(audiencia__isnull=False)
        .values("tablero_id")
        .annotate(n=Count("audiencia", distinct=True))
        .values_list("tablero_id", "n")
    )
    calculador = CalculadorUso(configuracion_progresar())
    filas = [
        FilaCatalogo(
            tablero=tablero,
            uso=calculador.uso(tablero),
            personas=len(personas[tablero.pk]),
            audiencias=audiencias.get(tablero.pk, 0),
        )
        for tablero in tableros
    ]
    con_acceso = set().union(*personas.values()) if personas else set()
    totales = {
        "personas": len(con_acceso),
        "audiencias": AudienciaTableros.objects.count(),
        "tableros": len(tableros),
        "sin_url": sum(1 for f in filas if f.uso.codigo == USO_SIN_URL),
        "ocultos": sum(1 for t in tableros if not t.visible_menu),
    }
    return filas, totales


def catalogo_acepta():
    """Por tablero, los alcances que aplica de verdad (para los avisos de la ventana Editar)."""
    calculador = CalculadorUso(configuracion_progresar())
    return [
        {
            "id": tablero.pk,
            "nombre": tablero.nombre,
            "acepta": sorted(calculador.uso(tablero).acepta),
        }
        for tablero in Tablero.objects.order_by("nombre", "pk")
    ]


# ---------------------------------------------------------------- C · personas


def buscar_personas(texto="", tablero_id=None, situacion=""):
    """Usuarios cuyo nombre de usuario, nombre, apellido o email contiene cada palabra del texto."""
    usuarios = get_user_model().objects.all()
    palabras = texto.split()[:MAX_PALABRAS]
    for palabra in palabras:
        usuarios = usuarios.filter(
            Q(username__icontains=palabra)
            | Q(first_name__icontains=palabra)
            | Q(last_name__icontains=palabra)
            | Q(email__icontains=palabra)
        )
    con_acceso = Q(concesiones_tableros__isnull=False) | Q(
        membresias_tableros__audiencia__concesiones__isnull=False
    )
    if tablero_id:
        usuarios = usuarios.filter(
            Q(concesiones_tableros__tablero_id=tablero_id)
            | Q(membresias_tableros__audiencia__concesiones__tablero_id=tablero_id)
        )
    if situacion == "con":
        usuarios = usuarios.filter(con_acceso)
    elif situacion == "sin":
        usuarios = usuarios.exclude(
            pk__in=get_user_model().objects.filter(con_acceso).values("pk")
        )
    orden = (
        ("last_name", "first_name", "username", "pk")
        if palabras
        else ("-date_joined", "-pk")
    )
    return usuarios.distinct().order_by(*orden)


@dataclass
class TableroQueVe:
    nombre: str
    alcance: str


@dataclass
class ResumenPersona:
    tableros: list = field(default_factory=list)
    audiencias: list = field(default_factory=list)


def resumir_personas(usuarios):
    """Deja en cada usuario ``resumen_tableros`` (tableros que ve con alcance y sus audiencias)."""
    usuarios = list(usuarios)
    if not usuarios:
        return usuarios
    por_id = {u.pk: u for u in usuarios}
    for usuario in usuarios:
        usuario.resumen_tableros = ResumenPersona()
    audiencias_de = defaultdict(list)
    for membresia in (
        MiembroAudienciaTableros.objects.filter(usuario_id__in=por_id)
        .select_related("audiencia")
        .order_by("audiencia__nombre")
    ):
        audiencias_de[membresia.audiencia_id].append(membresia.usuario_id)
        por_id[membresia.usuario_id].resumen_tableros.audiencias.append(
            membresia.audiencia
        )
    concesiones = defaultdict(lambda: defaultdict(list))
    for concesion in ConcesionTablero.objects.filter(
        Q(usuario_id__in=por_id) | Q(audiencia_id__in=audiencias_de)
    ).select_related("tablero", "provincia"):
        destinatarios = (
            [concesion.usuario_id]
            if concesion.usuario_id
            else audiencias_de[concesion.audiencia_id]
        )
        for usuario_id in destinatarios:
            concesiones[usuario_id][concesion.tablero].append(concesion)
    for usuario_id, por_tablero in concesiones.items():
        por_id[usuario_id].resumen_tableros.tableros = [
            TableroQueVe(
                tablero.nombre,
                texto_alcance(lista, con_prefijo=False).replace(
                    "Todo el país", "todo el país"
                ),
            )
            for tablero, lista in sorted(
                por_tablero.items(), key=lambda item: item[0].nombre
            )
        ]
    return usuarios


# ---------------------------------------------------------------- D · una persona


@dataclass
class OrigenAcceso:
    audiencia: object  # None = propia
    concesiones: list

    @property
    def alcance(self):
        return texto_alcance(self.concesiones, con_prefijo=False)


@dataclass
class FilaAcceso:
    tablero: Tablero
    uso: object
    ve: str
    apagado: bool
    estado: object
    propias: OrigenAcceso | None
    audiencias: list

    @property
    def tiene_propias(self):
        return self.propias is not None

    @property
    def edicion(self):
        return datos_edicion(self.propias.concesiones if self.propias else [])

    @property
    def nota_audiencias(self):
        if not self.audiencias:
            return ""
        partes = [f"{o.audiencia.nombre} ({o.alcance})" for o in self.audiencias]
        return (
            "Además lo ve por "
            + ", ".join(partes)
            + " (eso se cambia en la audiencia)."
        )


def _que_ve(usuario, tablero, uso, todas):
    """Texto de "Ve" (D1) y si va apagado, con las mismas reglas que el acceso real."""
    if not usuario.is_active:
        return "No ve nada (usuario inactivo)", True
    if not tablero.activo:
        return "Tablero inactivo", True
    nacional = any(c.tipo == NACIONAL for c in todas)
    if uso.codigo == USO_FILTRA:
        provincias = [c for c in todas if c.tipo == PROVINCIA]
        texto = (
            "Todo el país" if nacional else texto_alcance(provincias, con_prefijo=False)
        )
        return (texto, False) if texto else ("No ve nada", True)
    if uso.codigo == USO_ENTRADA:
        return ("Entra al tablero", False) if nacional else ("No entra", True)
    return {USO_ANTERIOR: "Depende del permiso anterior"}.get(uso.codigo, "—"), False


def resumen_acceso_usuario(usuario):
    """Una fila por tablero que la persona tiene asignado, propio o por audiencia."""
    calculador = CalculadorUso(configuracion_progresar())
    propias = defaultdict(list)
    for concesion in ConcesionTablero.objects.filter(usuario=usuario).select_related(
        "tablero", "provincia"
    ):
        propias[concesion.tablero].append(concesion)
    por_audiencia = defaultdict(lambda: defaultdict(list))
    for concesion in ConcesionTablero.objects.filter(
        audiencia__membresias__usuario=usuario
    ).select_related("tablero", "provincia", "audiencia"):
        por_audiencia[concesion.tablero][concesion.audiencia].append(concesion)
    filas = []
    for tablero in sorted(
        set(propias) | set(por_audiencia), key=lambda t: (t.nombre.lower(), t.pk)
    ):
        uso = calculador.uso(tablero)
        todas = propias.get(tablero, []) + [
            c for lista in por_audiencia.get(tablero, {}).values() for c in lista
        ]
        ve, apagado = _que_ve(usuario, tablero, uso, todas)
        estados = [calculador.estado(c.tipo, tablero) for c in todas]
        estado = next((e for e in estados if not e.sin_efecto), estados[0])
        filas.append(
            FilaAcceso(
                tablero=tablero,
                uso=uso,
                ve=ve,
                apagado=apagado,
                estado=estado,
                propias=(
                    OrigenAcceso(None, propias[tablero]) if tablero in propias else None
                ),
                audiencias=[
                    OrigenAcceso(audiencia, lista)
                    for audiencia, lista in sorted(
                        por_audiencia.get(tablero, {}).items(),
                        key=lambda item: item[0].nombre,
                    )
                ],
            )
        )
    return filas


def audiencias_de_usuario(usuario):
    """Audiencias del usuario con lo que le da cada una."""
    audiencias = list(
        AudienciaTableros.objects.filter(membresias__usuario=usuario).order_by(
            "nombre", "pk"
        )
    )
    return _con_tableros(audiencias)


# ---------------------------------------------------------------- E y F · audiencias


@dataclass
class TableroDeAudiencia:
    tablero: Tablero
    concesiones: list
    uso: object = None
    estado: object = None

    @property
    def alcance(self):
        return texto_alcance(self.concesiones, con_prefijo=False)

    @property
    def edicion(self):
        return datos_edicion(self.concesiones)


def _con_tableros(audiencias):
    por_audiencia = defaultdict(lambda: defaultdict(list))
    for concesion in ConcesionTablero.objects.filter(
        audiencia__in=audiencias
    ).select_related("tablero", "provincia"):
        por_audiencia[concesion.audiencia_id][concesion.tablero].append(concesion)
    calculador = CalculadorUso(configuracion_progresar())
    for audiencia in audiencias:
        audiencia.tableros_que_da = []
        for tablero, lista in sorted(
            por_audiencia[audiencia.pk].items(),
            key=lambda i: (i[0].nombre.lower(), i[0].pk),
        ):
            estados = [calculador.estado(c.tipo, tablero) for c in lista]
            audiencia.tableros_que_da.append(
                TableroDeAudiencia(
                    tablero,
                    lista,
                    calculador.uso(tablero),
                    next((e for e in estados if not e.sin_efecto), estados[0]),
                )
            )
    return audiencias


def palabras_busqueda(texto):
    """Palabras de un texto de búsqueda (hasta MAX_PALABRAS, cortado a MAX_BUSQUEDA)."""
    return (texto or "").strip()[:MAX_BUSQUEDA].split()[:MAX_PALABRAS]


def sin_tildes(texto):
    """Minúsculas y sin tildes, para comparar como compara la base."""
    descompuesto = unicodedata.normalize("NFKD", texto or "")
    return "".join(c for c in descompuesto if not unicodedata.combining(c)).casefold()


def q_persona(palabra, prefijo=""):
    """Q de una palabra contra usuario, nombre, apellido o email (``prefijo`` = camino al usuario)."""
    return (
        Q(**{f"{prefijo}username__icontains": palabra})
        | Q(**{f"{prefijo}first_name__icontains": palabra})
        | Q(**{f"{prefijo}last_name__icontains": palabra})
        | Q(**{f"{prefijo}email__icontains": palabra})
    )


def resumen_audiencias(texto=""):
    """Audiencias con cantidad de usuarios y lo que da cada una.

    ``texto`` filtra por nombre de la audiencia o de un tablero que da.
    """
    audiencias = AudienciaTableros.objects.all()
    for palabra in palabras_busqueda(texto):
        audiencias = audiencias.filter(
            pk__in=AudienciaTableros.objects.filter(
                Q(nombre__icontains=palabra)
                | Q(concesiones__tablero__nombre__icontains=palabra)
            ).values("pk")
        )
    audiencias = list(
        audiencias.annotate(n_personas=Count("membresias", distinct=True)).order_by(
            "nombre", "pk"
        )
    )
    return _con_tableros(audiencias)


def detalle_audiencia(audiencia, texto_tableros="", texto_personas=""):
    """Tableros que da la audiencia (una fila por tablero) y sus personas.

    Devuelve también los totales sin filtrar: ``(tableros, miembros, n_tableros, n_personas)``.
    ``texto_tableros`` filtra por nombre del tablero; ``texto_personas``, por usuario,
    nombre, apellido o email.
    """
    _con_tableros([audiencia])
    tableros = audiencia.tableros_que_da
    n_tableros = len(tableros)
    for palabra in map(sin_tildes, palabras_busqueda(texto_tableros)):
        tableros = [t for t in tableros if palabra in sin_tildes(t.tablero.nombre)]
    membresias = audiencia.membresias.select_related("usuario")
    n_personas = membresias.count()
    for palabra in palabras_busqueda(texto_personas):
        membresias = membresias.filter(q_persona(palabra, "usuario__"))
    miembros = list(
        membresias.order_by(
            "usuario__last_name", "usuario__first_name", "usuario__username"
        )
    )
    return tableros, miembros, n_tableros, n_personas


# ---------------------------------------------------------------- B · ficha de un tablero


@dataclass
class AccesoDeSujeto:
    """Lo que una persona (propio) o una audiencia tiene en un tablero."""

    sujeto: object
    concesiones: list
    estado: object = None
    n_personas: int = 0

    @property
    def alcance(self):
        return texto_alcance(self.concesiones, con_prefijo=False)

    @property
    def edicion(self):
        return datos_edicion(self.concesiones)


def accesos_tablero(tablero):
    """B · Quién ve el tablero: personas con acceso propio y audiencias, por separado."""
    calculador = CalculadorUso(configuracion_progresar())
    por_usuario, por_audiencia = defaultdict(list), defaultdict(list)
    for concesion in ConcesionTablero.objects.filter(tablero=tablero).select_related(
        "usuario", "audiencia", "provincia"
    ):
        if concesion.usuario_id:
            por_usuario[concesion.usuario].append(concesion)
        else:
            por_audiencia[concesion.audiencia].append(concesion)

    def armar(sujeto, lista, **extra):
        estados = [calculador.estado(c.tipo, tablero) for c in lista]
        estado = next((e for e in estados if not e.sin_efecto), estados[0])
        return AccesoDeSujeto(sujeto, lista, estado, **extra)

    personas = [
        armar(u, lista)
        for u, lista in sorted(
            por_usuario.items(),
            key=lambda i: (nombre_persona(i[0]).lower(), i[0].pk),
        )
    ]
    miembros = dict(
        AudienciaTableros.objects.filter(pk__in=[a.pk for a in por_audiencia])
        .annotate(n=Count("membresias", distinct=True))
        .values_list("pk", "n")
    )
    audiencias = [
        armar(a, lista, n_personas=miembros.get(a.pk, 0))
        for a, lista in sorted(
            por_audiencia.items(), key=lambda i: (i[0].nombre.lower(), i[0].pk)
        )
    ]
    por_audiencias = set(
        AudienciaTableros.objects.filter(pk__in=[a.pk for a in por_audiencia])
        .exclude(membresias__usuario__isnull=True)
        .values_list("membresias__usuario_id", flat=True)
    )
    return {
        "uso": calculador.uso(tablero),
        "personas": personas,
        "audiencias": audiencias,
        "n_por_audiencias": len(por_audiencias),
    }
