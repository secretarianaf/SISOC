from math import ceil
from uuid import uuid4

from django.db import transaction
from django.utils import timezone

from ..forms import CursoForm, CursoPASForm, MaterialesFormSet, PreguntasFormSet, lineas
from ..models import Curso, CursoCambio, CursoPDF


def formularios_curso(curso, datos=None, archivos=None):
    clase_formulario = (
        CursoPASForm if curso.programa == Curso.Programa.PAS else CursoForm
    )
    preguntas = [
        {
            **pregunta,
            "opciones": "\n".join(pregunta["opciones"]),
            "correctas": ", ".join(map(str, pregunta["correctas"])),
        }
        for pregunta in curso.preguntas
    ]
    formularios = {
        "form": clase_formulario(datos, instance=curso),
        "materiales": MaterialesFormSet(
            datos,
            archivos,
            initial=curso.materiales,
            prefix="material",
            form_kwargs={
                "pdfs_existentes": {
                    fila["id"] for fila in curso.materiales if fila.get("pdf_adjunto")
                },
            },
        ),
        "preguntas": PreguntasFormSet(datos, initial=preguntas, prefix="pregunta"),
    }
    if curso.pk:
        formularios["materiales"].extra = 0
        formularios["preguntas"].extra = 0
    return formularios


def _serializar_filas(formset, filas_actuales):
    ids_disponibles = {fila["id"] for fila in filas_actuales}
    filas = []
    for form in formset.ordered_forms:
        fila = form.cleaned_data.copy()
        fila.pop("DELETE")
        fila.pop("ORDER")
        clave = str(fila.pop("id"))
        if clave in ids_disponibles:
            ids_disponibles.remove(clave)
        else:
            clave = str(uuid4())
        filas.append({"id": clave, **fila})
    return filas


def _preparar_materiales(formset, anteriores):
    pdfs_existentes = {fila["id"] for fila in anteriores if fila.get("pdf_adjunto")}
    materiales = _serializar_filas(formset, anteriores)
    adjuntos_nuevos = []
    ids_adjuntos = []
    for material in materiales:
        archivo = material.pop("archivo_pdf")
        conservar = (
            material["id"] in pdfs_existentes
            and material["tipo"] == "pdf"
            and not material["url"]
        )
        if archivo or conservar:
            material["pdf_adjunto"] = True
            ids_adjuntos.append(material["id"])
        if archivo:
            adjuntos_nuevos.append((material["id"], archivo))
    return materiales, adjuntos_nuevos, ids_adjuntos


@transaction.atomic
def guardar_borrador(formularios, usuario):
    form = formularios["form"]
    preguntas = formularios["preguntas"]
    materiales = formularios["materiales"]
    if not all([form.is_valid(), materiales.is_valid(), preguntas.is_valid()]):
        return None
    minimo = form.cleaned_data["minimo_aciertos"]
    if minimo is not None and not 1 <= minimo <= len(preguntas.ordered_forms):
        form.add_error(
            "minimo_aciertos",
            "El mínimo debe estar entre 1 y la cantidad de preguntas.",
        )
        return None
    curso = form.save(commit=False)
    creacion = curso.pk is None
    materiales_anteriores = curso.materiales
    preguntas_anteriores = curso.preguntas
    curso.materiales, adjuntos_nuevos, ids_adjuntos = _preparar_materiales(
        materiales, materiales_anteriores
    )
    curso.preguntas = _serializar_filas(preguntas, curso.preguntas)
    campos = [form.fields[nombre].label for nombre in form.changed_data]
    if materiales_anteriores != curso.materiales or adjuntos_nuevos:
        campos.append("Materiales")
    if preguntas_anteriores != curso.preguntas:
        campos.append("Preguntas de evaluación")
    if not creacion and not campos:
        return curso
    curso.save()
    for material_id, archivo in adjuntos_nuevos:
        CursoPDF.objects.update_or_create(
            curso=curso,
            material_id=material_id,
            defaults={"nombre": archivo.name, "contenido": archivo.read()},
        )
    curso.archivos_pdf.exclude(material_id__in=ids_adjuntos).delete()
    registrar_cambio(
        curso,
        usuario,
        CursoCambio.Accion.CREACION if creacion else CursoCambio.Accion.EDICION,
        campos,
    )
    return curso


def registrar_cambio(curso, usuario, accion, campos=()):
    CursoCambio.objects.create(
        curso=curso, usuario=usuario.get_username(), accion=accion, campos=list(campos)
    )


def publicar_curso(curso, usuario, *, contenido_adicional=None):
    if contenido_adicional is None and curso.publicado and not curso.cambios_pendientes:
        return
    curso.publicacion = {
        "programa": curso.programa,
        "titulo": curso.titulo,
        "descripcion": curso.descripcion,
        "puntos": curso.puntos,
        "presentacion": curso.presentacion,
        "objetivos": lineas(curso.objetivos),
        "recorrido": lineas(curso.recorrido),
        "video_integrador": curso.video_integrador or None,
        "materiales": [
            {
                "id": fila["id"],
                "titulo": fila["titulo"],
                "tipo": fila["tipo"],
                "descripcion": fila["descripcion"],
                "url": fila["url"] or None,
                "pdf_adjunto": fila.get("pdf_adjunto", False),
            }
            for fila in curso.materiales
        ],
        "evaluacion": {
            "minimo_aciertos": curso.minimo_aciertos
            or ceil(len(curso.preguntas) * 0.6),
            "preguntas": [
                {
                    "id": fila["id"],
                    "enunciado": fila["enunciado"],
                    "opciones": fila["opciones"],
                    "correctas": fila["correctas"],
                    "tipo": fila.get(
                        "tipo", "multiple" if len(fila["correctas"]) > 1 else "simple"
                    ),
                }
                for fila in curso.preguntas
            ],
        },
    }
    if contenido_adicional:
        curso.publicacion.update(contenido_adicional)
    curso.publicado = timezone.now()
    curso.save(update_fields=["publicacion", "publicado"])

    registrar_cambio(curso, usuario, CursoCambio.Accion.PUBLICACION)


def cambiar_estado_curso(curso, usuario, activo):
    if curso.activo == activo:
        return
    curso.activo = activo
    curso.save(update_fields=["activo"])
    accion = (
        CursoCambio.Accion.REACTIVACION if activo else CursoCambio.Accion.DESACTIVACION
    )
    registrar_cambio(curso, usuario, accion)
