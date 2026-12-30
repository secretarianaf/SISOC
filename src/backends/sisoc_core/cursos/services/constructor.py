import re
from io import BytesIO
from math import ceil
from unicodedata import combining, normalize

from django.db.models import (
    Case,
    CharField,
    F,
    OuterRef,
    Subquery,
    TextChoices,
    Value,
    When,
)
from django.db.models.functions import Coalesce
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.exceptions import APIException, ValidationError

from ..forms import CursoPASForm, MaterialForm, PreguntaForm, lineas
from ..models import Curso, CursoAdjunto, CursoCambio, CursoFlujo, CursoPDF
from . import cambiar_estado_curso, publicar_curso, registrar_cambio

Estado = CursoFlujo.Estado
DESACTIVADO = "desactivado"
ESTADOS_CONSTRUCTOR = (*Estado.choices, (DESACTIVADO, "Desactivado"))
EDITABLES = (Estado.BORRADOR, Estado.CON_CAMBIOS, Estado.APROBADO)
PAS = Curso.Programa.PAS


class EstadoPublicacion(TextChoices):
    SIN_PUBLICAR = "sin_publicar", "Sin publicar"
    CAMBIOS_PENDIENTES = "cambios_pendientes", "Publicado con cambios pendientes"
    PUBLICADO = "publicado", "Publicado"


class CursoDesactualizado(APIException):
    status_code = 409
    default_detail = "El curso cambió en otra sesión. Recargá la página para continuar."


def cursos_constructor():
    return (
        Curso.objects.filter(programa=PAS)
        .select_related("flujo")
        .annotate(
            estado_flujo=Coalesce(
                "flujo__estado",
                Case(
                    When(
                        publicado__isnull=False,
                        actualizado__lte=F("publicado"),
                        then=Value(Estado.APROBADO),
                    ),
                    default=Value(Estado.BORRADOR),
                    output_field=CharField(),
                ),
            ),
            fecha_constructor=Coalesce("flujo__actualizado", "actualizado"),
            ocultado_en=Subquery(
                CursoCambio.objects.filter(
                    curso_id=OuterRef("pk"), accion=CursoCambio.Accion.DESACTIVACION
                ).values("fecha")[:1]
            ),
        )
        .annotate(
            estado_constructor=Case(
                When(
                    estado_flujo__in=(Estado.PENDIENTE, Estado.CON_CAMBIOS),
                    then=F("estado_flujo"),
                ),
                When(activo=False, publicado__isnull=False, then=Value(DESACTIVADO)),
                default=F("estado_flujo"),
            ),
            estado_publicacion=Case(
                When(
                    publicado__isnull=True, then=Value(EstadoPublicacion.SIN_PUBLICAR)
                ),
                When(activo=False, then=Value(EstadoPublicacion.SIN_PUBLICAR)),
                When(
                    estado_flujo=Estado.APROBADO,
                    then=Value(EstadoPublicacion.PUBLICADO),
                ),
                default=Value(EstadoPublicacion.CAMBIOS_PENDIENTES),
            ),
        )
    )


def borrador_virtual(curso):
    archivos = (
        {
            str(pk): nombre
            for pk, nombre in curso.archivos_pdf.values_list("material_id", "nombre")
        }
        if curso.pk
        else {}
    )
    modulos = []
    for material in curso.materiales:
        clave = material["id"]
        archivo = None
        if material.get("pdf_adjunto") and clave in archivos:
            archivo = archivo_ref(curso.pk, clave, archivos[clave])
        modulos.append(
            {
                "id": clave,
                "titulo": material["titulo"],
                "subtitulo": "",
                "descripcion": material["descripcion"],
                "tipo": material["tipo"],
                "url": material["url"] or "",
                "archivo": archivo,
            }
        )
    return {
        "categoria": "",
        "destino_volver": "",
        "nombre_interno": "",
        "prefijo_constancia": "",
        "titulo": curso.titulo,
        "descripcion": curso.descripcion,
        "imagen_portada": None,
        "presentacion": curso.presentacion,
        "objetivos": lineas(curso.objetivos),
        "recorrido": lineas(curso.recorrido),
        "mapa_recorrido_pdf": None,
        "modulos": modulos,
        "video_integrador": curso.video_integrador,
        "minimo_aciertos": curso.minimo_aciertos,
        "preguntas": curso.preguntas,
        "encuesta_cierre": {"titulo": "", "bajada": "", "preguntas": []},
        "constancia": {"condicion": "evaluacion", "texto": ""},
        "nota_aprobacion": "",
    }


def borrador_pas(curso):
    return {
        **borrador_virtual(curso),
        "tipo_curso": PAS,
        "categoria": PAS.label,
        "puntos": curso.puntos,
    }


def _borrador_curso(curso, flujo):
    return _normalizar_borrador(curso, flujo.borrador if flujo else borrador_pas(curso))


def borrador_publicado(curso):
    """Reconstruye el contenido editable desde la publicación vigente."""
    base = borrador_pas(curso)
    contenido = curso.publicacion
    for campo in base.keys() & contenido.keys():
        base[campo] = contenido[campo]
    base["video_integrador"] = base["video_integrador"] or ""
    if "evaluacion" in contenido:
        base["preguntas"] = [
            {**pregunta, "correctas": pregunta.get("correctas") or []}
            for pregunta in contenido["evaluacion"]["preguntas"]
        ]
        minimo = contenido["evaluacion"].get("minimo_aciertos")
        if curso.minimo_aciertos is not None or minimo != ceil(
            len(base["preguntas"]) * 0.6
        ):
            base["minimo_aciertos"] = minimo or None
    if "modulos" not in contenido and "materiales" in contenido:
        anteriores = {m["id"]: m for m in base["modulos"]}
        base["modulos"] = [
            {
                "id": m["id"],
                "titulo": m["titulo"],
                "subtitulo": "",
                "descripcion": m["descripcion"],
                "tipo": m["tipo"],
                "url": m["url"] or "",
                "archivo": (
                    anteriores.get(m["id"], {}).get("archivo")
                    if m.get("pdf_adjunto")
                    else None
                ),
            }
            for m in contenido["materiales"]
        ]
    for campo in ("imagen_portada", "mapa_recorrido_pdf"):
        ref = base[campo]
        if ref:
            base[campo] = archivo_ref(curso.pk, ref["id"], ref["nombre"])
    base["modulos"] = [
        {
            **m,
            "url": m["url"] or "",
            "archivo": (
                archivo_ref(curso.pk, m["archivo"]["id"], m["archivo"]["nombre"])
                if m["archivo"]
                else None
            ),
        }
        for m in base["modulos"]
    ]
    return _normalizar_borrador(curso, base)


CAMPOS_PASOS = {
    "tipo": ("tipo_curso", "categoria", "nombre_interno", "prefijo_constancia"),
    "portada": ("titulo", "descripcion", "imagen_portada", "puntos"),
    "inicio": ("presentacion", "objetivos", "recorrido", "mapa_recorrido_pdf"),
    "modulos": ("modulos", "video_integrador"),
    "evaluacion": ("preguntas", "minimo_aciertos"),
    "cierre": ("encuesta_cierre", "constancia"),
}
ETIQUETAS_CAMPOS = {
    "tipo_curso": "Tipo de curso",
    "categoria": "Categoría",
    "nombre_interno": "Nombre interno",
    "prefijo_constancia": "Prefijo de constancia",
    "titulo": "Título",
    "descripcion": "Bajada",
    "imagen_portada": "Imagen de portada",
    "puntos": "Puntaje",
    "presentacion": "Presentación",
    "objetivos": "Objetivos",
    "recorrido": "Recorrido",
    "mapa_recorrido_pdf": "Mapa del recorrido",
    "modulos": "Módulos",
    "video_integrador": "Video integrador",
    "preguntas": "Preguntas",
    "minimo_aciertos": "Mínimo de aciertos",
    "encuesta_cierre": "Encuesta",
    "constancia": "Constancia",
}


def comparar_publicacion(anterior, borrador, pasos, momentos):
    for paso in pasos:
        cambios = (
            []
            if anterior is None
            else [
                campo
                for campo in CAMPOS_PASOS[paso["id"]]
                if anterior.get(campo) != borrador.get(campo)
            ]
        )
        paso["modificado"] = None if anterior is None else bool(cambios)
        if cambios and paso["completo"]:
            paso["detalle"] = "Cambios: " + ", ".join(
                ETIQUETAS_CAMPOS[campo] for campo in cambios
            )
    campos_momentos = {
        "inicio": CAMPOS_PASOS["inicio"],
        "evaluacion": CAMPOS_PASOS["evaluacion"],
        "video_integrador": ("video_integrador",),
        "encuesta": ("encuesta_cierre",),
        "constancia": ("constancia",),
    }
    for momento in momentos:
        clave = momento["id"]
        if anterior is None:
            momento["modificado"] = None
        elif clave in campos_momentos:
            momento["modificado"] = any(
                anterior[c] != borrador[c] for c in campos_momentos[clave]
            )
        else:

            def modulo(datos, identificador):
                return next(
                    (
                        (i, m)
                        for i, m in enumerate(datos["modulos"])
                        if m["id"] == identificador
                    ),
                    None,
                )

            momento["modificado"] = modulo(anterior, clave) != modulo(borrador, clave)
    paso_modulos = next(p for p in pasos if p["id"] == "modulos")
    if paso_modulos["modificado"] and paso_modulos["completo"]:
        paso_modulos["detalle"] = "Cambios: " + ", ".join(
            m["titulo"] for m in momentos if m["paso"] == 4 and m["modificado"]
        )


def _normalizar_borrador(curso, borrador):
    nombre = "".join(
        c for c in normalize("NFD", borrador["nombre_interno"]) if not combining(c)
    )
    return {
        **borrador,
        "categoria": Curso.Programa(curso.programa).label,
        "nombre_interno": re.sub(r"\s+", "-", nombre),
        "preguntas": [
            {
                **p,
                "tipo": p.get(
                    "tipo", "multiple" if len(p["correctas"]) > 1 else "simple"
                ),
            }
            for p in borrador["preguntas"]
        ],
    }


def archivo_ref(curso_id, archivo_id, nombre, *, publicado=False):
    ruta = "cursos_api_adjunto_publicado" if publicado else "cursos_constructor_adjunto"
    return {
        "id": str(archivo_id),
        "nombre": nombre,
        "url": reverse(ruta, args=(curso_id, archivo_id)),
    }


def archivos_del_borrador(borrador):
    return [
        borrador["imagen_portada"],
        borrador["mapa_recorrido_pdf"],
        *(modulo["archivo"] for modulo in borrador["modulos"]),
    ]


def validar_referencias(curso, borrador):
    ids = [ref["id"] for ref in archivos_del_borrador(borrador) if ref]
    adjuntos = {
        str(pk): (nombre, tipo)
        for pk, nombre, tipo in curso.adjuntos_v2.filter(pk__in=ids).values_list(
            "pk", "nombre", "tipo"
        )
    }
    pdfs = {
        str(pk): (nombre, "application/pdf")
        for pk, nombre in curso.archivos_pdf.filter(material_id__in=ids).values_list(
            "material_id", "nombre"
        )
    }
    portada = borrador["imagen_portada"]
    mapa = borrador["mapa_recorrido_pdf"]
    for ref, fuente, tipos in (
        (portada, adjuntos, ("image/png", "image/jpeg")),
        (mapa, adjuntos, ("application/pdf",)),
        *(
            (modulo["archivo"], {**pdfs, **adjuntos}, ("application/pdf",))
            for modulo in borrador["modulos"]
        ),
    ):
        if ref is None:
            continue
        datos = fuente.get(ref["id"])
        if datos is None or datos[1] not in tipos:
            raise ValidationError(
                {"detail": "El archivo no corresponde a este curso o campo."}
            )
        ref.update(archivo_ref(curso.pk, ref["id"], datos[0]))
    for filas in (
        borrador["modulos"],
        borrador["preguntas"],
        borrador["encuesta_cierre"]["preguntas"],
    ):
        if len({fila["id"] for fila in filas}) != len(filas):
            raise ValidationError(
                {"detail": "Hay elementos con identificadores duplicados."}
            )


def fila_curso(curso):
    flujo = getattr(curso, "flujo", None)
    borrador = flujo.borrador if flujo else None
    return {
        "id": curso.pk,
        "titulo": (
            (borrador["titulo"] or borrador["nombre_interno"])
            if borrador
            else curso.titulo
        ),
        "tipo_curso": curso.programa,
        "estado": curso.estado_constructor,
        "estado_flujo": curso.estado_flujo,
        "estado_publicacion": curso.estado_publicacion,
        "revision": _revision_curso(curso, flujo),
        "modulos_total": len(borrador["modulos"] if borrador else curso.materiales),
        "actualizado": flujo.actualizado if flujo else curso.actualizado,
        "enviado": flujo.enviado if flujo else None,
        "activo": bool(curso.activo and curso.publicado),
        "tiene_publicacion": bool(curso.publicado),
        "publicado_en": curso.publicado,
        "ocultado_en": curso.ocultado_en if not curso.activo else None,
    }


def _formulario_base(curso, borrador):
    datos = {
        **borrador,
        "objetivos": "\n".join(lineas("\n".join(borrador["objetivos"]))),
        "recorrido": "\n".join(borrador["recorrido"]),
    }
    # ModelForm modifica la instancia al validar. La revisión usa una instancia
    # nueva y guarda la real únicamente durante la publicación.
    return CursoPASForm(datos, instance=Curso(programa=curso.programa))


def _formulario_material(modulo):
    return MaterialForm(
        {
            **modulo,
            "url": (
                "" if modulo["archivo"] and modulo["tipo"] == "pdf" else modulo["url"]
            ),
        },
        pdfs_existentes={modulo["id"]} if modulo["archivo"] else (),
    )


def _formulario_pregunta(pregunta):
    return PreguntaForm(
        {
            **pregunta,
            "opciones": "\n".join(pregunta["opciones"]),
            "correctas": ", ".join(map(str, pregunta["correctas"])),
        }
    )


def _pregunta_completa(pregunta):
    cantidad = len(pregunta["correctas"])
    tipo_valido = cantidad == 1 or (cantidad > 1 and pregunta["tipo"] == "multiple")
    return (
        tipo_valido
        and all(pregunta["opciones"])
        and _formulario_pregunta(pregunta).is_valid()
    )


def _opciones_encuesta(pregunta):
    if pregunta["tipo"] not in ("seleccion", "seleccion_multiple"):
        return []
    return list(dict.fromkeys(filter(None, map(str.strip, pregunta["opciones"]))))


def pasos_curso(curso, borrador):
    base = _formulario_base(curso, borrador)
    base.is_valid()
    encuesta = borrador["encuesta_cierre"]
    cantidad = len(borrador["preguntas"])
    minimo = borrador["minimo_aciertos"]
    definiciones = (
        (
            "tipo",
            "Curso PAS · Datos internos",
            (
                "Completá los datos internos."
                if not all(
                    borrador[k]
                    for k in (
                        "nombre_interno",
                        "prefijo_constancia",
                    )
                )
                else ""
            ),
        ),
        (
            "portada",
            "Título, bajada, imagen y puntos",
            (
                "Completá título, bajada, imagen y puntos."
                if {"titulo", "descripcion", "puntos"} & base.errors.keys()
                or not borrador["imagen_portada"]
                else ""
            ),
        ),
        (
            "inicio",
            "Presentación, objetivos y mapa del recorrido",
            (
                "Completá la presentación, al menos un objetivo y el mapa."
                if {"presentacion", "objetivos"} & base.errors.keys()
                or not borrador["mapa_recorrido_pdf"]
                else ""
            ),
        ),
        (
            "modulos",
            f"{len(borrador['modulos'])} módulos",
            (
                "Agregá al menos un módulo y revisá los recursos y enlaces."
                if not borrador["modulos"]
                or "video_integrador" in base.errors
                or not all(
                    _formulario_material(m).is_valid() for m in borrador["modulos"]
                )
                else ""
            ),
        ),
        (
            "evaluacion",
            f"{cantidad} preguntas",
            (
                "Revisá las preguntas, las opciones y el mínimo de aciertos."
                if not cantidad
                or (minimo is not None and minimo > cantidad)
                or not all(_pregunta_completa(p) for p in borrador["preguntas"])
                else ""
            ),
        ),
        (
            "cierre",
            "Encuesta de cierre y constancia de participación",
            (
                "Completá la encuesta y el texto de la constancia."
                if not encuesta["titulo"]
                or not encuesta["preguntas"]
                or not borrador["constancia"]["texto"]
                or not all(
                    p["enunciado"]
                    and (
                        p["tipo"] not in ("seleccion", "seleccion_multiple")
                        or len(_opciones_encuesta(p)) >= 2
                    )
                    for p in encuesta["preguntas"]
                )
                else ""
            ),
        ),
    )
    return [
        {"id": k, "detalle": error or detalle, "completo": not error}
        for k, detalle, error in definiciones
    ]


def momentos_curso(borrador, revisiones, anterior=None):
    ids_modulos = {m["id"] for m in borrador["modulos"]}
    retirados = [
        (m["id"], 4, m["titulo"] or "Módulo eliminado")
        for m in (anterior or {}).get("modulos", [])
        if m["id"] not in ids_modulos
    ]
    if anterior and anterior["video_integrador"] and not borrador["video_integrador"]:
        retirados.append(("video_integrador", 4, "Video integrador"))
    momentos = [
        ("inicio", 3, "Inicio del recorrido"),
        *(
            (m["id"], 4, m["titulo"] or f"Módulo {i}")
            for i, m in enumerate(borrador["modulos"], 1)
        ),
        *retirados,
        *(
            (("video_integrador", 4, "Video integrador"),)
            if borrador["video_integrador"]
            else ()
        ),
        ("evaluacion", 5, "Evaluación integradora"),
        ("encuesta", 6, "Encuesta de cierre"),
        ("constancia", 6, "Constancia de participación"),
    ]
    actuales = {clave for clave, _, _ in momentos}
    momentos.extend(
        (clave, revision["paso"], revision["titulo"])
        for clave, revision in revisiones.items()
        if clave not in actuales and revision["comentario"] and not revision["resuelto"]
    )
    return [
        {
            "id": clave,
            "paso": paso,
            "titulo": titulo,
            "revisado": False,
            "comentario": "",
            "resuelto": False,
            **revisiones.get(clave, {}),
        }
        for clave, paso, titulo in momentos
    ]


def detalle_curso(curso):
    flujo = getattr(curso, "flujo", None)
    borrador = _borrador_curso(curso, flujo)
    pasos = pasos_curso(curso, borrador)
    anterior = borrador_publicado(curso) if curso.publicado else None
    momentos = momentos_curso(borrador, flujo.revisiones if flujo else {}, anterior)
    comparar_publicacion(anterior, borrador, pasos, momentos)
    return {
        **fila_curso(curso),
        "borrador": borrador,
        "publicacion_anterior": anterior,
        "pasos": pasos,
        "momentos": momentos,
        "devolucion": flujo.devolucion if flujo else "",
    }


def _revision_curso(curso, flujo):
    return flujo.revision if flujo else int(curso.actualizado.timestamp() * 1_000_000)


def comprobar_revision(curso, flujo, version):
    if version != _revision_curso(curso, flujo):
        raise CursoDesactualizado()


def guardar_constructor(curso, borrador, version, usuario):
    flujo = getattr(curso, "flujo", None)
    comprobar_revision(curso, flujo, version)
    if flujo and flujo.estado not in EDITABLES:
        raise ValidationError({"detail": "El curso está en revisión."})
    anterior = _borrador_curso(curso, flujo)
    borrador = _normalizar_borrador(
        curso, {**borrador, "destino_volver": anterior["destino_volver"]}
    )
    validar_referencias(curso, borrador)
    if flujo and anterior == borrador:
        return
    if flujo is None:
        CursoFlujo.objects.create(curso=curso, borrador=borrador)
    else:
        flujo.borrador = borrador
        if flujo.estado == Estado.APROBADO:
            flujo.estado = Estado.BORRADOR
            flujo.revisiones = {}
            flujo.enviado = None
            flujo.devolucion = ""
        flujo.revision += 1
        flujo.save()
    registrar_cambio(
        curso,
        usuario,
        CursoCambio.Accion.EDICION,
        (campo for campo, valor in borrador.items() if anterior.get(campo) != valor),
    )


def crear_constructor(usuario):
    curso = Curso.objects.create(programa=PAS, puntos=0, activo=False)
    borrador = {**borrador_pas(curso), "puntos": None}
    CursoFlujo.objects.create(curso=curso, borrador=borrador)
    registrar_cambio(curso, usuario, CursoCambio.Accion.CREACION)
    return curso


def guardar_adjunto(curso, archivo, clase):
    flujo = getattr(curso, "flujo", None)
    if flujo and flujo.estado not in EDITABLES:
        raise ValidationError({"detail": "El curso está en revisión."})
    if archivo.size > 5 * 1024 * 1024:
        raise ValidationError({"archivo": ["El archivo no puede superar los 5 MB."]})
    datos = archivo.read()
    if clase == "portada":
        try:
            with Image.open(BytesIO(datos), formats=("JPEG", "PNG")) as imagen:
                if imagen.width * imagen.height > 20_000_000:
                    raise ValueError("Dimensiones de imagen demasiado grandes")
                tipo = Image.MIME[imagen.format]
                imagen.verify()
        except (OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
            raise ValidationError(
                {"archivo": ["Seleccioná una imagen JPEG o PNG válida."]}
            ) from exc
    else:
        if not archivo.name.lower().endswith(".pdf") or not datos.startswith(b"%PDF-"):
            raise ValidationError({"archivo": ["Seleccioná un archivo PDF válido."]})
        tipo = "application/pdf"
    adjunto = CursoAdjunto.objects.create(
        curso=curso, nombre=archivo.name[:255], tipo=tipo, contenido=datos
    )
    return archivo_ref(curso.pk, adjunto.pk, adjunto.nombre)


def _publicar_constructor(curso, borrador, usuario):
    base = _formulario_base(curso, borrador)
    base.is_valid()
    for campo, valor in base.cleaned_data.items():
        setattr(curso, campo, valor)
    curso.preguntas = []
    for pregunta in borrador["preguntas"]:
        form = _formulario_pregunta(pregunta)
        form.is_valid()
        curso.preguntas.append(
            {**form.cleaned_data, "id": pregunta["id"], "tipo": pregunta["tipo"]}
        )
    materiales, modulos = _preparar_materiales_publicados(curso, borrador["modulos"])
    curso.materiales = materiales
    if not curso.publicado:
        curso.activo = True
    curso.save()
    campos_publicados = (
        "tipo_curso",
        "categoria",
        "destino_volver",
        "nombre_interno",
        "prefijo_constancia",
        "encuesta_cierre",
        "constancia",
    )
    encuesta = borrador["encuesta_cierre"]
    adicional = {
        **{campo: borrador[campo] for campo in campos_publicados},
        "encuesta_cierre": {
            **encuesta,
            "preguntas": [
                {**p, "opciones": _opciones_encuesta(p)} for p in encuesta["preguntas"]
            ],
        },
        "imagen_portada": _publicar_ref(curso, borrador["imagen_portada"]),
        "mapa_recorrido_pdf": _publicar_ref(curso, borrador["mapa_recorrido_pdf"]),
        "modulos": modulos,
    }
    publicar_curso(curso, usuario, contenido_adicional=adicional)


def _preparar_materiales_publicados(curso, modulos_borrador):
    materiales = []
    modulos = []
    _fijar_pdfs_anteriores(curso, modulos_borrador)
    for modulo in modulos_borrador:
        form = _formulario_material(modulo)
        form.is_valid()
        datos = form.cleaned_data
        clave = modulo["id"]
        materiales.append(
            {
                "id": clave,
                "titulo": datos["titulo"],
                "tipo": datos["tipo"],
                "descripcion": datos["descripcion"],
                "url": datos["url"],
                "pdf_adjunto": bool(modulo["archivo"] and datos["tipo"] == "pdf"),
            }
        )
        modulos.append(
            {
                **modulo,
                "url": datos["url"] or None,
                "archivo": (
                    _publicar_ref(curso, modulo["archivo"])
                    if datos["tipo"] == "pdf"
                    else None
                ),
            }
        )
        if materiales[-1]["pdf_adjunto"]:
            archivo = curso.adjuntos_v2.get(pk=modulo["archivo"]["id"])
            CursoPDF.objects.update_or_create(
                curso=curso,
                material_id=clave,
                defaults={"nombre": archivo.nombre, "contenido": archivo.contenido},
            )
    return materiales, modulos


def _fijar_pdfs_anteriores(curso, modulos):
    """Conserva la versión del PDF que se revisó, incluso tras cambiar un módulo."""
    referencias = [m["archivo"] for m in modulos if m["tipo"] == "pdf" and m["archivo"]]
    existentes = {
        str(pk)
        for pk in curso.adjuntos_v2.filter(
            pk__in=[ref["id"] for ref in referencias]
        ).values_list("pk", flat=True)
    }
    copias = {}
    for ref in referencias:
        clave = ref["id"]
        if clave in existentes:
            continue
        if clave not in copias:
            anterior = curso.archivos_pdf.get(material_id=clave)
            adjunto = CursoAdjunto.objects.create(
                curso=curso,
                nombre=anterior.nombre,
                tipo="application/pdf",
                contenido=anterior.contenido,
            )
            copias[clave] = archivo_ref(curso.pk, adjunto.pk, adjunto.nombre)
        ref.update(copias[clave])


def _publicar_ref(curso, ref):
    return (
        archivo_ref(curso.pk, ref["id"], ref["nombre"], publicado=True) if ref else None
    )


def actuar_constructor(curso, datos, usuario):
    flujo = getattr(curso, "flujo", None)
    comprobar_revision(curso, flujo, datos["revision"])
    accion = datos["accion"]
    if accion in ("desactivar", "ocultar", "mostrar"):
        _visibilidad_constructor(curso, flujo, usuario, accion == "mostrar")
        return
    if accion == "descartar":
        _descartar_constructor(curso, flujo, usuario)
        return
    if not flujo:
        raise ValidationError({"detail": "Guardá el borrador antes de enviarlo."})
    borrador = _borrador_curso(curso, flujo)
    anterior = borrador_publicado(curso) if curso.publicado else None
    momentos = {
        m["id"]: m for m in momentos_curso(borrador, flujo.revisiones, anterior)
    }
    clave = datos.get("momento")
    comentario = datos.get("comentario", "")
    abiertos = [
        r for r in flujo.revisiones.values() if r["comentario"] and not r["resuelto"]
    ]
    puede_resolver = flujo.estado == Estado.CON_CAMBIOS or (
        flujo.estado == Estado.BORRADOR and curso.publicado and not curso.activo
    )
    if accion == "enviar" and flujo.estado in (Estado.BORRADOR, Estado.CON_CAMBIOS):
        if abiertos or not all(p["completo"] for p in pasos_curso(curso, borrador)):
            raise ValidationError(
                {
                    "detail": "Completá la revisión y resolvé los comentarios antes de enviar."
                }
            )
        flujo.estado = Estado.PENDIENTE
        flujo.enviado = timezone.now()
        flujo.revisiones = {}
        flujo.devolucion = ""
        registrar_cambio(curso, usuario, CursoCambio.Accion.ENVIO)
    elif accion == "revisar" and flujo.estado == Estado.PENDIENTE and clave in momentos:
        flujo.revisiones[clave] = {
            "revisado": datos.get("revisado", False) and not comentario,
            "comentario": comentario,
            "resuelto": False,
            "titulo": momentos[clave]["titulo"],
            "paso": momentos[clave]["paso"],
        }
    elif accion == "pedir_cambios" and flujo.estado == Estado.PENDIENTE and abiertos:
        flujo.estado = Estado.CON_CAMBIOS
        flujo.devolucion = comentario
        registrar_cambio(curso, usuario, CursoCambio.Accion.DEVOLUCION)
    elif accion == "resolver" and puede_resolver and clave in flujo.revisiones:
        revision = flujo.revisiones[clave]
        if not revision["comentario"]:
            raise ValidationError(
                {"detail": "El momento no tiene un comentario pendiente."}
            )
        revision["resuelto"] = True
    elif (
        accion == "aprobar"
        and flujo.estado == Estado.PENDIENTE
        and not abiertos
        and all(momento["revisado"] for momento in momentos.values())
    ):
        if not all(p["completo"] for p in pasos_curso(curso, borrador)):
            raise ValidationError({"detail": "El curso tiene datos incompletos."})
        _publicar_constructor(curso, borrador, usuario)
        borrador = {
            **borrador_publicado(curso),
            "nota_aprobacion": borrador["nota_aprobacion"],
        }
        flujo.estado = Estado.APROBADO
    else:
        raise ValidationError(
            {"detail": "La acción no está disponible para este curso."}
        )
    flujo.revision += 1
    flujo.borrador = borrador
    flujo.save()


def _descartar_constructor(curso, flujo, usuario):
    if not curso.publicado or not flujo or flujo.estado == Estado.APROBADO:
        raise ValidationError({"detail": "No hay una versión nueva para descartar."})
    flujo.borrador = borrador_publicado(curso)
    flujo.estado = Estado.APROBADO
    flujo.revisiones = {}
    flujo.devolucion = ""
    flujo.enviado = None
    flujo.revision += 1
    flujo.save()
    registrar_cambio(
        curso, usuario, CursoCambio.Accion.EDICION, ("Descartó la versión nueva",)
    )


def _visibilidad_constructor(curso, flujo, usuario, activo):
    if not curso.publicado or curso.activo == activo:
        raise ValidationError(
            {"detail": "La visibilidad solicitada no está disponible."}
        )
    cambiar_estado_curso(curso, usuario, activo)
    if flujo is None:
        tiene_cambios = curso.cambios_pendientes
        CursoFlujo.objects.create(
            curso=curso,
            borrador=(
                _borrador_curso(curso, None)
                if tiene_cambios
                else borrador_publicado(curso)
            ),
            estado=Estado.BORRADOR if tiene_cambios else Estado.APROBADO,
        )
        return
    flujo.revision += 1
    flujo.save()
