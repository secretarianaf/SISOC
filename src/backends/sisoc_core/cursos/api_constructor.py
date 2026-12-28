from io import BytesIO

from django.db import transaction
from django.db.models import Count, F, Q, TextField, Value
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Coalesce, Lower, NullIf
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from drf_spectacular.utils import (
    OpenApiParameter,
    OpenApiRequest,
    OpenApiTypes,
    extend_schema,
)
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .api_serializers import (
    AccesoCursosSerializer,
    AccionCursoSerializer,
    AdjuntoCursoInputSerializer,
    ArchivoCursoSerializer,
    BorradorCursoSerializer,
    CambioCursoSerializer,
    DetalleCursoSerializer,
    FilaCursoSerializer,
    GuardarCursoSerializer,
    PaginaCursosSerializer,
    PaginaHistorialCursoSerializer,
)
from .services.constructor import (
    PAS,
    ESTADOS_CONSTRUCTOR,
    Estado,
    actuar_constructor,
    crear_constructor,
    cursos_constructor,
    detalle_curso,
    fila_curso,
    guardar_adjunto,
    guardar_constructor,
)
from .models import Curso


def _permiso(usuario, accion):
    return usuario.has_perm(f"cursos.{accion}_curso")


def _exigir(usuario, *acciones):
    if not all(_permiso(usuario, accion) for accion in acciones):
        raise PermissionDenied()


def respuesta_adjunto(curso, archivo_id):
    adjunto = curso.adjuntos_v2.filter(pk=archivo_id).first()
    tipo = adjunto.tipo if adjunto else "application/pdf"
    if adjunto is None:
        adjunto = get_object_or_404(curso.archivos_pdf, material_id=archivo_id)
    respuesta = FileResponse(
        BytesIO(adjunto.contenido),
        as_attachment=tipo == "application/pdf",
        filename=adjunto.nombre,
        content_type=tipo,
    )
    respuesta["Cache-Control"] = "private, no-store"
    respuesta["X-Content-Type-Options"] = "nosniff"
    return respuesta


class CursoSessionAuthentication(SessionAuthentication):
    def authenticate_header(self, request):
        return "Session"


class CursoSessionSchema(OpenApiAuthenticationExtension):
    target_class = CursoSessionAuthentication
    name = "cookieAuth"

    def get_security_definition(self, auto_schema):
        from django.conf import settings

        return {"type": "apiKey", "in": "cookie", "name": settings.SESSION_COOKIE_NAME}


class ConstructorAPI(APIView):
    authentication_classes = (CursoSessionAuthentication,)
    permission_classes = (IsAuthenticated,)

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _exigir(request.user, "view")

    def finalize_response(self, request, response, *args, **kwargs):
        respuesta = super().finalize_response(request, response, *args, **kwargs)
        respuesta["Cache-Control"] = "private, no-store"
        return respuesta

    def curso(self, pk, *, bloquear=False):
        cursos = (
            Curso.objects.filter(programa=PAS).select_for_update()
            if bloquear
            else cursos_constructor()
        )
        return get_object_or_404(cursos, pk=pk)


@method_decorator(ensure_csrf_cookie, name="dispatch")
class AccesoConstructorAPI(ConstructorAPI):
    @extend_schema(responses=AccesoCursosSerializer)
    def get(self, request):
        usuario = request.user
        edita = _permiso(usuario, "change")
        return Response(
            {
                "nombre": usuario.get_full_name() or usuario.get_username(),
                "editar": edita,
                "crear": edita and _permiso(usuario, "add"),
                "aprobar": _permiso(usuario, "aprobar"),
            }
        )


class PaginacionCursos(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 200


class ListaConstructorAPI(ConstructorAPI):
    @extend_schema(
        operation_id="cursos_constructor_listar",
        parameters=[
            OpenApiParameter("bandeja", OpenApiTypes.BOOL),
            OpenApiParameter(
                "estado", str, enum=[estado for estado, _ in ESTADOS_CONSTRUCTOR]
            ),
            OpenApiParameter(
                "publicados",
                bool,
                description="Filtra los cursos visibles en el catálogo, incluso con una versión nueva en revisión.",
            ),
            OpenApiParameter("tipo_curso", str, enum=[PAS]),
            OpenApiParameter("ocultos", bool),
            OpenApiParameter("en_revision", bool),
            OpenApiParameter("q", str),
            OpenApiParameter("orden", str, enum=["reciente", "titulo"]),
            OpenApiParameter("page", int),
            OpenApiParameter("page_size", int),
        ],
        responses=PaginaCursosSerializer,
    )
    def get(self, request):
        cursos = cursos_constructor()
        bandeja = request.query_params.get("bandeja") == "true"
        if bandeja:
            _exigir(request.user, "aprobar")
            cursos = cursos.filter(
                Q(
                    estado_constructor__in=[
                        Estado.PENDIENTE,
                        Estado.CON_CAMBIOS,
                        Estado.APROBADO,
                    ],
                    flujo__enviado__isnull=False,
                )
                | Q(publicado__isnull=False)
            )
        nombre = request.query_params.get("q", "").strip()[:200]
        # En MySQL el texto extraído del JSON tiene collation binaria.
        cursos = cursos.annotate(
            titulo_constructor=Lower(
                Coalesce(
                    NullIf(KeyTextTransform("titulo", "flujo__borrador"), Value("")),
                    NullIf(
                        KeyTextTransform("nombre_interno", "flujo__borrador"),
                        Value(""),
                    ),
                    "titulo",
                    output_field=TextField(),
                )
            )
        )
        if nombre:
            cursos = cursos.filter(titulo_constructor__contains=nombre.lower())
        conteos = cursos.aggregate(
            **{
                estado: Count("pk", filter=Q(estado_constructor=estado))
                for estado, _ in ESTADOS_CONSTRUCTOR
            }
        )
        conteos["todos"] = sum(conteos.values())
        filtros = {
            "borrador": Q(estado_flujo=Estado.BORRADOR, publicado__isnull=True),
            "publicados": Q(publicado__isnull=False, activo=True),
            "ocultos": Q(publicado__isnull=False, activo=False),
            "en_revision": Q(
                estado_flujo__in=(Estado.PENDIENTE, Estado.CON_CAMBIOS),
                publicado__isnull=True,
            ),
        }
        conteos.update(
            {
                nombre: cursos.filter(filtro).count()
                for nombre, filtro in filtros.items()
            }
        )
        estado = request.query_params.get("estado")
        tipo = request.query_params.get("tipo_curso")
        if tipo and tipo != PAS:
            raise ValidationError({"tipo_curso": ["Elegí un tipo de curso válido."]})
        if estado:
            if estado not in dict(ESTADOS_CONSTRUCTOR):
                raise ValidationError({"estado": ["Elegí un estado válido."]})
            cursos = cursos.filter(
                filtros["borrador"]
                if estado == Estado.BORRADOR
                else Q(estado_constructor=estado)
            )
        if request.query_params.get("publicados") == "true":
            cursos = cursos.filter(filtros["publicados"])
        if request.query_params.get("ocultos") == "true":
            cursos = cursos.filter(filtros["ocultos"])
        if request.query_params.get("en_revision") == "true":
            cursos = cursos.filter(filtros["en_revision"])
        orden = request.query_params.get("orden")
        orden_fecha = (
            F("flujo__enviado").desc(nulls_last=True)
            if bandeja
            else "-fecha_constructor"
        )
        cursos = cursos.order_by(
            "titulo_constructor" if orden == "titulo" else orden_fecha, "pk"
        )
        paginador = PaginacionCursos()
        pagina = paginador.paginate_queryset(cursos, request, view=self)
        filas = FilaCursoSerializer([fila_curso(curso) for curso in pagina], many=True)
        respuesta = paginador.get_paginated_response(filas.data)
        respuesta.data["conteos"] = conteos
        return respuesta

    @extend_schema(request=None, responses={201: DetalleCursoSerializer})
    @transaction.atomic
    def post(self, request):
        _exigir(request.user, "add", "change")
        curso = crear_constructor(request.user)
        return Response(
            DetalleCursoSerializer(detalle_curso(self.curso(curso.pk))).data, status=201
        )


class DetalleConstructorAPI(ConstructorAPI):
    @extend_schema(
        operation_id="cursos_constructor_detalle", responses=DetalleCursoSerializer
    )
    def get(self, request, pk):
        return Response(DetalleCursoSerializer(detalle_curso(self.curso(pk))).data)

    @extend_schema(request=GuardarCursoSerializer, responses=DetalleCursoSerializer)
    @transaction.atomic
    def put(self, request, pk):
        _exigir(request.user, "change")
        serializer = GuardarCursoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        curso = self.curso(pk, bloquear=True)
        borrador = BorradorCursoSerializer(datos["borrador"]).data
        guardar_constructor(curso, borrador, datos["revision"], request.user)
        return Response(DetalleCursoSerializer(detalle_curso(self.curso(pk))).data)


class AccionConstructorAPI(ConstructorAPI):
    @extend_schema(request=AccionCursoSerializer, responses=DetalleCursoSerializer)
    @transaction.atomic
    def post(self, request, pk):
        serializer = AccionCursoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        _exigir(
            request.user,
            (
                "change"
                if datos["accion"] in ("enviar", "resolver", "descartar")
                else "aprobar"
            ),
        )
        curso = self.curso(pk, bloquear=True)
        actuar_constructor(curso, datos, request.user)
        return Response(DetalleCursoSerializer(detalle_curso(self.curso(pk))).data)


class HistorialConstructorAPI(ConstructorAPI):
    @extend_schema(
        parameters=[OpenApiParameter("page", int), OpenApiParameter("page_size", int)],
        responses=PaginaHistorialCursoSerializer,
    )
    def get(self, request, pk):
        historial = self.curso(pk).historial.all()
        paginador = PaginacionCursos()
        pagina = paginador.paginate_queryset(historial, request, view=self)
        return paginador.get_paginated_response(
            CambioCursoSerializer(pagina, many=True).data
        )


class SubirAdjuntoConstructorAPI(ConstructorAPI):
    parser_classes = (MultiPartParser,)

    @extend_schema(
        request={"multipart/form-data": OpenApiRequest(AdjuntoCursoInputSerializer)},
        responses={201: ArchivoCursoSerializer},
    )
    @transaction.atomic
    def post(self, request, pk):
        _exigir(request.user, "change")
        serializer = AdjuntoCursoInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        archivo = guardar_adjunto(
            self.curso(pk, bloquear=True), **serializer.validated_data
        )
        return Response(ArchivoCursoSerializer(archivo).data, status=201)


class DescargarAdjuntoConstructorAPI(ConstructorAPI):
    @extend_schema(responses={(200, "application/octet-stream"): OpenApiTypes.BINARY})
    def get(self, request, pk, archivo_id):
        return respuesta_adjunto(self.curso(pk), archivo_id)
