"""Lotes principales, complementarios y períodos de pago (#2926, RF-4 y RF-5).

Cada test nombra el criterio de aceptación del issue que cubre (CA-n).
"""

import importlib

import pytest
from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.utils import timezone

from comedores.models import (
    Comedor,
    EstadoActividad,
    EstadoDetalle,
    EstadoProceso,
    Programas,
)
from comedores.services.estado_manager import registrar_cambio_estado
from expedientespagos.models import ExpedientePago
from importarexpediente import views
from importarexpediente.models import (
    TIPO_LOTE_COMPLEMENTARIO,
    TIPO_LOTE_PRINCIPAL,
    ArchivosImportados,
    ErroresImportacion,
    PeriodoPago,
    ExitoImportacion,
    RegistroImportado,
)

from importarexpediente.services import ensure_import_required_defaults

pytestmark = pytest.mark.django_db

User = get_user_model()
ACTIVO = "Activo"
INACTIVO = "Inactivo"
EN_EJECUCION = "En ejecución"
EN_PROCESO_RENOVACION = "En proceso - Renovación"
BAJA = "Baja"
EN_PLAZO_RENOVACION = "En plazo de renovación"
NO_RENOVACION_COMEDOR = "No renovación (Comedor)"
CABECERA = (
    "ID;COMEDOR;ORGANIZACION;EXPEDIENTE del CONVENIO;Expediente de Pago;"
    "Prestaciones Mensuales Desayuno;Prestaciones Mensuales Almuerzo;"
    "Prestaciones Mensuales Merienda;Prestaciones Mensuales Cena;"
    "Monto Mensuales Desayuno;Monto Mensuales Almuerzo;"
    "Monto Mensuales Merienda;Monto Mensuales Cena;Total Prestaciones;"
    "Gastos Accesorios 6%;TOTAL;Mes de Pago;Año;Mes de Convenio;Duración convenio\n"
)


@pytest.fixture
def cliente(client, tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path / "media"
    settings.MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
    usuario = User.objects.create_user(username="lotes", password="pass1234")
    for codename in ("view_archivosimportados", "change_archivosimportados"):
        usuario.user_permissions.add(
            Permission.objects.get(
                content_type__app_label="importarexpediente", codename=codename
            )
        )
    client.login(username="lotes", password="pass1234")
    return client


@pytest.fixture
def estados():
    activo, _ = EstadoActividad.objects.get_or_create(estado=ACTIVO)
    inactivo, _ = EstadoActividad.objects.get_or_create(estado=INACTIVO)
    en_ejecucion, _ = EstadoProceso.objects.get_or_create(
        estado=EN_EJECUCION, estado_actividad=activo
    )
    EstadoProceso.objects.get_or_create(
        estado=EN_PROCESO_RENOVACION, estado_actividad=activo
    )
    baja, _ = EstadoProceso.objects.get_or_create(
        estado=BAJA, estado_actividad=inactivo
    )
    EstadoDetalle.objects.get_or_create(
        estado=EN_PLAZO_RENOVACION, estado_proceso=en_ejecucion
    )
    EstadoDetalle.objects.get_or_create(
        estado=NO_RENOVACION_COMEDOR, estado_proceso=baja
    )
    return {"activo": activo, "en_ejecucion": en_ejecucion}


def _comedor(nombre, estados, programa_id=2):
    programa, _ = Programas.objects.get_or_create(
        id=programa_id, defaults={"nombre": f"Programa {programa_id}"}
    )
    comedor = Comedor.objects.create(nombre=nombre, programa=programa)
    registrar_cambio_estado(
        comedor=comedor,
        actividad=estados["activo"],
        proceso=estados["en_ejecucion"],
    )
    comedor.refresh_from_db()
    return comedor


def _csv(filas, mes_pago, expediente, ano=2026):
    """``filas``: comedores (pk) o tuplas (pk, mes de convenio)."""
    lineas = [CABECERA]
    for fila in filas:
        pk, mes_convenio = fila if isinstance(fila, tuple) else (fila, 1)
        lineas.append(
            f"{pk};Comedor;Org;EX-CONV;{expediente};1;0;0;0;$ 1,00;$ 0,00;$ 0,00;"
            f"$ 0,00;$ 1,00;$ 0,00;$ 1,00;{mes_pago};{ano};{mes_convenio};6\n"
        )
    return "".join(lineas).encode("utf-8")


def _subir(cliente, filas, mes_pago, expediente, principal=None, motivo="Faltaron"):
    datos = {
        "file": SimpleUploadedFile(
            f"{expediente}.csv",
            _csv(filas, mes_pago, expediente),
            content_type="text/csv",
        ),
        "delimiter": ";",
        "has_header": True,
        "tipo_lote": TIPO_LOTE_COMPLEMENTARIO if principal else TIPO_LOTE_PRINCIPAL,
    }
    if principal:
        datos["lote_principal"] = principal.pk
        datos["motivo_complementario"] = motivo
    antes = ArchivosImportados.objects.count()
    respuesta = cliente.post(reverse("upload"), datos, follow=True)
    lote = None
    if ArchivosImportados.objects.count() > antes:
        lote = ArchivosImportados.objects.latest("id")
    return lote, respuesta.content.decode()


def _importar(cliente, lote):
    respuesta = cliente.post(
        reverse("importar_datos", kwargs={"id_archivo": lote.pk}), follow=True
    )
    lote.refresh_from_db()
    return respuesta.content.decode()


def _cargar(cliente, filas, mes_pago, expediente, principal=None):
    lote, contenido = _subir(cliente, filas, mes_pago, expediente, principal)
    assert lote is not None, contenido
    _importar(cliente, lote)
    assert lote.importacion_completada
    return lote


def _expediente_sin_lote(numero):
    datos = {"expediente_convenio": "EX-CONV", "expediente_pago": numero}
    ensure_import_required_defaults(datos)
    return ExpedientePago.objects.create(**datos)


def _estado(comedor):
    comedor.refresh_from_db()
    general = comedor.ultimo_estado.estado_general
    return general.estado_actividad.estado, general.estado_proceso.estado


def test_subida_asocia_el_lote_a_su_periodo(cliente, estados):
    comedor = _comedor("A", estados)
    lote, _ = _subir(cliente, [comedor.pk], "mayo", "EX-P-05")

    assert lote.tipo_lote == TIPO_LOTE_PRINCIPAL
    assert (lote.periodo.ano, lote.periodo.mes) == (2026, 5)
    assert not lote.periodo.cerrado


def test_ca8_segunda_principal_del_mismo_periodo_se_rechaza(cliente, estados):
    comedor = _comedor("A", estados)
    _subir(cliente, [comedor.pk], "5", "EX-P-05")

    lote, contenido = _subir(cliente, [comedor.pk], "5", "EX-P-05-BIS")

    assert lote is None
    assert "Ya hay un lote principal para el período 05/2026" in contenido
    assert ArchivosImportados.objects.count() == 1


def test_ca9_comedor_repetido_en_el_periodo_es_error_de_fila(cliente, estados):
    repetido = _comedor("Comedor 10", estados)
    nuevo = _comedor("Nuevo", estados)
    principal = _cargar(cliente, [repetido.pk], "5", "EX-P-05")

    lote, _ = _subir(cliente, [repetido.pk, nuevo.pk], "5", "EX-C-05", principal)

    assert lote.count_exitos == 1
    assert lote.count_errores == 1
    error = ErroresImportacion.objects.get(archivo_importado=lote)
    assert f"El comedor {repetido.pk} ya figura en otro lote del período" in (
        error.mensaje
    )


def test_ca10_complementario_no_genera_ausencias(cliente, estados):
    en_principal = [_comedor(f"P{i}", estados) for i in range(3)]
    sin_cargar = _comedor("Sin cargar", estados)
    nuevo = _comedor("Nuevo", estados)
    principal = _cargar(cliente, [c.pk for c in en_principal], "5", "EX-P-05")
    historial = {c.pk: c.historial_estados.count() for c in [*en_principal, sin_cargar]}

    lote = _cargar(cliente, [(nuevo.pk, 2)], "5", "EX-C-05", principal)

    assert lote.lote_principal_id == principal.pk
    assert lote.motivo_complementario == "Faltaron"
    nuevo.refresh_from_db()
    assert _estado(nuevo) == (ACTIVO, EN_EJECUCION)
    assert nuevo.mes_ejecucion == 2
    for comedor in [*en_principal, sin_cargar]:
        assert comedor.historial_estados.count() == historial[comedor.pk]
        assert _estado(comedor) == (ACTIVO, EN_EJECUCION)


def test_ca11_principal_siguiente_cierra_el_periodo_y_cuenta_ausencias(
    cliente, estados
):
    presente = _comedor("Presente", estados)
    en_complementario = _comedor("Complementario", estados)
    ausente = _comedor("Comedor 20", estados)
    principal = _cargar(cliente, [presente.pk], "5", "EX-P-05")
    _cargar(cliente, [en_complementario.pk], "5", "EX-C-05", principal)

    siguiente = _cargar(cliente, [presente.pk], "6", "EX-P-06")

    mayo = PeriodoPago.objects.get(ano=2026, mes=5)
    assert mayo.cerrado and mayo.cerrado_por_id == siguiente.pk
    assert not siguiente.periodo.cerrado
    ausente.refresh_from_db()
    assert _estado(ausente) == (ACTIVO, EN_PROCESO_RENOVACION)
    assert ausente.mes_ejecucion == -1
    # Figuró en el complementario de mayo: no es ausente de ese período.
    assert _estado(en_complementario) == (ACTIVO, EN_EJECUCION)


def test_ausencias_por_periodo_y_no_por_lote(cliente, estados):
    """Principal y complementario del mismo mes cuentan como un solo período."""
    presente = _comedor("Presente", estados)
    ausente = _comedor("Ausente", estados)
    for mes in ("5", "6", "7"):
        principal = _cargar(cliente, [presente.pk], mes, f"EX-P-0{mes}")
        otro = _comedor(f"Extra {mes}", estados)
        _cargar(cliente, [otro.pk], mes, f"EX-C-0{mes}", principal)

    _cargar(cliente, [presente.pk], "8", "EX-P-08")

    ausente.refresh_from_db()
    # Tres períodos ausente (05, 06 y 07), aunque hubo seis lotes.
    assert _estado(ausente) == (INACTIVO, BAJA)
    assert ausente.mes_ejecucion is None


def test_ca12_complementario_de_periodo_cerrado_se_rechaza(cliente, estados):
    comedor = _comedor("A", estados)
    otro = _comedor("B", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-P-05")
    _cargar(cliente, [comedor.pk], "6", "EX-P-06")

    lote, contenido = _subir(cliente, [otro.pk], "5", "EX-C-05", principal)

    assert lote is None
    assert "primero deshacé la principal del período siguiente" in contenido


def test_ca12_al_confirmar_se_revisa_si_el_periodo_se_cerro(cliente, estados):
    comedor = _comedor("A", estados)
    otro = _comedor("B", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-P-05")
    complementario, _ = _subir(cliente, [otro.pk], "5", "EX-C-05", principal)
    _cargar(cliente, [comedor.pk], "6", "EX-P-06")

    contenido = _importar(cliente, complementario)

    assert not complementario.importacion_completada
    assert "No se puede importar el lote" in contenido
    assert "está cerrado" in contenido
    assert not ExpedientePago.objects.filter(expediente_pago="EX-C-05").exists()


def test_ca13_principal_de_periodo_anterior_se_rechaza(cliente, estados):
    comedor = _comedor("A", estados)
    _cargar(cliente, [comedor.pk], "6", "EX-P-06")

    lote, contenido = _subir(cliente, [comedor.pk], "4", "EX-P-04")

    assert lote is None
    assert "ya hay una principal del período 06/2026" in contenido


def test_ca14_complementario_puede_repetir_el_numero_de_su_principal(cliente, estados):
    comedor = _comedor("A", estados)
    otro = _comedor("B", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-P-05")

    lote = _cargar(cliente, [otro.pk], "5", "EX-P-05", principal)

    assert lote.count_exitos == 1
    assert ExpedientePago.objects.filter(expediente_pago="EX-P-05").count() == 2


@pytest.mark.parametrize("origen", ["hermano", "cabecera", "vinculo", "sin_lote"])
def test_complementario_no_exime_otros_duenos_del_numero(cliente, estados, origen):
    comedor = _comedor("Principal", estados)
    otro = _comedor("Complementario", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-COMPARTIDO")
    if origen == "hermano":
        hermano = _comedor("Hermano", estados)
        _cargar(cliente, [hermano.pk], "5", "EX-COMPARTIDO", principal)
    elif origen in {"cabecera", "vinculo"}:
        tercero, _ = _subir(cliente, [comedor.pk], "6", "EX-TERCERO")
        assert tercero is not None
        if origen == "cabecera":
            ArchivosImportados.objects.filter(pk=tercero.pk).update(
                numero_expediente_pago="ex-compartido"
            )
        else:
            exito = ExitoImportacion.objects.get(archivo_importado=tercero)
            RegistroImportado.objects.create(
                exito_importacion=exito,
                expediente_pago=ExpedientePago.objects.get(
                    expediente_pago="EX-COMPARTIDO"
                ),
            )
    else:
        _expediente_sin_lote("ex-compartido")

    total = ArchivosImportados.objects.count()
    lote, contenido = _subir(cliente, [otro.pk], "5", "EX-COMPARTIDO", principal)

    assert lote is None
    assert ArchivosImportados.objects.count() == total
    assert "se encuentra cargado anteriormente" in contenido


@pytest.mark.parametrize("es_cabecera", [True, False])
def test_confirmar_revisa_numeros_ocupados_desde_la_subida(
    cliente, estados, es_cabecera
):
    primero = _comedor("Primero", estados)
    segundo = _comedor("Segundo", estados)
    numeros = ("EX-PRIMERO", "EX-SEGUNDO")
    archivo = (
        _csv([primero.pk], "5", numeros[0])
        + _csv([segundo.pk], "5", numeros[1]).split(b"\n", 1)[1]
    )
    cliente.post(
        reverse("upload"),
        {
            "file": SimpleUploadedFile("lote.csv", archivo, content_type="text/csv"),
            "delimiter": ";",
            "has_header": True,
        },
    )
    lote = ArchivosImportados.objects.get()
    _expediente_sin_lote(numeros[0 if es_cabecera else 1].lower())

    respuesta = cliente.post(
        reverse("importarexpedientes_web_importar", args=[lote.pk])
    )
    lote.refresh_from_db()

    if es_cabecera:
        assert respuesta.status_code == 409
        assert not lote.importacion_completada
        assert ExpedientePago.objects.count() == 1
    else:
        assert respuesta.status_code == 200
        assert lote.importacion_completada
        assert ExpedientePago.objects.filter(comedor=primero).count() == 1
        assert not ExpedientePago.objects.filter(comedor=segundo).exists()
        assert lote.errores.get().fila == 3
        assert "se encuentra cargado anteriormente" in lote.errores.get().mensaje


def test_ca15_principal_con_numero_usado_en_otro_periodo_se_rechaza(cliente, estados):
    comedor = _comedor("A", estados)
    _cargar(cliente, [comedor.pk], "5", "EX-P-05")

    lote, contenido = _subir(cliente, [comedor.pk], "6", "EX-P-05")

    assert lote is None
    assert "se encuentra cargado anteriormente" in contenido


def test_subida_revisa_principal_deshecha_antes_del_bloqueo(
    cliente, estados, monkeypatch
):
    comedor = _comedor("Principal", estados)
    otro = _comedor("Complementario", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-PRINCIPAL")
    bloquear = views.bloquear_importaciones

    def deshacer_antes_de_validar():
        bloquear()
        ArchivosImportados.objects.filter(pk=principal.pk).update(
            importacion_completada=False
        )

    monkeypatch.setattr(views, "bloquear_importaciones", deshacer_antes_de_validar)

    lote, contenido = _subir(cliente, [otro.pk], "5", "EX-COMPLEMENTARIO", principal)

    assert lote is None
    assert "todavía no fue importado" in contenido
    unico = ArchivosImportados.objects.get()
    assert unico.pk == principal.pk
    assert not unico.importacion_completada


def test_complementario_de_otro_periodo_que_su_principal_se_rechaza(cliente, estados):
    comedor = _comedor("A", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-P-05")

    lote, contenido = _subir(cliente, [comedor.pk], "6", "EX-C-06", principal)

    assert lote is None
    assert "tiene que ser del mismo período que su principal" in contenido


def test_complementario_exige_principal(cliente, estados):
    comedor = _comedor("A", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-P-05")
    datos = {
        "file": SimpleUploadedFile(
            "c.csv", _csv([comedor.pk], "5", "EX-C"), content_type="text/csv"
        ),
        "delimiter": ";",
        "has_header": True,
        "tipo_lote": TIPO_LOTE_COMPLEMENTARIO,
    }

    contenido = cliente.post(reverse("upload"), datos, follow=True).content.decode()

    assert "Elegí el lote principal" in contenido
    assert ArchivosImportados.objects.exclude(pk=principal.pk).count() == 0


def test_complementario_admite_motivo_vacio(cliente, estados):
    principal = _cargar(cliente, [_comedor("A", estados).pk], "5", "EX-P-05")
    otro = _comedor("B", estados)
    lote, contenido = _subir(cliente, [otro.pk], "5", "EX-C-05", principal, motivo="")
    assert lote is not None, contenido
    _importar(cliente, lote)
    assert lote.importacion_completada
    assert lote.lote_principal_id == principal.pk
    assert lote.motivo_complementario == ""


def test_fila_de_otro_periodo_es_error(cliente, estados):
    comedor = _comedor("A", estados)
    otro = _comedor("B", estados)
    contenido = (
        _csv([comedor.pk], "5", "EX-P-05")
        + _csv([otro.pk], "6", "EX-P-05").split(b"\n", 1)[1]
    )
    cliente.post(
        reverse("upload"),
        {
            "file": SimpleUploadedFile("m.csv", contenido, content_type="text/csv"),
            "delimiter": ";",
            "has_header": True,
        },
    )

    lote = ArchivosImportados.objects.get()
    assert (lote.count_exitos, lote.count_errores) == (1, 1)
    assert "no coincide con el período del lote (05/2026)" in (
        ErroresImportacion.objects.get(archivo_importado=lote).mensaje
    )


def test_archivo_sin_periodo_se_rechaza(cliente, estados):
    comedor = _comedor("A", estados)
    contenido = _csv([comedor.pk], "", "EX-SIN")

    respuesta = cliente.post(
        reverse("upload"),
        {
            "file": SimpleUploadedFile("s.csv", contenido, content_type="text/csv"),
            "delimiter": ";",
            "has_header": True,
        },
        follow=True,
    )

    assert "No se pudo identificar el período" in respuesta.content.decode()
    assert not ArchivosImportados.objects.exists()


def test_ca16_deshacer_la_principal_reabre_el_periodo_y_revierte_ausencias(
    cliente, estados
):
    presente = _comedor("Presente", estados)
    ausente = _comedor("Ausente", estados)
    _cargar(cliente, [presente.pk], "5", "EX-P-05")
    ausente.refresh_from_db()
    estado_previo = (ausente.ultimo_estado_id, ausente.mes_ejecucion)
    junio = _cargar(cliente, [presente.pk], "6", "EX-P-06")
    assert _estado(ausente) == (ACTIVO, EN_PROCESO_RENOVACION)

    cliente.post(reverse("borrar_datos_importados", kwargs={"id_archivo": junio.pk}))

    ausente.refresh_from_db()
    assert (ausente.ultimo_estado_id, ausente.mes_ejecucion) == estado_previo
    assert not PeriodoPago.objects.get(ano=2026, mes=5).cerrado
    assert not ExpedientePago.objects.filter(expediente_pago="EX-P-06").exists()


@pytest.mark.parametrize("motivo", ["otro_principal", "sin_periodo"])
def test_no_se_deshace_una_principal_historica_que_no_se_podria_reimportar(
    cliente, estados, motivo
):
    comedor = _comedor("A", estados)
    lote = _cargar(cliente, [comedor.pk], "5", "EX-P-05")
    estado_previo = _estado(comedor)
    if motivo == "otro_principal":
        ArchivosImportados.objects.create(
            archivo="importados/otra-principal.csv",
            usuario=lote.usuario,
            importacion_completada=True,
            periodo=lote.periodo,
            tipo_lote=TIPO_LOTE_PRINCIPAL,
        )
    else:
        ArchivosImportados.objects.filter(pk=lote.pk).update(periodo=None)

    contenido = cliente.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": lote.pk}),
        follow=True,
    ).content.decode()

    assert "no se podría volver a importar" in contenido
    lote.refresh_from_db()
    assert lote.importacion_completada
    assert ExpedientePago.objects.filter(expediente_pago="EX-P-05").exists()
    assert _estado(comedor) == estado_previo


def test_ca17_principal_con_complementario_importado_no_se_deshace(cliente, estados):
    comedor = _comedor("A", estados)
    otro = _comedor("B", estados)
    principal = _cargar(cliente, [comedor.pk], "5", "EX-P-05")
    complementario = _cargar(cliente, [otro.pk], "5", "EX-C-05", principal)

    contenido = cliente.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": principal.pk}),
        follow=True,
    ).content.decode()

    principal.refresh_from_db()
    assert principal.importacion_completada
    assert "Primero deshacé sus complementarios" in contenido

    cliente.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": complementario.pk})
    )
    cliente.post(
        reverse("borrar_datos_importados", kwargs={"id_archivo": principal.pk})
    )
    principal.refresh_from_db()
    assert not principal.importacion_completada


def test_ca19_comedor_de_otro_programa_no_cambia(cliente, estados):
    alimentar = _comedor("Alimentar", estados)
    otro_programa = _comedor("Otro", estados, programa_id=3)
    historial = otro_programa.historial_estados.count()
    _cargar(cliente, [alimentar.pk], "5", "EX-P-05")
    _cargar(cliente, [alimentar.pk], "6", "EX-P-06")

    assert otro_programa.historial_estados.count() == historial
    assert _estado(otro_programa) == (ACTIVO, EN_EJECUCION)


def test_migracion_asigna_periodos_y_deja_abierto_solo_el_ultimo(cliente):
    usuario = User.objects.get(username="lotes")
    julio = ArchivosImportados.objects.create(
        archivo="importados/julio.csv",
        usuario=usuario,
        mes_pago="julio",
        ano_pago="2025",
        importacion_completada=True,
    )
    agosto = ArchivosImportados.objects.create(
        archivo="importados/agosto.csv",
        usuario=usuario,
        mes_pago="08",
        ano_pago="2025",
        importacion_completada=True,
    )
    borrador = ArchivosImportados.objects.create(
        archivo="importados/borrador.csv",
        usuario=usuario,
        mes_pago="septiembre",
        ano_pago="2025",
    )
    sin_periodo = ArchivosImportados.objects.create(
        archivo="importados/sin.csv", usuario=usuario
    )
    migracion = importlib.import_module(
        "importarexpediente.migrations.0019_periodo_pago_tipo_lote"
    )

    antes = timezone.now()
    migracion.asignar_periodos(django_apps, None)

    for lote in (julio, agosto, borrador, sin_periodo):
        lote.refresh_from_db()
    assert str(julio.periodo) == "07/2025" and julio.periodo.cerrado_en >= antes
    assert str(agosto.periodo) == "08/2025" and not agosto.periodo.cerrado
    assert str(borrador.periodo) == "09/2025" and not borrador.periodo.cerrado
    assert sin_periodo.periodo is None
    assert julio.tipo_lote == TIPO_LOTE_PRINCIPAL
