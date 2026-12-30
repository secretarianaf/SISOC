from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers as s

from .services.constructor import ESTADOS_CONSTRUCTOR, EstadoPublicacion

# Los serializers validan y proyectan el contrato; los services guardan los datos.
# pylint: disable=abstract-method


class ArchivoCursoSerializer(s.Serializer):
    id = s.UUIDField(format="hex_verbose")
    nombre = s.CharField(max_length=255)
    url = s.CharField(read_only=True)


class ModuloCursoSerializer(s.Serializer):
    id = s.UUIDField(format="hex_verbose")
    titulo = s.CharField(max_length=200, allow_blank=True)
    subtitulo = s.CharField(max_length=200, allow_blank=True)
    descripcion = s.CharField(max_length=10000, allow_blank=True)
    tipo = s.ChoiceField(choices=("pdf", "video"))
    # Se admite una URL incompleta durante el autoguardado.
    url = s.CharField(max_length=500, allow_blank=True)
    archivo = ArchivoCursoSerializer(allow_null=True)


class PreguntaCursoSerializer(s.Serializer):
    id = s.UUIDField(format="hex_verbose")
    tipo = s.ChoiceField(choices=("simple", "multiple"), required=False)
    enunciado = s.CharField(max_length=500, allow_blank=True)
    opciones = s.ListField(
        child=s.CharField(max_length=1000, allow_blank=True), max_length=50
    )
    correctas = s.ListField(
        child=s.IntegerField(min_value=1, max_value=50), max_length=50
    )


class PreguntaEncuestaSerializer(s.Serializer):
    id = s.UUIDField(format="hex_verbose")
    enunciado = s.CharField(max_length=500, allow_blank=True)
    tipo = s.ChoiceField(
        choices=("abierta", "escala", "si_no", "seleccion", "seleccion_multiple")
    )
    opciones = s.ListField(
        child=s.CharField(max_length=1000, allow_blank=True), max_length=25
    )


class EncuestaCierreSerializer(s.Serializer):
    titulo = s.CharField(max_length=200, allow_blank=True)
    bajada = s.CharField(max_length=2000, allow_blank=True)
    preguntas = PreguntaEncuestaSerializer(many=True, max_length=100)


class ConstanciaCursoSerializer(s.Serializer):
    condicion = s.ChoiceField(choices=("evaluacion", "evaluacion_y_encuesta"))
    texto = s.CharField(max_length=5000, allow_blank=True)


class BorradorCursoSerializer(s.Serializer):
    tipo_curso = s.ChoiceField(choices=("pas",))
    categoria = s.CharField(read_only=True)
    destino_volver = s.CharField(read_only=True)
    nombre_interno = s.CharField(max_length=200, allow_blank=True)
    prefijo_constancia = s.CharField(max_length=100, allow_blank=True)
    titulo = s.CharField(max_length=200, allow_blank=True)
    descripcion = s.CharField(max_length=10000, allow_blank=True)
    imagen_portada = ArchivoCursoSerializer(allow_null=True)
    puntos = s.IntegerField(min_value=0, max_value=2147483647, allow_null=True)
    presentacion = s.CharField(max_length=30000, allow_blank=True)
    objetivos = s.ListField(
        child=s.CharField(max_length=2000, allow_blank=True), max_length=100
    )
    recorrido = s.ListField(
        child=s.CharField(max_length=2000, allow_blank=True), max_length=100
    )
    mapa_recorrido_pdf = ArchivoCursoSerializer(allow_null=True)
    modulos = ModuloCursoSerializer(many=True, max_length=50)
    video_integrador = s.CharField(max_length=500, allow_blank=True)
    minimo_aciertos = s.IntegerField(min_value=1, max_value=100, allow_null=True)
    preguntas = PreguntaCursoSerializer(many=True, max_length=100)
    encuesta_cierre = EncuestaCierreSerializer()
    constancia = ConstanciaCursoSerializer()
    nota_aprobacion = s.CharField(max_length=5000, allow_blank=True)


class FilaCursoSerializer(s.Serializer):
    id = s.IntegerField()
    titulo = s.CharField()
    tipo_curso = s.ChoiceField(choices=("pas",))
    estado = s.ChoiceField(choices=ESTADOS_CONSTRUCTOR)
    estado_flujo = s.ChoiceField(choices=ESTADOS_CONSTRUCTOR)
    estado_publicacion = s.ChoiceField(choices=EstadoPublicacion.choices)
    revision = s.IntegerField()
    modulos_total = s.IntegerField()
    actualizado = s.DateTimeField()
    enviado = s.DateTimeField(allow_null=True)
    activo = s.BooleanField()
    tiene_publicacion = s.BooleanField()
    publicado_en = s.DateTimeField(allow_null=True)
    ocultado_en = s.DateTimeField(allow_null=True)


class PasoCursoSerializer(s.Serializer):
    id = s.CharField()
    detalle = s.CharField()
    completo = s.BooleanField()
    modificado = s.BooleanField(allow_null=True)


class MomentoCursoSerializer(s.Serializer):
    id = s.CharField()
    paso = s.IntegerField()
    titulo = s.CharField()
    revisado = s.BooleanField()
    comentario = s.CharField(allow_blank=True)
    resuelto = s.BooleanField()
    modificado = s.BooleanField(allow_null=True)


class DetalleCursoSerializer(FilaCursoSerializer):
    borrador = BorradorCursoSerializer()
    publicacion_anterior = BorradorCursoSerializer(allow_null=True, read_only=True)
    pasos = PasoCursoSerializer(many=True)
    momentos = MomentoCursoSerializer(many=True)
    devolucion = s.CharField(allow_blank=True)


class GuardarCursoSerializer(s.Serializer):
    revision = s.IntegerField(min_value=0)
    borrador = BorradorCursoSerializer()


class AccionCursoSerializer(s.Serializer):
    revision = s.IntegerField(min_value=0)
    accion = s.ChoiceField(
        choices=(
            "enviar",
            "revisar",
            "pedir_cambios",
            "resolver",
            "aprobar",
            "desactivar",
            "ocultar",
            "mostrar",
            "descartar",
        )
    )
    momento = s.CharField(max_length=50, required=False)
    revisado = s.BooleanField(required=False)
    comentario = s.CharField(max_length=5000, allow_blank=True, required=False)


@extend_schema_field(OpenApiTypes.BINARY)
class ArchivoBinarioField(s.FileField):
    pass


class AdjuntoCursoInputSerializer(s.Serializer):
    archivo = ArchivoBinarioField()
    clase = s.ChoiceField(choices=("portada", "mapa", "modulo"))


class AccesoCursosSerializer(s.Serializer):
    nombre = s.CharField()
    editar = s.BooleanField()
    crear = s.BooleanField()
    aprobar = s.BooleanField()


class ConteosCursosSerializer(s.Serializer):
    todos = s.IntegerField()
    borrador = s.IntegerField()
    pendiente = s.IntegerField()
    con_cambios = s.IntegerField()
    aprobado = s.IntegerField()
    desactivado = s.IntegerField()
    publicados = s.IntegerField()
    ocultos = s.IntegerField()
    en_revision = s.IntegerField()


class PaginaCursosSerializer(s.Serializer):
    count = s.IntegerField()
    next = s.URLField(allow_null=True)
    previous = s.URLField(allow_null=True)
    results = FilaCursoSerializer(many=True)
    conteos = ConteosCursosSerializer()


class CambioCursoSerializer(s.Serializer):
    id = s.IntegerField()
    usuario = s.CharField()
    accion = s.CharField(source="get_accion_display")
    campos = s.ListField(child=s.CharField())
    fecha = s.DateTimeField()


class PaginaHistorialCursoSerializer(s.Serializer):
    count = s.IntegerField()
    next = s.URLField(allow_null=True)
    previous = s.URLField(allow_null=True)
    results = CambioCursoSerializer(many=True)
