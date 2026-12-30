from uuid import uuid4

from django.db import models


class Curso(models.Model):
    class Programa(models.TextChoices):
        PAS = "pas", "PAS"

    programa = models.CharField(max_length=30, choices=Programa.choices)
    titulo = models.CharField("título", max_length=200)
    descripcion = models.TextField("descripción breve")
    presentacion = models.TextField("presentación")
    objetivos = models.TextField()
    recorrido = models.TextField("mapa del curso", blank=True)
    materiales = models.JSONField(default=list, blank=True)
    video_integrador = models.URLField(max_length=500, blank=True)
    preguntas = models.JSONField(default=list, blank=True)
    minimo_aciertos = models.PositiveSmallIntegerField(
        "mínimo de respuestas correctas", blank=True, null=True
    )
    puntos = models.PositiveIntegerField(
        "valor del curso (puntos)", blank=True, null=True
    )
    actualizado = models.DateTimeField(auto_now=True)
    activo = models.BooleanField(default=True)
    publicado = models.DateTimeField(null=True, editable=False)
    publicacion = models.JSONField(default=dict, editable=False)

    class Meta:
        ordering = ["titulo", "pk"]
        default_permissions = ("view", "add", "change")
        permissions = (("aprobar_curso", "Puede revisar y aprobar cursos"),)
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(programa="pas", puntos__isnull=False)
                    | (~models.Q(programa="pas") & models.Q(puntos__isnull=True))
                ),
                name="cursos_puntos_segun_programa",
            ),
        ]

    @property
    def cambios_pendientes(self):
        return self.publicado is not None and self.actualizado > self.publicado

    @property
    def estado(self):
        if not self.activo:
            return "Inactivo"
        if not self.publicado:
            return "Borrador"
        if self.cambios_pendientes:
            return "Cambios pendientes"
        return "Publicado"

    def __str__(self):
        return self.titulo


class CursoPDF(models.Model):
    curso = models.ForeignKey(
        Curso, on_delete=models.CASCADE, related_name="archivos_pdf"
    )
    material_id = models.UUIDField()
    nombre = models.CharField(max_length=255)
    contenido = models.BinaryField(editable=False)

    class Meta:
        default_permissions = ()
        constraints = [
            models.UniqueConstraint(
                fields=("curso", "material_id"), name="cursos_pdf_por_material"
            ),
        ]


class CursoCambio(models.Model):
    class Accion(models.TextChoices):
        CREACION = "creacion", "Creó el borrador"
        EDICION = "edicion", "Editó el curso"
        PUBLICACION = "publicacion", "Publicó el curso"
        ENVIO = "envio", "Envió a aprobación"
        DEVOLUCION = "devolucion", "Pidió cambios"
        DESACTIVACION = "desactivacion", "Desactivó el curso"
        REACTIVACION = "reactivacion", "Reactivó el curso"

    curso = models.ForeignKey(Curso, on_delete=models.CASCADE, related_name="historial")
    usuario = models.CharField(max_length=150)
    accion = models.CharField(max_length=20, choices=Accion.choices)
    campos = models.JSONField(default=list, blank=True)
    fecha = models.DateTimeField(auto_now_add=True)

    class Meta:
        default_permissions = ()
        ordering = ["-fecha", "-pk"]


class CursoFlujo(models.Model):
    class Estado(models.TextChoices):
        BORRADOR = "borrador", "Borrador"
        PENDIENTE = "pendiente", "Pendiente de aprobación"
        CON_CAMBIOS = "con_cambios", "Con cambios"
        APROBADO = "aprobado", "Aprobado"

    curso = models.OneToOneField(Curso, on_delete=models.CASCADE, related_name="flujo")
    estado = models.CharField(
        max_length=16, choices=Estado.choices, default=Estado.BORRADOR
    )
    borrador = models.JSONField(default=dict)
    revision = models.PositiveIntegerField(default=1)
    actualizado = models.DateTimeField(auto_now=True)
    enviado = models.DateTimeField(null=True)
    revisiones = models.JSONField(default=dict)
    devolucion = models.TextField(blank=True)

    class Meta:
        default_permissions = ()


class CursoAdjunto(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid4, editable=False)
    curso = models.ForeignKey(
        Curso, on_delete=models.CASCADE, related_name="adjuntos_v2"
    )
    nombre = models.CharField(max_length=255)
    tipo = models.CharField(max_length=32)
    contenido = models.BinaryField(editable=False)

    class Meta:
        default_permissions = ()
