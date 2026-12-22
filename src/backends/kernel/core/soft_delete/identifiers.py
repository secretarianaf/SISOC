"""Identificadores de Papelera: enteros históricos y UUID de DataCalle."""

from uuid import UUID

from django.urls.converters import IntConverter, UUIDConverter


class TrashIdConverter:
    regex = f"(?:{IntConverter.regex}|{UUIDConverter.regex})"

    def to_python(self, value):
        return int(value) if value.isdecimal() else UUID(value)

    def to_url(self, value):
        return str(value)
