"""Serializers de la API REST de Celiaquia.

Se arman desde los modelos con `ModelSerializer`, pero **nunca** con
`fields = "__all__"`: varios modelos guardan FileFields con rutas internas y FKs
a `User` que no deben salir de la aplicacion. Los campos se listan a mano.

Los serializers son de lectura: las escrituras pasan por
`celiaquia/services/`, donde vive la maquina de estados.
"""

# pylint: disable=too-many-lines

from django.core.validators import FileExtensionValidator
from django.db.models import QuerySet
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from celiaquia.forms import validate_file_size
from celiaquia.validators import validar_documento
from celiaquia.services.familia_service import (  # pylint: disable=no-name-in-module
    FamiliaService,
)
from celiaquia.services.cupo_service import (  # pylint: disable=no-name-in-module
    TOTAL_ASIGNADO_MAXIMO,
)
from celiaquia.models import (
    AsignacionTecnico,
    HistorialComentarios,
    CupoMovimiento,
    DocumentoLegajo,
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    ExpedienteEstadoHistorial,
    Organismo,
    PagoExpediente,
    PagoNomina,
    ProvinciaCupo,
    RegistroErroneo,
    Subsanacion,
    SubsanacionObservacion,
    TipoCruce,
    TipoDocumento,
)


class UsuarioResumenSerializer(serializers.Serializer):
    """Identidad minima de un usuario: nunca mail, permisos ni credenciales."""

    id = serializers.IntegerField(read_only=True)
    nombre = serializers.SerializerMethodField()

    def get_nombre(self, obj) -> str:
        return obj.get_full_name() or obj.username

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


# --- Catalogos -------------------------------------------------------------


class _CatalogoNombreSerializer(serializers.ModelSerializer):
    class Meta:
        fields = ["id", "nombre"]


class EstadoExpedienteSerializer(_CatalogoNombreSerializer):
    class Meta(_CatalogoNombreSerializer.Meta):
        model = EstadoExpediente


class EstadoLegajoSerializer(_CatalogoNombreSerializer):
    class Meta(_CatalogoNombreSerializer.Meta):
        model = EstadoLegajo


class OrganismoSerializer(_CatalogoNombreSerializer):
    class Meta(_CatalogoNombreSerializer.Meta):
        model = Organismo


class TipoCruceSerializer(_CatalogoNombreSerializer):
    class Meta(_CatalogoNombreSerializer.Meta):
        model = TipoCruce


class TipoDocumentoSerializer(serializers.ModelSerializer):
    class Meta:
        model = TipoDocumento
        fields = ["id", "nombre", "descripcion", "requerido", "orden", "activo"]


# --- Expediente ------------------------------------------------------------


class ExpedienteSerializer(serializers.ModelSerializer):
    tiene_novedad = serializers.BooleanField(read_only=True, default=False)
    estado = serializers.CharField(source="estado.nombre", read_only=True)
    provincia = serializers.SerializerMethodField()
    usuario_provincia = UsuarioResumenSerializer(read_only=True)
    legajos_total = serializers.SerializerMethodField()
    legajos_a_subsanar = serializers.SerializerMethodField()
    legajos_subsanados = serializers.SerializerMethodField()
    equipo_tecnico = serializers.SerializerMethodField()

    class Meta:
        model = Expediente
        fields = [
            "id",
            "numero_expediente",
            "estado",
            "provincia",
            "usuario_provincia",
            "observaciones",
            "legajos_total",
            "legajos_a_subsanar",
            "legajos_subsanados",
            "equipo_tecnico",
            "tiene_novedad",
            "fecha_creacion",
            "fecha_modificacion",
            "fecha_cierre",
        ]

    def get_legajos_a_subsanar(self, obj) -> int:
        """Legajos con subsanacion pedida; lo anota el listado, el detalle cuenta."""

        anotado = getattr(obj, "legajos_a_subsanar_count", None)
        if anotado is not None:
            return anotado
        return obj.expediente_ciudadanos.filter(revision_tecnico="SUBSANAR").count()

    def get_legajos_subsanados(self, obj) -> int:
        anotado = getattr(obj, "legajos_subsanados_count", None)
        if anotado is not None:
            return anotado
        return obj.expediente_ciudadanos.filter(revision_tecnico="SUBSANADO").count()

    def get_equipo_tecnico(self, obj) -> list[str]:
        """Nombres del equipo tecnico con asignacion activa."""

        asignaciones = getattr(obj, "asignaciones_activas", None)
        if asignaciones is None:
            asignaciones = obj.asignaciones_tecnicos.filter(activa=True).select_related(
                "tecnico"
            )
        return [a.tecnico.get_full_name() or a.tecnico.username for a in asignaciones]

    def get_provincia(self, obj) -> str:
        """Provincia derivada del perfil de quien creo el expediente.

        El listado web la deriva de los ciudadanos con un Subquery; aca se usa
        el valor anotado cuando el ViewSet lo provee y se cae al perfil.
        """

        derivada = getattr(obj, "provincia_derivada", None)
        if derivada:
            return derivada
        perfil = getattr(obj.usuario_provincia, "profile", None)
        provincia = getattr(perfil, "provincia", None)
        return getattr(provincia, "nombre", "") or ""

    def get_legajos_total(self, obj) -> int:
        anotado = getattr(obj, "legajos_total_count", None)
        if anotado is not None:
            return anotado
        return obj.expediente_ciudadanos.count()


class ExpedienteDetalleSerializer(ExpedienteSerializer):
    novedades_pendientes = serializers.ListField(
        child=serializers.IntegerField(), read_only=True
    )

    class Meta(ExpedienteSerializer.Meta):
        fields = [*ExpedienteSerializer.Meta.fields, "novedades_pendientes"]


class ExpedienteEstadoHistorialSerializer(serializers.ModelSerializer):
    estado = serializers.CharField(source="estado.nombre", read_only=True)
    usuario = UsuarioResumenSerializer(read_only=True)

    class Meta:
        model = ExpedienteEstadoHistorial
        fields = ["id", "estado", "usuario", "fecha"]


class AsignacionTecnicoSerializer(serializers.ModelSerializer):
    tecnico = UsuarioResumenSerializer(read_only=True)

    class Meta:
        model = AsignacionTecnico
        fields = ["id", "tecnico", "fecha_asignacion", "activa"]


# --- Legajos ---------------------------------------------------------------


class ReporteCasoSerializer(serializers.Serializer):
    """Una fila del detalle del reporte, ya clasificada por el service."""

    id = serializers.IntegerField()
    ciudadano = serializers.CharField(allow_blank=True)
    documento = serializers.CharField(allow_blank=True)
    provincia = serializers.CharField(allow_blank=True)
    expediente_id = serializers.IntegerField(allow_null=True)
    expediente_numero = serializers.CharField(allow_blank=True)
    revision_tecnico = serializers.CharField(allow_blank=True)
    resultado_sintys = serializers.CharField(allow_blank=True)
    estado_cupo = serializers.CharField(allow_blank=True)
    archivos_ok = serializers.BooleanField()
    clasificacion = serializers.CharField(allow_blank=True)
    clasificacion_label = serializers.CharField(required=False)
    clasificacion_tone = serializers.CharField(required=False)
    integra_dupla = serializers.BooleanField(required=False)
    creado_en = serializers.DateTimeField(allow_null=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ReporteSerializer(serializers.Serializer):
    """Reporte de Celiaquia.

    Las agregaciones las calcula `reporte_service`, el mismo que usa la
    pantalla Django. Acá solo se les da forma JSON: las reglas de qué cuenta
    como persona única o como dupla no se replican.
    """

    total_casos = serializers.IntegerField()
    casos_documentos_ok = serializers.IntegerField()
    casos_documentos_incompletos = serializers.IntegerField()
    porcentaje_documentos_ok = serializers.FloatField()
    porcentaje_documentos_incompletos = serializers.FloatField()
    casos_con_comentarios = serializers.IntegerField()
    metricas_principales = serializers.ListField(child=serializers.DictField())
    casos_por_instancia = serializers.DictField()
    resumen_validacion = serializers.ListField(child=serializers.DictField())
    resumen_sintys = serializers.ListField(child=serializers.DictField())
    resumen_cupo = serializers.ListField(child=serializers.DictField())
    clasificacion_aprobados = serializers.DictField()
    tendencia_mensual = serializers.ListField(child=serializers.DictField())
    expedientes_por_provincia = serializers.ListField(child=serializers.DictField())
    casos = ReporteCasoSerializer(many=True)
    page = serializers.IntegerField()
    page_size = serializers.IntegerField()
    detalle_desde = serializers.IntegerField()
    detalle_hasta = serializers.IntegerField()
    es_usuario_provincial = serializers.BooleanField()
    provincias = serializers.ListField(child=serializers.DictField())
    filtros_activos = serializers.ListField(child=serializers.DictField())

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ArchivoLegajoSerializer(serializers.Serializer):
    """Estado de uno de los tres slots de documentacion de un legajo.

    Cuales se piden depende del rol (beneficiario, responsable o ambos) y lo
    decide `LegajoService.get_archivos_requeridos_por_legajo`. Sin esto el front
    no sabe que subir ni con que etiqueta.
    """

    slot = serializers.IntegerField()
    campo = serializers.CharField()
    etiqueta = serializers.CharField()
    cargado = serializers.BooleanField()
    url = serializers.CharField(allow_blank=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class LegajoSerializer(serializers.ModelSerializer):
    """`ExpedienteCiudadano` es el legajo de una persona dentro del expediente."""

    estado = serializers.CharField(source="estado.nombre", read_only=True)
    ciudadano_id = serializers.IntegerField(read_only=True)
    ciudadano = serializers.SerializerMethodField()
    documento = serializers.SerializerMethodField()
    archivos = serializers.SerializerMethodField()
    responsable_legajo_id = serializers.SerializerMethodField()
    hijos_a_cargo = serializers.SerializerMethodField()

    class Meta:
        model = ExpedienteCiudadano
        fields = [
            "id",
            "expediente_id",
            "ciudadano_id",
            "ciudadano",
            "documento",
            "estado",
            "rol",
            "responsable_legajo_id",
            "hijos_a_cargo",
            "archivos_ok",
            "archivos",
            "cruce_ok",
            "observacion_cruce",
            "revision_tecnico",
            "resultado_sintys",
            "estado_cupo",
            "es_titular_activo",
            "estado_validacion_renaper",
            "subsanacion_tipo",
            "subsanacion_motivo",
            "subsanacion_solicitada_en",
            "subsanacion_enviada_en",
            "creado_en",
            "modificado_en",
        ]

    def _vinculos_familiares(self, obj) -> dict:
        # One map for every expediente in the serialized list (the cupo
        # holders mix expedientes): constant queries, never one per legajo.
        cache = self.context.setdefault(
            "_vinculos_familiares",
            {"expedientes": set(), "responsable_de": {}, "hijos_a_cargo": {}},
        )
        if obj.expediente_id not in cache["expedientes"]:
            listado = getattr(self.parent, "instance", ())
            expedientes = {obj.expediente_id}
            if isinstance(listado, (list, tuple, QuerySet)):
                expedientes |= {legajo.expediente_id for legajo in listado}
            expedientes -= cache["expedientes"]
            vinculos = FamiliaService.vinculos_familiares_de_legajos(expedientes)
            cache["expedientes"] |= expedientes
            cache["responsable_de"].update(vinculos["responsable_de"])
            cache["hijos_a_cargo"].update(vinculos["hijos_a_cargo"])
        return cache

    def get_responsable_legajo_id(self, obj) -> int | None:
        """Legajo del responsable de este beneficiario dentro del expediente."""
        return self._vinculos_familiares(obj)["responsable_de"].get(obj.pk)

    def get_hijos_a_cargo(self, obj) -> int:
        """Cantidad de beneficiarios del expediente a cargo de este legajo."""
        return self._vinculos_familiares(obj)["hijos_a_cargo"].get(obj.pk, 0)

    def get_ciudadano(self, obj) -> str:
        ciudadano = obj.ciudadano
        nombre = f"{ciudadano.apellido or ''} {ciudadano.nombre or ''}".strip()
        return nombre or f"#{ciudadano.pk}"

    def get_documento(self, obj) -> str:
        return str(getattr(obj.ciudadano, "documento", "") or "")

    @extend_schema_field(ArchivoLegajoSerializer(many=True))
    def get_archivos(self, obj):
        """Slots que este legajo tiene que presentar, con su estado.

        No hace consultas: los requeridos salen del rol del legajo y los
        archivos son campos del propio modelo.
        """

        from celiaquia.services.legajo_service import LegajoService

        requeridos = LegajoService.get_archivos_requeridos_por_legajo(obj)
        request = self.context.get("request")
        salida = []
        for campo, etiqueta in requeridos.items():
            archivo = getattr(obj, campo, None)
            url = ""
            if archivo:
                url = (
                    request.build_absolute_uri(archivo.url) if request else archivo.url
                )
            salida.append(
                {
                    "slot": int(campo.replace("archivo", "")),
                    "campo": campo,
                    "etiqueta": etiqueta,
                    "cargado": bool(archivo),
                    "url": url,
                }
            )
        return salida


class SubsanacionObservacionSerializer(serializers.ModelSerializer):
    """Una observación individual de una subsanación (organismo + detalle)."""

    # Plain strings: a choices field would add a second `TipoEnum` to the
    # schema and rename the one the cupo movements already use.
    tipo = serializers.CharField(read_only=True)
    tipo_display = serializers.CharField(source="get_tipo_display", read_only=True)

    class Meta:
        model = SubsanacionObservacion
        fields = ["id", "tipo", "tipo_display", "detalle"]
        read_only_fields = fields


class LegajoDetalleSerializer(LegajoSerializer):
    """Campos de respuesta RENAPER/técnica que solo requiere el detalle."""

    subsanacion_renaper_motivo = serializers.SerializerMethodField()
    subsanacion_renaper_archivo = serializers.SerializerMethodField()
    puede_responder_subsanacion_renaper = serializers.SerializerMethodField()
    tiene_subsanacion_tecnica_activa = serializers.SerializerMethodField()
    subsanacion_tecnica_motivo = serializers.SerializerMethodField()
    subsanacion_tecnica_observaciones = serializers.SerializerMethodField()
    puede_editar_datos = serializers.SerializerMethodField()
    subsanacion_renaper_comentario = serializers.CharField(
        allow_blank=True, allow_null=True, read_only=True
    )

    class Meta(LegajoSerializer.Meta):
        fields = [
            *LegajoSerializer.Meta.fields,
            "subsanacion_renaper_motivo",
            "subsanacion_renaper_comentario",
            "subsanacion_renaper_archivo",
            "puede_responder_subsanacion_renaper",
            "tiene_subsanacion_tecnica_activa",
            "subsanacion_tecnica_motivo",
            "subsanacion_tecnica_observaciones",
            "puede_editar_datos",
        ]

    @extend_schema_field(OpenApiTypes.BOOL)
    def get_puede_editar_datos(self, obj) -> bool:
        request = self.context.get("request")
        if request is None:
            return False
        from celiaquia.permissions import error_edicion_datos_legajo

        return error_edicion_datos_legajo(request.user, obj.expediente, obj) is None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_subsanacion_renaper_motivo(self, obj) -> str | None:
        return obj.subsanacion_renaper_motivo or (
            obj.subsanacion_motivo if obj.subsanacion_tipo == "RENAPER" else None
        )

    @extend_schema_field(serializers.URLField(allow_null=True))
    def get_subsanacion_renaper_archivo(self, obj) -> str | None:
        archivo = obj.subsanacion_renaper_archivo
        if not archivo:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(archivo.url) if request else archivo.url

    @extend_schema_field(OpenApiTypes.BOOL)
    def get_puede_responder_subsanacion_renaper(self, obj) -> bool:
        if obj.estado_validacion_renaper != 3 or obj.revision_tecnico != "SUBSANAR":
            return False
        from celiaquia.services.subsanacion_service import SubsanacionService

        request = self.context.get("request")
        return bool(
            request and SubsanacionService.puede_responder_renaper(request.user, obj)
        )

    @extend_schema_field(OpenApiTypes.BOOL)
    def get_tiene_subsanacion_tecnica_activa(self, obj) -> bool:
        return self._subsanacion_tecnica_activa(obj) is not None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_subsanacion_tecnica_motivo(self, obj) -> str | None:
        subsanacion = self._subsanacion_tecnica_activa(obj)
        if subsanacion is not None:
            return subsanacion.motivo_general or ""
        return obj.subsanacion_motivo if obj.subsanacion_tipo != "RENAPER" else None

    @extend_schema_field(SubsanacionObservacionSerializer(many=True))
    def get_subsanacion_tecnica_observaciones(self, obj) -> list:
        subsanacion = self._subsanacion_tecnica_activa(obj)
        if subsanacion is None:
            return []
        return SubsanacionObservacionSerializer(
            subsanacion.observaciones.all(), many=True
        ).data

    def _subsanacion_tecnica_activa(self, obj):
        cache = self.context.setdefault("subsanacion_tecnica_activa", {})
        if obj.pk not in cache:
            from celiaquia.services.subsanacion_service import SubsanacionService

            cache[obj.pk] = SubsanacionService.subsanacion_activa(obj)
        return cache[obj.pk]


class DocumentoLegajoSerializer(serializers.ModelSerializer):
    tipo_documento = serializers.CharField(
        source="tipo_documento.nombre", read_only=True
    )
    usuario_carga = UsuarioResumenSerializer(read_only=True)
    archivo_url = serializers.SerializerMethodField()

    class Meta:
        model = DocumentoLegajo
        fields = [
            "id",
            "legajo_id",
            "tipo_documento",
            "archivo_url",
            "observaciones",
            "usuario_carga",
            "fecha_carga",
        ]

    def get_archivo_url(self, obj) -> str:
        """URL absoluta del archivo; nunca la ruta de almacenamiento."""

        archivo = getattr(obj, "archivo", None)
        if not archivo:
            return ""
        request = self.context.get("request")
        url = archivo.url
        return request.build_absolute_uri(url) if request else url


class SubsanacionSerializer(serializers.ModelSerializer):
    solicitada_por = UsuarioResumenSerializer(read_only=True)
    respondida_por = UsuarioResumenSerializer(read_only=True)
    observaciones = SubsanacionObservacionSerializer(many=True, read_only=True)

    class Meta:
        model = Subsanacion
        fields = [
            "id",
            "legajo_id",
            "estado",
            "motivo_general",
            "observaciones",
            "solicitada_por",
            "solicitada_en",
            "respondida_por",
            "respondida_en",
        ]


# --- Cupos -----------------------------------------------------------------


class ProvinciaCupoSerializer(serializers.ModelSerializer):
    provincia = serializers.CharField(source="provincia.nombre", read_only=True)
    # `provincia` es el nombre, para mostrar. El id va aparte porque el front
    # lo necesita para `cupos/provincia/<id>/configurar`: sin esto no hay forma
    # de configurar un cupo desde el listado.
    provincia_id = serializers.IntegerField(read_only=True)
    disponibles = serializers.SerializerMethodField()

    class Meta:
        model = ProvinciaCupo
        fields = [
            "id",
            "provincia",
            "provincia_id",
            "total_asignado",
            "usados",
            "disponibles",
        ]

    def get_disponibles(self, obj) -> int:
        return max((obj.total_asignado or 0) - (obj.usados or 0), 0)


class FilaCupoProvinciaSerializer(serializers.Serializer):
    """Una provincia en el cuadro de cupos, tenga cupo configurado o no.

    Las no configuradas vienen con los contadores en `null` y `cupo_id` vacío:
    es lo que permite entrar y asignarles cupo por primera vez. Si solo se
    listaran las configuradas, una provincia nueva nunca podría recibirlo.
    """

    provincia_id = serializers.IntegerField()
    provincia = serializers.CharField()
    cupo_id = serializers.IntegerField(allow_null=True)
    total_asignado = serializers.IntegerField(allow_null=True)
    usados = serializers.IntegerField(allow_null=True)
    disponibles = serializers.IntegerField(allow_null=True)
    fuera = serializers.IntegerField(allow_null=True)
    configurado = serializers.BooleanField()

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class CupoMovimientoSerializer(serializers.ModelSerializer):
    provincia = serializers.CharField(source="provincia.nombre", read_only=True)
    usuario = UsuarioResumenSerializer(read_only=True)

    class Meta:
        model = CupoMovimiento
        fields = [
            "id",
            "provincia",
            "expediente_id",
            "legajo_id",
            "tipo",
            "delta",
            "motivo",
            "usuario",
            "creado_en",
        ]


# --- Pagos -----------------------------------------------------------------


class PagoExpedienteSerializer(serializers.ModelSerializer):
    provincia = serializers.CharField(source="provincia.nombre", read_only=True)
    # Como en `ProvinciaCupo`: el nombre es para mostrar; para volver al
    # listado de la provincia hace falta el id.
    provincia_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = PagoExpediente
        fields = [
            "id",
            "provincia",
            "provincia_id",
            "periodo",
            "estado",
            "total_candidatos",
            "total_validados",
            "total_excluidos",
            "creado_en",
            "modificado_en",
        ]


class PagoNominaSerializer(serializers.ModelSerializer):
    class Meta:
        model = PagoNomina
        fields = [
            "id",
            "pago_id",
            "legajo_id",
            "documento",
            "nombre",
            "apellido",
            "estado",
            "observacion",
            "creado_en",
        ]


# --- Entradas de las acciones ---------------------------------------------


class AsignarTecnicoSerializer(serializers.Serializer):
    tecnico_id = serializers.IntegerField()

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo entrada.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo entrada.")


class SolicitarSubsanacionSerializer(serializers.Serializer):
    motivo = serializers.CharField(max_length=2000)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo entrada.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo entrada.")


class AccionResultadoSerializer(serializers.Serializer):
    """Respuesta uniforme de las acciones que delegan en un service."""

    detail = serializers.CharField()
    expediente = ExpedienteSerializer(required=False)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class _EntradaSerializer(serializers.Serializer):
    """Base de los serializers de solo entrada: no persisten nada.

    Las escrituras de este modulo pasan siempre por `celiaquia/services/`, asi
    que `create`/`update` no deben existir. Se centraliza el rechazo para no
    repetirlo en cada serializer.
    """

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo entrada.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo entrada.")


class LeerNovedadesSerializer(_EntradaSerializer):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1))


class EditarDatosLegajoSerializer(_EntradaSerializer):
    """Contrato completo de lectura/escritura para datos editables del legajo."""

    apellido = serializers.CharField(max_length=255)
    nombre = serializers.CharField(max_length=255)
    documento = serializers.CharField(max_length=20)
    fecha_nacimiento = serializers.DateField(format="%Y-%m-%d")
    sexo = serializers.IntegerField(min_value=1)
    nacionalidad = serializers.IntegerField(min_value=1)
    telefono = serializers.CharField(max_length=50, allow_blank=True, allow_null=True)
    email = serializers.EmailField(allow_blank=True, allow_null=True)
    calle = serializers.CharField(max_length=255, allow_blank=True, allow_null=True)
    altura = serializers.CharField(max_length=10, allow_blank=True, allow_null=True)
    codigo_postal = serializers.CharField(
        max_length=12, allow_blank=True, allow_null=True
    )
    municipio = serializers.IntegerField(min_value=1)
    localidad = serializers.IntegerField(min_value=1)


class DatosEditablesLegajoSerializer(_EntradaSerializer):
    """Proyección REST tolerante a legajos históricos con campos aún vacíos."""

    apellido = serializers.CharField(allow_blank=True)
    nombre = serializers.CharField(allow_blank=True)
    documento = serializers.CharField(allow_blank=True, allow_null=True)
    fecha_nacimiento = serializers.DateField(
        format="%Y-%m-%d", allow_null=True, required=False
    )
    sexo = serializers.IntegerField(allow_null=True, required=False)
    nacionalidad = serializers.IntegerField(allow_null=True, required=False)
    telefono = serializers.CharField(allow_blank=True, allow_null=True)
    email = serializers.EmailField(allow_blank=True, allow_null=True)
    calle = serializers.CharField(allow_blank=True, allow_null=True)
    altura = serializers.CharField(allow_blank=True, allow_null=True)
    codigo_postal = serializers.CharField(allow_blank=True, allow_null=True)
    municipio = serializers.IntegerField(allow_null=True, required=False)
    localidad = serializers.IntegerField(allow_null=True, required=False)


#: Los mismos que `ExpedienteForm.excel_masivo`: solo .xlsx y con tope de tamaño.
#: Sin esto la API guardaba cualquier archivo y pandas lo leia entero.
VALIDADORES_EXCEL_MASIVO = [FileExtensionValidator(["xlsx"]), validate_file_size]


class ExpedienteCreateSerializer(_EntradaSerializer):
    """Alta del expediente con su Excel masivo."""

    numero_expediente = serializers.CharField(
        max_length=100, required=False, allow_blank=True
    )
    observaciones = serializers.CharField(required=False, allow_blank=True)
    excel_masivo = serializers.FileField(
        required=False, validators=VALIDADORES_EXCEL_MASIVO
    )


class AltaExcelSerializer(ExpedienteCreateSerializer):
    """Alta y procesamiento en una operación, después de la vista previa."""

    excel_masivo = serializers.FileField(validators=VALIDADORES_EXCEL_MASIVO)
    preview_token = serializers.CharField(max_length=512)


class ReabrirExpedienteSerializer(serializers.Serializer):
    motivo = serializers.CharField(allow_blank=False)

    def create(self, validated_data):
        raise NotImplementedError

    def update(self, instance, validated_data):
        raise NotImplementedError


class ExpedienteUpdateSerializer(_EntradaSerializer):
    """Metadatos editables mientras el expediente esta en CREADO."""

    numero_expediente = serializers.CharField(
        max_length=100, required=False, allow_blank=True
    )
    observaciones = serializers.CharField(required=False, allow_blank=True)


class PreviewExcelSerializer(_EntradaSerializer):
    """Previsualizacion del Excel antes de crear el expediente."""

    excel_masivo = serializers.FileField(validators=VALIDADORES_EXCEL_MASIVO)
    limit = serializers.IntegerField(required=False, min_value=1, max_value=5000)


class PreviewExcelResultadoSerializer(serializers.Serializer):
    """Respuesta de `preview-excel/`.

    Sin esto, drf-spectacular documentaba el serializer de **entrada** como si
    fuera la respuesta, y los tipos generados para el front quedaban al reves.

    No se expone `all_rows`, que el servicio devuelve para que la vista web lo
    guarde en sesion: son hasta 5000 filas duplicadas que ningun cliente de la
    API consume.
    """

    headers = serializers.ListField(child=serializers.CharField())
    rows = serializers.ListField(child=serializers.DictField())
    total_rows = serializers.IntegerField()
    shown_rows = serializers.IntegerField()
    preview_token = serializers.CharField()

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ExclusionImportacionSerializer(serializers.Serializer):
    """Fila que no se importó porque la persona ya está en el programa.

    No es un "registro erróneo": la fila está bien formada, pero el beneficiario
    ya existe. El Excel no se puede arreglar para que entre, así que no aparece
    en la grilla de errores y antes se perdía en silencio.
    """

    fila = serializers.IntegerField()
    documento = serializers.CharField(allow_blank=True)
    nombre = serializers.CharField(allow_blank=True)
    apellido = serializers.CharField(allow_blank=True)
    motivo = serializers.CharField()
    expediente_origen_id = serializers.IntegerField(required=False, allow_null=True)
    estado_expediente_origen = serializers.CharField(required=False, allow_blank=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ProcesamientoResultadoSerializer(serializers.Serializer):
    """Resultado de procesar el Excel masivo.

    `ExpedienteService.procesar_expediente` ya devolvía esto; la API lo
    descartaba y respondía solo "Expediente procesado". El front no tenía forma
    de saber cuántas filas quedaron afuera ni por qué.
    """

    creados = serializers.IntegerField()
    errores = serializers.IntegerField()
    excluidos = serializers.IntegerField()
    excluidos_detalle = ExclusionImportacionSerializer(many=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ProcesarExpedienteRespuestaSerializer(serializers.Serializer):
    """Expediente procesado y resumen de la importación."""

    detail = serializers.CharField()
    expediente = ExpedienteSerializer()
    resultado = ProcesamientoResultadoSerializer()

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ImportacionResultadoSerializer(serializers.Serializer):
    """Resultado de importar los legajos del Excel masivo ya cargado."""

    validos = serializers.IntegerField()
    errores = serializers.IntegerField()
    detalles_errores = serializers.ListField(
        child=serializers.DictField(), default=list
    )
    warnings = serializers.ListField(child=serializers.DictField(), default=list)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class OpcionCatalogoSerializer(serializers.Serializer):
    """Opción de un desplegable: id y etiqueta, nada más.

    El formulario de corrección de registros erróneos guarda **ids**, igual que
    la pantalla Django: el Excel trae texto libre ("F", "ARGENTINA") o códigos
    de otro sistema, y por eso falla la importación.
    """

    id = serializers.IntegerField(read_only=True)
    nombre = serializers.CharField(read_only=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class CatalogosRegistroErroneoSerializer(serializers.Serializer):
    """Catálogos chicos que el formulario necesita enteros."""

    sexos = OpcionCatalogoSerializer(many=True)
    nacionalidades = OpcionCatalogoSerializer(many=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class GuardarValidacionRenaperSerializer(_EntradaSerializer):
    """Resultado que el tecnico elige tras ver la comparacion con RENAPER."""

    estado = serializers.ChoiceField(choices=["1", "2", "3"])
    comentario = serializers.CharField(required=False, allow_blank=True)


class LocalidadLookupSerializer(serializers.Serializer):
    """Localidad con su municipio y provincia, para los selectores del alta."""

    localidad_id = serializers.IntegerField(source="id", read_only=True)
    localidad_nombre = serializers.CharField(source="nombre", read_only=True)
    municipio_id = serializers.IntegerField(read_only=True)
    municipio_nombre = serializers.CharField(
        source="municipio.nombre", read_only=True, default=""
    )
    provincia_id = serializers.IntegerField(
        source="municipio.provincia_id", read_only=True, default=None
    )
    provincia_nombre = serializers.CharField(
        source="municipio.provincia.nombre", read_only=True, default=""
    )

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ComentarioLegajoSerializer(serializers.ModelSerializer):
    """Comentario del panel de un legajo.

    Los comentarios tecnicos estructurados (issue #2318) traen ademas tipo de
    documento y observacion; en el resto esos campos vienen vacios.
    """

    usuario = UsuarioResumenSerializer(read_only=True)
    tipo_documento_display = serializers.CharField(
        source="get_tipo_documento_display", read_only=True
    )
    archivo_url = serializers.SerializerMethodField()

    class Meta:
        model = HistorialComentarios
        fields = [
            "id",
            "comentario",
            "usuario",
            "fecha_creacion",
            "es_interno",
            "es_comentario_tecnico",
            "tipo_comentario",
            "tipo_documento",
            "tipo_documento_display",
            "archivo_url",
        ]

    def get_archivo_url(self, obj) -> str:
        archivo = getattr(obj, "archivo_adjunto", None)
        if not archivo:
            return ""
        request = self.context.get("request")
        return request.build_absolute_uri(archivo.url) if request else archivo.url


class CrearComentarioTecnicoSerializer(_EntradaSerializer):
    """Alta estructurada: tipo de documento + Si/No + observacion.

    La combinacion valida la decide `ComentariosTecnicosService.registrar`, que
    es el mismo camino que usa la pantalla.
    """

    tipo_documento = serializers.CharField()
    tiene_observaciones = serializers.CharField()
    observacion_codigo = serializers.CharField(
        required=False, allow_blank=True, allow_null=True
    )
    observacion_libre = serializers.CharField(required=False, allow_blank=True)


class ObservacionCatalogoSerializer(serializers.Serializer):
    """Una respuesta precargada del catálogo de comentarios técnicos."""

    codigo = serializers.CharField()
    texto = serializers.CharField()
    # Marca la opción "Otros": habilita la redacción libre.
    libre = serializers.BooleanField()

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class TipoComentarioCatalogoSerializer(serializers.Serializer):
    """Un tipo de documento con las respuestas precargadas que admite."""

    tipo = serializers.CharField()
    etiqueta = serializers.CharField()
    observaciones = ObservacionCatalogoSerializer(many=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class OpcionMotivoSerializer(serializers.Serializer):
    """Una observacion tecnica que se puede elegir como motivo."""

    id = serializers.IntegerField()
    etiqueta = serializers.CharField()
    # Todavia no se le comunico a la provincia: la UI la tilda de entrada.
    pendiente = serializers.BooleanField()

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class MotivoPreviewSerializer(serializers.Serializer):
    """Motivos elegibles al subsanar o rechazar (issue #2592).

    Lo mismo que devuelve `LegajoMotivoPreviewView`. Los ids elegidos se mandan
    en `revisar` como `observaciones_ids`; el texto sale de la base.
    """

    opciones = OpcionMotivoSerializer(many=True)
    tiene_observaciones = serializers.BooleanField()

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class DocumentoFileField(serializers.FileField):
    """FileField que exige PDF, JPG o PNG de hasta 10 MB (D5, #3004)."""

    default_validators = [validar_documento]


class ResponderSubsanacionSerializer(_EntradaSerializer):
    """Respuesta de la provincia: uno o varios archivos como evidencia nueva."""

    archivos = serializers.ListField(child=DocumentoFileField(), allow_empty=False)
    descripcion = serializers.CharField(required=False, allow_blank=True)
    observacion_id = serializers.IntegerField(required=False, allow_null=True)


class ResponderSubsanacionRenaperSerializer(_EntradaSerializer):
    """Respuesta provincial al pedido de corrección RENAPER."""

    comentario = serializers.CharField(allow_blank=False, trim_whitespace=True)
    archivo = DocumentoFileField(required=False)


class ActualizarRegistroErroneoSerializer(_EntradaSerializer):
    """Correccion de una fila que quedo con error en la importacion.

    Las claves dependen del Excel, asi que se acepta el diccionario entero y la
    validacion real la hace `registros_erroneos_service`, que es el mismo camino
    que usa la pantalla.
    """

    datos = serializers.DictField(child=serializers.CharField(allow_blank=True))


class ReprocesoResultadoSerializer(serializers.Serializer):
    """Resumen de `registros-erroneos/reprocesar`."""

    creados = serializers.IntegerField()
    errores = serializers.IntegerField()
    errores_detalle = serializers.ListField(child=serializers.CharField())
    excluidos = serializers.IntegerField()
    excluidos_detalle = serializers.ListField(child=serializers.DictField())
    registros_restantes = serializers.IntegerField()
    alerta_resumen = serializers.CharField(allow_blank=True)

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class ArchivoSerializer(_EntradaSerializer):
    """Subida generica de un archivo (cruce, respuesta de Sintys)."""

    archivo = serializers.FileField()


class ObservacionSubsanacionSerializer(_EntradaSerializer):
    tipo = serializers.CharField(max_length=50)
    detalle = serializers.CharField(max_length=500, allow_blank=True)


class RevisarLegajoSerializer(_EntradaSerializer):
    """Entrada de la revision tecnica de un legajo.

    `texto_libre` es solo el complemento: el motivo final lo compone el service
    concatenando las observaciones **elegidas** (`observaciones_ids`) con ese
    texto. El texto de cada observacion sale de la base, no del cliente.
    """

    accion = serializers.ChoiceField(
        choices=["APROBAR", "RECHAZAR", "SUBSANAR", "ELIMINAR"]
    )
    texto_libre = serializers.CharField(
        required=False, allow_blank=True, max_length=2000
    )
    tipo_subsanacion = serializers.CharField(
        required=False, allow_blank=True, max_length=50
    )
    observaciones = ObservacionSubsanacionSerializer(many=True, required=False)
    #: Comentarios tecnicos elegidos para esta instancia (issue #2592). Sin
    #: ids no se publica ninguna observacion: cada subsanacion lleva solo lo
    #: que Nacion eligio, y no arrastra los motivos de las anteriores.
    observaciones_ids = serializers.ListField(
        child=serializers.IntegerField(), required=False
    )
    #: Documentacion que Nacion adjunta a la solicitud (issue #2523).
    documentacion_complementaria = serializers.ListField(
        child=serializers.FileField(), required=False
    )


class SubirArchivoLegajoSerializer(_EntradaSerializer):
    """Documentacion de un legajo. El slot es el campo archivo1/2/3."""

    archivo = DocumentoFileField()
    slot = serializers.IntegerField(required=False, min_value=1, max_value=3)


class ConfigurarCupoSerializer(_EntradaSerializer):
    """Cupo total de una provincia.

    El tope sale del propio modelo: pasarse hacía que MySQL tirara
    `Out of range value`, que llegaba al usuario como un 500 en vez de un error
    de validación.
    """

    total_asignado = serializers.IntegerField(
        min_value=0, max_value=TOTAL_ASIGNADO_MAXIMO
    )


class MotivoSerializer(_EntradaSerializer):
    """Motivo de una baja, suspension o reactivacion de cupo."""

    motivo = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, default=""
    )


class CrearPagoSerializer(_EntradaSerializer):
    provincia_id = serializers.IntegerField()
    periodo = serializers.CharField(max_length=7, required=False, allow_blank=True)


class CrearLegajosSerializer(_EntradaSerializer):
    """Alta manual de legajos desde las filas previsualizadas."""

    rows = serializers.ListField(child=serializers.DictField(), allow_empty=False)


class ActualizarRegistroErroneoResultadoSerializer(ReprocesoResultadoSerializer):
    """Respuesta de corregir una fila: el resumen de procesar esa sola fila."""

    detalle = serializers.CharField()


class RegistroErroneoSerializer(serializers.ModelSerializer):
    """Fila del Excel que no pudo importarse.

    `datos_raw` sale tal cual entro: es lo que el usuario tiene que corregir.
    `invalid_fields` son los campos que `mensaje_error` senala, para marcarlos.
    """

    invalid_fields = serializers.SerializerMethodField()

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_invalid_fields(self, obj) -> list:
        from celiaquia.services import registros_erroneos_service

        return registros_erroneos_service.campos_invalidos(obj.mensaje_error)

    class Meta:
        model = RegistroErroneo
        fields = [
            "id",
            "expediente",
            "fila_excel",
            "datos_raw",
            "campo_error",
            "mensaje_error",
            "procesado",
            "creado_en",
            "procesado_en",
            "invalid_fields",
        ]
