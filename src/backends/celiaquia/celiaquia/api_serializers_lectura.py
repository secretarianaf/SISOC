"""Respuestas de solo lectura de la API v2 de Celiaquia: sesion y conteos.

Separadas de `api_serializers.py` para no hacer crecer ese modulo; describen
al usuario o agregan lo que el listado ya filtra por alcance.
"""

from rest_framework import serializers

from celiaquia.scope import ROL_SESION_CHOICES

# --- Sesion ---------------------------------------------------------------


class _SoloLecturaSerializer(serializers.Serializer):
    """Base de las respuestas de solo lectura: nunca crean ni actualizan."""

    def create(self, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")

    def update(self, instance, validated_data):
        raise serializers.ValidationError("Serializer de solo lectura.")


class SesionProvinciaSerializer(_SoloLecturaSerializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField()


class SesionAccesosSerializer(_SoloLecturaSerializer):
    expedientes = serializers.BooleanField()
    cupos = serializers.BooleanField()
    reporte = serializers.BooleanField()


class SesionSerializer(_SoloLecturaSerializer):
    """Quien mira el modulo: lo minimo para que el front dibuje por rol.

    Nunca mail, permisos crudos ni credenciales. `rol` sigue la precedencia de
    `scope.rol_celiaquia`; `provincia` solo se informa con una unica provincia.
    """

    id = serializers.IntegerField()
    nombre = serializers.CharField()
    rol = serializers.ChoiceField(choices=ROL_SESION_CHOICES, allow_null=True)
    provincia = SesionProvinciaSerializer(allow_null=True)
    accesos = SesionAccesosSerializer()


class ExpedienteConteosSerializer(_SoloLecturaSerializer):
    """Cantidad de expedientes visibles por estado, para los chips de la bandeja."""

    total = serializers.IntegerField()
    por_estado = serializers.DictField(child=serializers.IntegerField())
