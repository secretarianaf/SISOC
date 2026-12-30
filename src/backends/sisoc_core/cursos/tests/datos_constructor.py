"""Datos ficticios compartidos por las pruebas del constructor."""

from io import BytesIO
from uuid import uuid4

from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image


def archivo_de_prueba(clase):
    formato = "PNG" if clase == "portada" else "PDF"
    imagen = Image.new("RGB", (1440, 480), "#045f5b")
    contenido = BytesIO()
    imagen.save(contenido, format=formato)
    extension = formato.lower()
    mime = "image/png" if formato == "PNG" else "application/pdf"
    return SimpleUploadedFile(f"{clase}-prueba.{extension}", contenido.getvalue(), mime)


def completar_borrador(borrador, titulo, portada, mapa, pdf):
    return {
        **borrador,
        "titulo": titulo,
        "nombre_interno": "Curso de prueba",
        "prefijo_constancia": "PRUEBA-PAS",
        "descripcion": "Curso ficticio para verificar el flujo de publicación.",
        "imagen_portada": portada,
        "puntos": 30,
        "presentacion": "Bienvenida al curso de prueba.",
        "objetivos": ["Reconocer un borrador", "Identificar una publicación"],
        "mapa_recorrido_pdf": mapa,
        "modulos": [
            {
                "id": str(uuid4()),
                "titulo": "Guía de prueba",
                "subtitulo": "Lectura",
                "descripcion": "Material ficticio.",
                "tipo": "pdf",
                "url": "",
                "archivo": pdf,
            },
            {
                "id": str(uuid4()),
                "titulo": "Video de prueba",
                "subtitulo": "Recurso por enlace",
                "descripcion": "URL de ejemplo.",
                "tipo": "video",
                "url": "https://example.org/video",
                "archivo": None,
            },
        ],
        "minimo_aciertos": 1,
        "preguntas": [
            {
                "id": str(uuid4()),
                "tipo": "multiple",
                "enunciado": "¿Cuál es el color del curso publicado?",
                "opciones": ["Verde", "Rojo", "Amarillo"],
                "correctas": [1],
            },
        ],
        "encuesta_cierre": {
            "titulo": "Encuesta de prueba",
            "bajada": "Respuestas ficticias.",
            "preguntas": [
                {
                    "id": str(uuid4()),
                    "tipo": "seleccion_multiple",
                    "enunciado": "¿Qué parte te resultó útil?",
                    "opciones": ["Mapa", "Evaluación"],
                },
            ],
        },
        "constancia": {
            "condicion": "evaluacion_y_encuesta",
            "texto": "Constancia ficticia.",
        },
        "nota_aprobacion": "Ejemplo para revisar el flujo de cursos.",
    }
