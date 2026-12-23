"""Crea ejemplos ficticios inspeccionables en las dos bandejas de desarrollo."""

from types import SimpleNamespace

from django.conf import settings
from django.db import transaction

from cursos.models import CursoFlujo
from cursos.services.constructor import (
    actuar_constructor,
    crear_constructor,
    cursos_constructor,
    detalle_curso,
    guardar_adjunto,
    guardar_constructor,
)
from cursos.tests.datos_constructor import archivo_de_prueba, completar_borrador

PREFIJO = "[PRUEBA CURSOS V2]"
ACTOR = SimpleNamespace(get_username=lambda: "Pruebas locales Cursos v2")
CASOS = (
    ("Borrador incompleto", "borrador", "sin_publicar"),
    ("Pendiente de aprobación", "pendiente", "sin_publicar"),
    ("Correcciones en módulos y evaluación", "con_cambios", "sin_publicar"),
    ("Publicado", "aprobado", "publicado"),
    ("Publicado con cambios en revisión", "pendiente", "cambios_pendientes"),
    ("Desactivado", "desactivado", "sin_publicar"),
)


def _detalle(pk):
    return detalle_curso(cursos_constructor().get(pk=pk))


def _guardar(pk, borrador):
    curso = cursos_constructor().get(pk=pk)
    guardar_constructor(curso, borrador, curso.flujo.revision, ACTOR)


def _actuar(pk, accion, **datos):
    curso = cursos_constructor().get(pk=pk)
    actuar_constructor(
        curso, {"accion": accion, "revision": curso.flujo.revision, **datos}, ACTOR
    )


def _preparar(titulo, estado, publicacion):
    curso = crear_constructor(ACTOR)
    pk = curso.pk
    borrador = {**_detalle(pk)["borrador"], "titulo": titulo}
    if (estado, publicacion) == ("borrador", "sin_publicar"):
        _guardar(pk, borrador)
        return pk
    adjuntos = [
        guardar_adjunto(curso, archivo_de_prueba(clase), clase)
        for clase in ("portada", "mapa", "modulo")
    ]
    _guardar(pk, completar_borrador(borrador, titulo, *adjuntos))
    _actuar(pk, "enviar")
    if estado == "con_cambios":
        modulo = _detalle(pk)["borrador"]["modulos"][0]["id"]
        _actuar(
            pk,
            "revisar",
            momento=modulo,
            comentario="Agregá una frase que explique qué encontrará quien lea la guía.",
        )
        _actuar(
            pk,
            "revisar",
            momento="evaluacion",
            comentario="Aclarar el enunciado de la pregunta de selección múltiple.",
        )
        _actuar(
            pk,
            "pedir_cambios",
            comentario="Ejemplo para probar el indicador y el bloqueo de Revisión.",
        )
        return pk
    if publicacion == "sin_publicar" and estado == "pendiente":
        return pk
    for momento in _detalle(pk)["momentos"]:
        _actuar(pk, "revisar", momento=momento["id"], revisado=True)
    _actuar(pk, "aprobar")
    if estado == "desactivado":
        _actuar(pk, "desactivar")
    if publicacion == "cambios_pendientes":
        _guardar(pk, {**_detalle(pk)["borrador"], "puntos": 55})
        _actuar(pk, "enviar")
    return pk


@transaction.atomic
def crear_casos_locales():
    if not settings.DEBUG or settings.ENVIRONMENT != "dev":
        raise RuntimeError("Los cursos ficticios solo se crean en desarrollo local.")

    resultados = []
    for nombre, estado, publicacion in CASOS:
        titulo = f"{PREFIJO} {nombre}"
        existente = (
            CursoFlujo.objects.filter(borrador__titulo=titulo)
            .values_list("curso_id", flat=True)
            .first()
        )
        pk = existente or _preparar(titulo, estado, publicacion)
        detalle = _detalle(pk)
        if existente is None and (detalle["estado"], detalle["estado_publicacion"]) != (
            estado,
            publicacion,
        ):
            raise RuntimeError(f"Estado inesperado en el caso {nombre}.")
        resultados.append(
            {
                "id": pk,
                "caso": nombre,
                "estado": detalle["estado"],
                "publicacion": detalle["estado_publicacion"],
                "creado": existente is None,
            }
        )
    return resultados
