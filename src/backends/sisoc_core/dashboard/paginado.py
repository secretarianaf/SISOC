"""G13 · Barra de páginas al pie de cada tabla de Administración de tableros.

Cada tabla tiene su propio parámetro de página y de filas por página, así se pueden
paginar varias tablas en la misma pantalla sin pisarse. La barra se muestra siempre,
aunque haya una sola página.
"""

from dataclasses import dataclass, field

from django.core.paginator import Paginator

FILAS_POSIBLES = (25, 50, 100)
VECINAS = 2  # páginas a cada lado de la actual


@dataclass
class EnlacePagina:
    numero: int | None
    url: str = ""
    actual: bool = False


@dataclass
class Barra:
    total: str
    anterior: str
    siguiente: str
    numeros: list
    filas: int
    param_filas: str
    ocultos: list = field(default_factory=list)


def _texto_total(pagina, singular, plural):
    cantidad = pagina.paginator.count
    if not cantidad:
        return f"Sin {plural}"
    rotulo = singular if cantidad == 1 else plural
    if pagina.start_index() == pagina.end_index():
        return f"Mostrando {pagina.start_index()} de {cantidad} {rotulo}"
    return (
        f"Mostrando {pagina.start_index()}–{pagina.end_index()} de {cantidad} {rotulo}"
    )


def paginar(request, objetos, *, param, singular, plural):
    """Página de ``objetos`` con ``pagina.barra`` lista para ``dashboard_adm_paginado.html``.

    ``param`` es el nombre del parámetro GET de la página; el de filas es ``<param>_filas``.
    """
    param_filas = f"{param}_filas"
    pedido = request.GET.get(param_filas, "")
    filas = int(pedido) if pedido in {str(n) for n in FILAS_POSIBLES} else 25
    pagina = Paginator(objetos, filas).get_page(request.GET.get(param))

    def url(numero):
        consulta = request.GET.copy()
        consulta[param] = numero
        return "?" + consulta.urlencode()

    numeros = []
    ultima = pagina.paginator.num_pages
    for numero in range(1, ultima + 1):
        cerca = abs(numero - pagina.number) <= VECINAS
        if numero in (1, ultima) or cerca:
            numeros.append(EnlacePagina(numero, url(numero), numero == pagina.number))
        elif numeros and numeros[-1].numero is not None:
            numeros.append(EnlacePagina(None))
    ocultos = [
        (clave, valor)
        for clave, valores in request.GET.lists()
        if clave not in (param, param_filas)
        for valor in valores
    ]
    pagina.barra = Barra(
        total=_texto_total(pagina, singular, plural),
        anterior=url(pagina.previous_page_number()) if pagina.has_previous() else "",
        siguiente=url(pagina.next_page_number()) if pagina.has_next() else "",
        numeros=numeros,
        filas=filas,
        param_filas=param_filas,
        ocultos=ocultos,
    )
    return pagina
