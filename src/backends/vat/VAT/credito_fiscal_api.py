"""Consulta de solo lectura para el backend de Crédito Fiscal."""

from rest_framework import serializers
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework.views import APIView

from core.credito_fiscal import HasCreditoFiscalKey
from VAT.services.credito_fiscal import consultar_institucion


# Solo valida la consulta, sin persistir modelos mediante save().
class ConsultaInstitucionSerializer(
    serializers.Serializer
):  # pylint: disable=abstract-method
    cue = serializers.RegexField(r"^[0-9]{1,20}$", max_length=20)
    usuario_id = serializers.IntegerField(
        required=False, min_value=1, max_value=2147483647
    )


class InstitucionCreditoFiscalView(APIView):
    authentication_classes = []
    permission_classes = [HasCreditoFiscalKey]
    renderer_classes = [JSONRenderer]
    serializer_class = ConsultaInstitucionSerializer

    def post(self, request):
        consulta = self.serializer_class(data=request.data)
        consulta.is_valid(raise_exception=True)
        datos = consultar_institucion(**consulta.validated_data)
        if datos is None:
            return Response({"error": "cue_no_disponible"}, status=404)
        return Response(datos, headers={"Cache-Control": "no-store"})
