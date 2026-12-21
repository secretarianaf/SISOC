import logging

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import HttpResponse
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from core.api_auth import HasAPIKeyOrToken
from core.utils import format_error_detail
from relevamientos import pdf_oficial
from relevamientos.models import PdfOficialGestionar, PrimerSeguimiento, Relevamiento
from relevamientos.serializer import PrimerSeguimientoSerializer, RelevamientoSerializer
from comedores.services.alcance_programa import apply_programa_scope
from comedores.services.domicilio_comedor import es_usuario, sin_domicilio
from pwa.services.accesos import get_territorial_comedor_provincia_ids

logger = logging.getLogger("django")


def _scope_relevamientos_for_authenticated_user(
    request,
    queryset,
    *,
    comedor_lookup="comedor",
    territorial_user_lookup="territorial_user",
):
    """Restringe solicitudes de usuario a lo que el territorial puede ver.

    Las API keys de integraci\u00f3n no autentican ``request.user`` y conservan el
    acceso global necesario para GESTIONAR. Un token DRF o una sesi\u00f3n web, en
    cambio, solo puede resolver relevamientos **asignados a \u00e9l**
    (``territorial_user``) o de las provincias que tiene cargadas. Se incluye la
    asignaci\u00f3n para que pueda finalizar/editar lo que la app le muestra aunque
    el comedor sea de otra provincia; una lista vac\u00eda falla cerrada.
    """
    user = request.user
    if not user or not user.is_authenticated:
        return queryset

    provincia_ids = get_territorial_comedor_provincia_ids(user)
    scoped = queryset.filter(
        Q(**{f"{comedor_lookup}__provincia_id__in": provincia_ids})
        | Q(**{territorial_user_lookup: user})
    )
    # El alcance por programa del usuario se suma (AND) al de zona/asignación.
    return apply_programa_scope(scoped, user, lookup=f"{comedor_lookup}__programa")


def _datos_sin_domicilio_del_territorial(request):
    """El bloque ``comedor`` de un usuario llega sin domicilio (#3052, REQ-03).

    No se rechaza: las versiones anteriores de la app lo mandan en cada envío.
    """
    datos = request.data
    bloque = datos.get("comedor")
    if not es_usuario(request) or not isinstance(bloque, dict):
        return datos
    datos = datos.copy()
    datos["comedor"] = sin_domicilio(bloque)
    return datos


def _validado_bloquea_edicion(request, instance):
    """409 si el coordinador ya validó el registro.

    Solo aplica a solicitudes de usuario (token DRF o sesión): las API keys de
    integración conservan el acceso de escritura que necesita GESTIONAR.
    """
    user = request.user
    if not user or not user.is_authenticated:
        return None
    if not getattr(instance, "esta_validado", False):
        return None
    return Response(
        {
            "detail": (
                "El registro está validado por el coordinador y no admite "
                "modificaciones."
            ),
            "estado_validacion": instance.estado_validacion,
        },
        status=status.HTTP_409_CONFLICT,
    )


def _cuerpo_no_es_objeto(request):
    """400 si el body no es un objeto JSON (una lista rompía ``.get`` con 500).

    Estas vistas legacy responden un string suelto; se mantiene ese formato.
    """
    if isinstance(request.data, dict):
        return None
    return Response(
        "El cuerpo de la solicitud debe ser un objeto JSON.",
        status=status.HTTP_400_BAD_REQUEST,
    )


def _conflicto_de_unicidad(mensaje):
    """409 cuando dos escrituras concurrentes chocan en un UNIQUE de la base.

    La validación del serializer ya rechaza los duplicados con 400; el
    IntegrityError solo queda para la carrera entre dos PATCH simultáneos, que
    antes terminaba en 500.
    """
    logger.warning(mensaje)
    return Response(mensaje, status=status.HTTP_409_CONFLICT)


def _reenviar_a_validacion(model, pk, estado_validacion_actual):
    """Un envío del territorial vuelve a pedir validación del coordinador.

    Se aplica cuando el registro no fue enviado todavía o volvió ``A subsanar``;
    un registro ya ``Pendiente validación coordinador`` no cambia.
    """
    if estado_validacion_actual not in model.ESTADOS_VALIDACION_REENVIABLES:
        return
    model.objects.filter(pk=pk).update(
        estado_validacion=model.ESTADO_VALIDACION_PENDIENTE
    )


class RelevamientoApiView(APIView):
    serializer_class = RelevamientoSerializer
    permission_classes = [HasAPIKeyOrToken]

    def patch(self, request):  # pylint: disable=too-many-return-statements
        cuerpo_invalido = _cuerpo_no_es_objeto(request)
        if cuerpo_invalido is not None:
            return cuerpo_invalido
        sisoc_id = request.data.get("sisoc_id")
        if sisoc_id in (None, ""):
            return Response(
                "Falta 'sisoc_id' en el cuerpo de la solicitud.",
                status=status.HTTP_400_BAD_REQUEST,
            )
        relevamiento_serializer = None
        try:
            relevamiento = _scope_relevamientos_for_authenticated_user(
                request,
                Relevamiento.objects.all(),
            ).get(
                id=sisoc_id,
            )
            bloqueo = _validado_bloquea_edicion(request, relevamiento)
            if bloqueo is not None:
                return bloqueo
            estado_validacion_previo = relevamiento.estado_validacion
            try:
                relevamiento_serializer = RelevamientoSerializer(
                    relevamiento,
                    data=_datos_sin_domicilio_del_territorial(request),
                    partial=True,
                )
                with transaction.atomic():
                    try:
                        relevamiento_serializer.clean()
                    except DjangoValidationError as clean_error:
                        logger.exception(f"Error en clean(): {clean_error}")
                        raise ValidationError(clean_error.message_dict) from clean_error
                    except ValidationError:
                        raise
                    except Exception as clean_error:
                        logger.exception(f"Error en clean(): {clean_error}")
                        raise ValidationError(
                            {"non_field_errors": [str(clean_error)]}
                        ) from clean_error
                    relevamiento_serializer.is_valid(raise_exception=True)
                    # Un reenvío de la app trae los datos de esta visita: el
                    # snapshot se vuelve a armar al guardar (#2797).
                    relevamiento.datos_comedor_snapshot = None
                    relevamiento_serializer.save()
                    relevamiento = relevamiento_serializer.instance
                    Relevamiento.objects.filter(pk=relevamiento.pk).update(
                        sincronizado_gestionar=True
                    )
                    _reenviar_a_validacion(
                        Relevamiento, relevamiento.pk, estado_validacion_previo
                    )
            except ValidationError as exc:
                error_message_str = format_error_detail(getattr(exc, "detail", exc))
                return Response(
                    f"Error en relevamiento: '{error_message_str}'",
                    status=status.HTTP_400_BAD_REQUEST,
                )

            logger.info(f"Relevamiento {relevamiento.id} actualizado correctamente")
            return Response(
                RelevamientoSerializer(relevamiento).data, status=status.HTTP_200_OK
            )
        except Relevamiento.DoesNotExist:
            return Response(
                f"Relevamiento {sisoc_id} no encontrado",
                status=status.HTTP_404_NOT_FOUND,
            )
        except IntegrityError:
            return _conflicto_de_unicidad(
                f"Conflicto al guardar el relevamiento {sisoc_id}: otra escritura "
                "simultánea chocó con una restricción de unicidad (por ejemplo, "
                "comedor y fecha de visita)."
            )
        except Exception:
            logger.exception(
                "Error en PATCH al relevamiento",
                extra={
                    "sisoc_id": sisoc_id,
                    "data": request.data,
                },
            )
            return Response(
                f"Error al actualizar el relevamiento {sisoc_id}",
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class PrimerSeguimientoApiView(APIView):
    serializer_class = PrimerSeguimientoSerializer
    permission_classes = [HasAPIKeyOrToken]

    # El endpoint /primer-seguimiento resuelve siempre la instancia nº1 del
    # ciclo; /seguimiento (SeguimientoApiView) resuelve cualquiera por su id.
    RESOLVE_SOLO_PRIMERA_INSTANCIA = True

    def _resolve_seguimiento(self, data, queryset):
        """Resuelve el PrimerSeguimiento por cualquiera de los identificadores
        que GESTIONAR puede enviar: sisoc_id (PK SISOC), gestionar_id /
        ID_Seguimiento1 / id_seguimiento1 (PK GESTIONAR) o id_relevamiento
        (FK al ancla). sisoc_id se trata como PK solo si es numerico; si llega
        alfanumerico se interpreta como gestionar_id. Retorna
        (seguimiento, error_response). Si los identificadores informados
        refieren a distintos registros, retorna 400.
        """
        sisoc_id = data.get("sisoc_id") or data.get("Id_SISOC")
        gestionar_id = (
            data.get("gestionar_id")
            or data.get("ID_Seguimiento1")
            or data.get("id_seguimiento1")
        )
        id_relevamiento = data.get("id_relevamiento") or data.get("Id_Relevamiento")

        # sisoc_id alfanumerico no es un PK de SISOC: GESTIONAR puede mandar su
        # propio identificador en ese campo, asi que cae a gestionar_id.
        if sisoc_id is not None and not str(sisoc_id).strip().isdigit():
            gestionar_id = gestionar_id or sisoc_id
            sisoc_id = None

        if not any([sisoc_id, gestionar_id, id_relevamiento]):
            return None, Response(
                "Debe informar al menos uno de: sisoc_id, gestionar_id o "
                "id_relevamiento.",
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            if sisoc_id:
                seguimiento = queryset.get(id=int(sisoc_id))
            elif gestionar_id:
                seguimiento = queryset.get(gestionar_id=str(gestionar_id).strip())
            else:
                filtros = {"id_relevamiento_id": int(id_relevamiento)}
                if self.RESOLVE_SOLO_PRIMERA_INSTANCIA:
                    filtros["numero_orden"] = 1
                seguimiento = queryset.get(**filtros)
        except (TypeError, ValueError):
            return None, Response(
                "Identificador invalido.",
                status=status.HTTP_400_BAD_REQUEST,
            )
        except PrimerSeguimiento.MultipleObjectsReturned:
            return None, Response(
                "El relevamiento tiene varias instancias de seguimiento: "
                "informe 'sisoc_id' con el id de la instancia.",
                status=status.HTTP_400_BAD_REQUEST,
            )
        except PrimerSeguimiento.DoesNotExist:
            ref = sisoc_id or gestionar_id or id_relevamiento
            return None, Response(
                f"Primer seguimiento {ref} no encontrado",
                status=status.HTTP_404_NOT_FOUND,
            )

        if sisoc_id and seguimiento.id != int(sisoc_id):
            return None, Response(
                "El sisoc_id informado no coincide con el seguimiento resuelto.",
                status=status.HTTP_400_BAD_REQUEST,
            )
        if gestionar_id and seguimiento.gestionar_id != str(gestionar_id).strip():
            return None, Response(
                "El gestionar_id informado no coincide con el seguimiento " "resuelto.",
                status=status.HTTP_400_BAD_REQUEST,
            )
        if id_relevamiento and seguimiento.id_relevamiento_id != int(id_relevamiento):
            return None, Response(
                "El id_relevamiento informado no coincide con el seguimiento "
                "resuelto.",
                status=status.HTTP_400_BAD_REQUEST,
            )
        return seguimiento, None

    def patch(self, request):  # pylint: disable=too-many-return-statements
        cuerpo_invalido = _cuerpo_no_es_objeto(request)
        if cuerpo_invalido is not None:
            return cuerpo_invalido
        seguimiento_queryset = _scope_relevamientos_for_authenticated_user(
            request,
            PrimerSeguimiento.objects.select_related("id_relevamiento__comedor"),
            comedor_lookup="id_relevamiento__comedor",
            territorial_user_lookup="id_relevamiento__territorial_user",
        )
        seguimiento, error_response = self._resolve_seguimiento(
            request.data,
            seguimiento_queryset,
        )
        if error_response is not None:
            return error_response

        bloqueo = _validado_bloquea_edicion(request, seguimiento)
        if bloqueo is not None:
            return bloqueo
        estado_validacion_previo = seguimiento.estado_validacion

        seguimiento_serializer = PrimerSeguimientoSerializer(
            seguimiento,
            data=request.data,
            partial=True,
        )
        try:
            try:
                with transaction.atomic():
                    try:
                        seguimiento_serializer.clean()
                    except DjangoValidationError as clean_error:
                        logger.exception("Error en clean() de primer seguimiento")
                        detail = getattr(clean_error, "message_dict", None) or getattr(
                            clean_error, "messages", clean_error
                        )
                        raise ValidationError(detail) from clean_error
                    except ValidationError:
                        raise
                    except Exception as clean_error:
                        logger.exception("Error en clean() de primer seguimiento")
                        raise ValidationError(
                            {"non_field_errors": [str(clean_error)]}
                        ) from clean_error
                    seguimiento_serializer.is_valid(raise_exception=True)
                    seguimiento_serializer.save()
                    PrimerSeguimiento.objects.filter(
                        pk=seguimiento_serializer.instance.pk
                    ).update(sincronizado_gestionar=True)
                    _reenviar_a_validacion(
                        PrimerSeguimiento,
                        seguimiento_serializer.instance.pk,
                        estado_validacion_previo,
                    )
            except ValidationError as exc:
                error_message_str = format_error_detail(getattr(exc, "detail", exc))
                return Response(
                    f"Error en primer seguimiento: '{error_message_str}'",
                    status=status.HTTP_400_BAD_REQUEST,
                )

            logger.info(
                "Primer seguimiento %s actualizado correctamente",
                seguimiento_serializer.instance.id,
            )
            return Response(
                PrimerSeguimientoSerializer(seguimiento_serializer.instance).data,
                status=status.HTTP_200_OK,
            )
        except IntegrityError:
            return _conflicto_de_unicidad(
                f"Conflicto al guardar el seguimiento {seguimiento.pk}: otra "
                "escritura simultánea chocó con una restricción de unicidad."
            )
        except Exception:
            logger.exception(
                "Error en PATCH al primer seguimiento",
                extra={
                    "primer_seguimiento_pk": seguimiento.pk,
                    "data": request.data,
                },
            )
            return Response(
                f"Error al actualizar el primer seguimiento {seguimiento.pk}",
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class SeguimientoApiView(PrimerSeguimientoApiView):
    """``PATCH /api/relevamiento/seguimiento`` — por instancia del ciclo.

    Mismo contrato de campos que ``/primer-seguimiento``, pero ``sisoc_id`` es el
    id de la instancia (primer, posterior, virtual o acta de excepcion), asi que
    no se fuerza ``numero_orden=1``.
    """

    RESOLVE_SOLO_PRIMERA_INSTANCIA = False


def _guardar_pdf_oficial(request, campo, registro):
    """Guarda el documento que sube Gestionar para ``registro`` (#2630).

    Un registro validado recibe su primer documento (los enviados antes de que
    la app lo subiera se completan al abrir el PDF en la app, que solo lo arma
    validado), pero no se reemplaza: lo que validó el coordinador no cambia.
    Como en los PATCH, el bloqueo solo aplica a usuarios, no a las API keys.
    """
    user = request.user if request.user and request.user.is_authenticated else None
    if (
        user is not None
        and registro.esta_validado
        and PdfOficialGestionar.objects.filter(**{campo: registro}).exists()
    ):
        return Response(
            {
                "detail": (
                    "El registro está validado por el coordinador y ya tiene su "
                    "PDF: no se reemplaza."
                ),
                "estado_validacion": registro.estado_validacion,
            },
            status=status.HTTP_409_CONFLICT,
        )
    try:
        html = pdf_oficial.leer_html(request.FILES.get("html"))
    except pdf_oficial.DocumentoInvalido as error:
        return Response(str(error), status=status.HTTP_400_BAD_REQUEST)
    oficial = pdf_oficial.guardar(
        html=html,
        version_app=request.data.get("version_app"),
        usuario=user,
        **{campo: registro},
    )
    logger.info("PDF oficial de Gestionar guardado para %s %s", campo, registro.pk)
    return Response(
        {"id": oficial.pk, campo: registro.pk, "bytes": len(html.encode("utf-8"))},
        status=status.HTTP_200_OK,
    )


def _descargar_pdf_oficial(request, campo, registro):
    """PDF del documento que subió Gestionar para ``registro`` (#3052).

    La app lo baja cuando no tiene las respuestas en el dispositivo (otro
    equipo u otro usuario): rearmarlo con lo que expone SISOC pierde firmas,
    geolocalización y fotos. 404 si SISOC no tiene el documento.
    """
    oficial = PdfOficialGestionar.objects.filter(**{campo: registro}).first()
    if oficial is None:
        return Response(
            f"SISOC no tiene el PDF de este {campo}.",
            status=status.HTTP_404_NOT_FOUND,
        )
    response = HttpResponse(
        pdf_oficial.pdf_de(oficial, request.build_absolute_uri("/")),
        content_type="application/pdf",
    )
    response["Content-Disposition"] = (
        f'attachment; filename="{campo}-{registro.pk}.pdf"'
    )
    return response


class RelevamientoPdfOficialApiView(APIView):
    """``/api/relevamiento/pdf-oficial`` — PDF oficial de un relevamiento.

    ``sisoc_id`` (id del relevamiento) identifica el registro. Mismo alcance
    que el PATCH.

    - ``POST`` (multipart con ``html`` y ``version_app``): la app sube el
      documento autocontenido después de enviar el relevamiento.
    - ``GET`` (#3052): devuelve ese documento como PDF.
    """

    permission_classes = [HasAPIKeyOrToken]
    parser_classes = [MultiPartParser, FormParser]

    @staticmethod
    def _relevamiento_del_alcance(request, data):
        """Devuelve ``(relevamiento, error_response)``."""
        sisoc_id = str(data.get("sisoc_id") or "").strip()
        if not sisoc_id.isdigit():
            return None, Response(
                "Falta 'sisoc_id' (id del relevamiento) en la solicitud.",
                status=status.HTTP_400_BAD_REQUEST,
            )
        relevamiento = (
            _scope_relevamientos_for_authenticated_user(
                request, Relevamiento.objects.all()
            )
            .filter(id=int(sisoc_id))
            .first()
        )
        if relevamiento is None:
            return None, Response(
                f"Relevamiento {sisoc_id} no encontrado",
                status=status.HTTP_404_NOT_FOUND,
            )
        return relevamiento, None

    def get(self, request):
        relevamiento, error_response = self._relevamiento_del_alcance(
            request, request.query_params
        )
        if error_response is not None:
            return error_response
        return _descargar_pdf_oficial(request, "relevamiento", relevamiento)

    def post(self, request):
        relevamiento, error_response = self._relevamiento_del_alcance(
            request, request.data
        )
        if error_response is not None:
            return error_response
        return _guardar_pdf_oficial(request, "relevamiento", relevamiento)


class SeguimientoPdfOficialApiView(PrimerSeguimientoApiView):
    """``/api/relevamiento/seguimiento/pdf-oficial`` — PDF de una instancia.

    Identifica la instancia igual que su PATCH: ``sisoc_id`` (id de la
    instancia) o ``id_relevamiento`` (la nº1 del ciclo).

    - ``POST`` (multipart con ``html`` y ``version_app``): la app sube el
      documento después de enviar la instancia.
    - ``GET`` (#3052): devuelve ese documento como PDF, para descargarlo desde
      cualquier dispositivo del alcance y no solo desde el que lo envió.
    """

    http_method_names = ["get", "post", "options"]
    parser_classes = [MultiPartParser, FormParser]

    def _seguimiento_del_alcance(self, request, data):
        queryset = _scope_relevamientos_for_authenticated_user(
            request,
            PrimerSeguimiento.objects.select_related("id_relevamiento__comedor"),
            comedor_lookup="id_relevamiento__comedor",
            territorial_user_lookup="id_relevamiento__territorial_user",
        )
        return self._resolve_seguimiento(data, queryset)

    def get(self, request):
        seguimiento, error_response = self._seguimiento_del_alcance(
            request, request.query_params
        )
        if error_response is not None:
            return error_response
        return _descargar_pdf_oficial(request, "seguimiento", seguimiento)

    def post(self, request):
        seguimiento, error_response = self._seguimiento_del_alcance(
            request, request.data
        )
        if error_response is not None:
            return error_response
        return _guardar_pdf_oficial(request, "seguimiento", seguimiento)
