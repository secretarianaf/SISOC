"""Auditoría de operaciones lógicas y cambios de relaciones DataCalle."""

from datetime import date

import pytest
from django.contrib.auth import get_user_model
from django.contrib.contenttypes.models import ContentType
from auditlog.models import LogEntry
from core.models import Provincia, Localidad
from datacalle.models import Encuesta, Relevamiento


def logs(obj):
    return LogEntry.objects.filter(
        content_type=ContentType.objects.get_for_model(obj), object_pk=str(obj.pk)
    )


@pytest.mark.django_db
def test_baja_y_restauracion_registran_actor_sin_respuestas():
    actor = get_user_model().objects.create_user(username="auditor")
    p = Provincia.objects.create(nombre="Chaco")
    r = Relevamiento.objects.create(
        denominacion="Operativo",
        provincia=p,
        fase="espacio_publico",
        fecha_inicio=date.today(),
        fecha_fin=date.today(),
    )
    e = Encuesta.objects.create(
        relevamiento=r, estado="completa", respuestas={"secreto": "valor_privado"}
    )
    r.delete(user=actor)
    r.restore(user=actor)
    for obj in (r, e):
        events = list(logs(obj).filter(changes__has_key="Papelera").order_by("pk"))
        assert len(events) == 2
        assert all(event.actor_id == actor.pk for event in events)
        assert "valor_privado" not in str([event.changes for event in events])


@pytest.mark.django_db
def test_cambios_de_equipo_auditan_sin_identidades():
    p = Provincia.objects.create(nombre="Chaco")
    r = Relevamiento.objects.create(
        denominacion="Operativo",
        provincia=p,
        fase="espacio_publico",
        fecha_inicio=date.today(),
        fecha_fin=date.today(),
    )
    user = get_user_model().objects.create_user(username="nombre_privado")
    r.localidades.add(Localidad.objects.create(nombre="Localidad privada"))
    evento = logs(r).get(changes__has_key="localidades")
    assert "Localidad privada" not in str(evento.changes)
    r.equipo.add(user)
    r.equipo.clear()
    events = list(logs(r).filter(changes__has_key="equipo"))
    assert len(events) == 2
    assert "nombre_privado" not in str([event.changes for event in events])


@pytest.mark.django_db
def test_quitar_equipo_ausente_no_genera_evento_y_reversa_si():
    p = Provincia.objects.create(nombre="Chaco")
    r = Relevamiento.objects.create(
        denominacion="Operativo",
        provincia=p,
        fase="espacio_publico",
        fecha_inicio=date.today(),
        fecha_fin=date.today(),
    )
    user = get_user_model().objects.create_user(username="reverso")
    r.equipo.remove(user)
    assert not logs(r).filter(changes__has_key="equipo").exists()
    user.relevamientos_datacalle.add(r)
    user.relevamientos_datacalle.remove(r)
    assert logs(r).filter(changes__has_key="equipo").count() == 2


@pytest.mark.django_db
def test_uuid_recibido_como_texto_preserva_senales_y_estado():
    operativo = Relevamiento.objects.create(
        id="a6a02c4a-1b9f-4ae2-97d1-b516086a51ba",
        provincia=Provincia.objects.create(nombre="Prueba"),
        denominacion="Operativo",
        fase="espacio_publico",
        fecha_inicio=date.today(),
        fecha_fin=date.today(),
    )
    operativo.delete()
    assert operativo.is_deleted
    operativo.restore()
    assert not operativo.is_deleted
    assert logs(operativo).filter(changes__has_key="Papelera").count() == 2
