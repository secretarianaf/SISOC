"""Paginación del listado de comedores."""

from rest_framework.pagination import PageNumberPagination


class ComedorListPagination(PageNumberPagination):
    """Acepta ``?page_size=N``; por defecto 10 y tope en ``max_page_size``.

    Sigue el patrón de ``VATPageNumberPagination`` pero, por encima del
    máximo, aplica el máximo (DRF recorta). Valores inválidos o <= 0 usan el
    tamaño por defecto.
    """

    page_size_query_param = "page_size"
    max_page_size = 100
