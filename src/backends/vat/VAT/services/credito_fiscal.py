"""Datos mínimos de centros VAT para Crédito Fiscal."""

from django.contrib.auth.models import User
from django.db.models import Exists, OuterRef, Q

from VAT.models import Centro, InstitucionIdentificadorHist, OfertaInstitucional
from VAT.services.access_scope import _user_is_referente_for_centro


def consultar_institucion(cue, usuario_id=None):
    actuales = InstitucionIdentificadorHist.objects.filter(
        centro_id=OuterRef("pk"), tipo_identificador="cue", es_actual=True
    )
    centros = list(
        Centro.objects.filter(activo=True)
        .filter(
            Exists(actuales.filter(valor_identificador=cue))
            | (Q(codigo=cue) & ~Exists(actuales))
        )
        .exclude(Exists(actuales.exclude(valor_identificador=cue)))
        .select_related("provincia")[:2]
    )
    if len(centros) != 1:
        return None
    centro = centros[0]
    datos = {
        "cue": cue,
        "nombre": centro.nombre,
        "provincia": centro.provincia.nombre if centro.provincia else "",
    }
    if usuario_id is None:
        return datos

    usuario = User.objects.filter(pk=usuario_id, is_active=True).first()
    datos["referente_vat"] = bool(
        usuario and _user_is_referente_for_centro(usuario, centro)
    )
    ofertas = (
        OfertaInstitucional.objects.filter(centro=centro, estado="publicada")
        .select_related("plan_curricular")
        .order_by("-ciclo_lectivo", "pk")
    )
    datos["ofertas"] = [
        {
            "nombre": oferta.nombre_local
            or oferta.plan_curricular.nombre
            or str(oferta.plan_curricular),
            "ciclo_lectivo": oferta.ciclo_lectivo,
        }
        for oferta in ofertas
    ]
    return datos
