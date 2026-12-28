"""Contrato OpenAPI del constructor interno de cursos."""

from django.urls import include, path

urlpatterns = [path("api/cursos/constructor/", include("cursos.api_urls"))]
