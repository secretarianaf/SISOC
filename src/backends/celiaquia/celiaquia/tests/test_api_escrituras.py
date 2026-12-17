"""Escrituras de la API REST de Celiaquia.

El foco esta en lo que la maqueta de React va a ejercitar y en lo que puede
romperse en silencio: que cada accion delegue en su service, que los permisos
por rol se respeten y que las reglas de transicion sean las mismas que aplica
la pantalla.
"""

from datetime import date
from unittest.mock import patch

import pytest
from django.contrib.auth.models import Permission, User
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import ValidationError as DjangoValidationError
from django.urls import reverse

from celiaquia.models import (
    EstadoExpediente,
    EstadoLegajo,
    Expediente,
    ExpedienteCiudadano,
    ProvinciaCupo,
    RevisionTecnico,
)
from ciudadanos.models import Ciudadano
from core.models import Localidad, Municipio, Provincia
from users.models import Profile, ProfileTerritorialScope

pytestmark = pytest.mark.django_db


def _grant(user, codename, model, name=None):
    content_type = ContentType.objects.get_for_model(model)
    perm, _ = Permission.objects.get_or_create(
        codename=codename,
        content_type=content_type,
        defaults={"name": name or codename},
    )
    user.user_permissions.add(perm)


def _coordinador(username="coord_w"):
    user = User.objects.create_user(username=username, password="pass")
    _grant(user, "view_expediente", Expediente)
    # Como en produccion: la migracion 0006 da dashboard y reporte a quienes
    # ven expedientes, salvo a los estrictamente provinciales.
    _grant(user, "view_cupo_dashboard", Expediente)
    _grant(user, "view_reporte_provincias", Expediente)
    _grant(user, "role_coordinadorceliaquia", User, name="Coordinador Celiaquia")
    return user


def _tecnico(username="tecnico_w"):
    user = User.objects.create_user(username=username, password="pass")
    _grant(user, "view_expediente", Expediente)
    _grant(user, "role_tecnicoceliaquia", User, name="Tecnico Celiaquia")
    return user


def _provincial(username, provincia):
    user = User.objects.create_user(username=username, password="pass")
    _grant(user, "view_expediente", Expediente)
    _grant(user, "role_provinciaceliaquia", User, name="Provincia Celiaquia")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    return user


@pytest.fixture
def territorio():
    provincia = Provincia.objects.create(nombre="Buenos Aires")
    municipio = Municipio.objects.create(nombre="La Plata", provincia=provincia)
    localidad = Localidad.objects.create(nombre="Tolosa", municipio=municipio)
    return provincia, municipio, localidad


def _expediente_con_legajo(owner, territorio, doc, sufijo, estado="EN_CARGA"):
    provincia, municipio, localidad = territorio
    estado_exp, _ = EstadoExpediente.objects.get_or_create(nombre=estado)
    estado_legajo, _ = EstadoLegajo.objects.get_or_create(nombre="CARGADO")
    expediente = Expediente.objects.create(
        usuario_provincia=owner, estado=estado_exp, numero_expediente=f"EX-{sufijo}"
    )
    ciudadano = Ciudadano.objects.create(
        apellido="Perez",
        nombre="Ana",
        documento=doc,
        fecha_nacimiento=date(1990, 1, 1),
        provincia=provincia,
        municipio=municipio,
        localidad=localidad,
    )
    legajo = ExpedienteCiudadano.objects.create(
        expediente=expediente, ciudadano=ciudadano, estado=estado_legajo
    )
    return expediente, legajo


# --- Alta y edicion de expedientes -----------------------------------------


def test_provincial_crea_expediente_por_la_api(client, territorio):
    owner = _provincial("prov_crea", territorio[0])
    EstadoExpediente.objects.get_or_create(nombre="CREADO")
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-expediente-list"),
        {"numero_expediente": "EX-NUEVO", "observaciones": "carga inicial"},
    )

    assert response.status_code == 201
    creado = Expediente.objects.get(pk=response.json()["id"])
    # El expediente queda a nombre de quien lo crea: eso define su alcance.
    assert creado.usuario_provincia == owner
    assert creado.estado.nombre == "CREADO"


def test_el_alta_delega_en_el_service(client, territorio):
    owner = _provincial("prov_delega", territorio[0])
    EstadoExpediente.objects.get_or_create(nombre="CREADO")
    client.force_login(owner)

    with patch(
        "celiaquia.api_views.ExpedienteService.create_expediente"
    ) as create_mock:
        create_mock.return_value = _expediente_con_legajo(
            owner, territorio, "30999111", "SRV"
        )[0]
        client.post(reverse("celiaquia-expediente-list"), {"observaciones": "x"})

    assert create_mock.called


def test_no_se_editan_metadatos_fuera_de_creado(client, territorio):
    owner = _provincial("prov_edita", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "30111222", "ED", estado="EN_ESPERA"
    )
    client.force_login(owner)

    response = client.patch(
        reverse("celiaquia-expediente-detail", kwargs={"pk": expediente.pk}),
        {"observaciones": "tarde"},
        content_type="application/json",
    )

    assert response.status_code == 400


def test_solo_coordinacion_elimina_expedientes(client, territorio):
    owner = _provincial("prov_borra", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "30111333", "DEL")
    client.force_login(owner)

    response = client.delete(
        reverse("celiaquia-expediente-detail", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 403


# --- Recepcion --------------------------------------------------------------


def test_coordinacion_recepciona_un_expediente_confirmado(client, territorio):
    owner = _provincial("prov_recep", territorio[0])
    coord = _coordinador("coord_recep")
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "30111444", "REC", estado="CONFIRMACION_DE_ENVIO"
    )
    EstadoExpediente.objects.get_or_create(nombre="RECEPCIONADO")
    client.force_login(coord)

    response = client.post(
        reverse("celiaquia-expediente-recepcionar", kwargs={"pk": expediente.pk})
    )

    expediente.refresh_from_db()
    assert response.status_code == 200
    assert expediente.estado.nombre == "RECEPCIONADO"


def test_no_se_recepciona_un_expediente_en_otro_estado(client, territorio):
    owner = _provincial("prov_recep2", territorio[0])
    coord = _coordinador("coord_recep2")
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "30111555", "REC2", estado="EN_CARGA"
    )
    client.force_login(coord)

    response = client.post(
        reverse("celiaquia-expediente-recepcionar", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 400


def test_la_provincia_no_recepciona(client, territorio):
    owner = _provincial("prov_recep3", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "30111666", "REC3", estado="CONFIRMACION_DE_ENVIO"
    )
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-expediente-recepcionar", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 403


# --- Revision tecnica -------------------------------------------------------


def test_coordinacion_aprueba_un_legajo(client, territorio):
    owner = _provincial("prov_rev", territorio[0])
    coord = _coordinador("coord_rev")
    _, legajo = _expediente_con_legajo(
        owner, territorio, "30111777", "REV", estado="ASIGNADO"
    )
    client.force_login(coord)

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "APROBAR"},
        content_type="application/json",
    )

    legajo.refresh_from_db()
    assert response.status_code == 200
    assert legajo.revision_tecnico == RevisionTecnico.APROBADO
    # Un legajo aprobado no puede quedar con RENAPER sin validar.
    assert legajo.estado_validacion_renaper == 1


def test_no_se_revisa_dos_veces_un_legajo_aprobado(client, territorio):
    owner = _provincial("prov_rev2", territorio[0])
    coord = _coordinador("coord_rev2")
    _, legajo = _expediente_con_legajo(owner, territorio, "30111888", "REV2")
    legajo.revision_tecnico = RevisionTecnico.APROBADO
    legajo.save(update_fields=["revision_tecnico"])
    client.force_login(coord)

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "RECHAZAR"},
        content_type="application/json",
    )

    assert response.status_code == 400


def test_la_provincia_no_aprueba_legajos(client, territorio):
    owner = _provincial("prov_rev3", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "30111999", "REV3")
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "APROBAR"},
        content_type="application/json",
    )

    assert response.status_code == 403


def test_el_tecnico_no_asignado_no_revisa(client, territorio):
    """404 y no 403: el legajo no entra en el alcance del tecnico.

    El alcance se aplica en `get_queryset()`, asi que un expediente que no le
    fue asignado no existe para el. Responder 403 confirmaria que existe.
    """

    owner = _provincial("prov_rev4", territorio[0])
    tecnico = _tecnico("tecnico_suelto")
    _, legajo = _expediente_con_legajo(owner, territorio, "30112111", "REV4")
    client.force_login(tecnico)

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "APROBAR"},
        content_type="application/json",
    )

    assert response.status_code == 404
    legajo.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.PENDIENTE


def test_una_accion_invalida_no_toca_el_legajo(client, territorio):
    owner = _provincial("prov_rev5", territorio[0])
    coord = _coordinador("coord_rev5")
    _, legajo = _expediente_con_legajo(owner, territorio, "30112222", "REV5")
    client.force_login(coord)

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "ARCHIVAR"},
        content_type="application/json",
    )

    legajo.refresh_from_db()
    assert response.status_code == 400
    assert legajo.revision_tecnico == RevisionTecnico.PENDIENTE


# --- Cupos ------------------------------------------------------------------


def test_coordinacion_configura_el_cupo_de_una_provincia(client, territorio):
    coord = _coordinador("coord_cupo")
    provincia = territorio[0]
    client.force_login(coord)

    response = client.post(
        reverse("celiaquia-cupo-configurar", kwargs={"provincia_id": provincia.pk}),
        {"total_asignado": 500},
        content_type="application/json",
    )

    assert response.status_code == 200
    assert ProvinciaCupo.objects.get(provincia=provincia).total_asignado == 500


def test_configurar_cupo_crea_el_registro_si_no_existia(client, territorio):
    coord = _coordinador("coord_cupo2")
    provincia = territorio[0]
    assert not ProvinciaCupo.objects.filter(provincia=provincia).exists()
    client.force_login(coord)

    client.post(
        reverse("celiaquia-cupo-configurar", kwargs={"provincia_id": provincia.pk}),
        {"total_asignado": 10},
        content_type="application/json",
    )

    assert ProvinciaCupo.objects.filter(provincia=provincia).exists()


def test_la_provincia_no_configura_su_propio_cupo(client, territorio):
    owner = _provincial("prov_cupo", territorio[0])
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-cupo-configurar", kwargs={"provincia_id": territorio[0].pk}),
        {"total_asignado": 999},
        content_type="application/json",
    )

    assert response.status_code == 403


def test_la_baja_de_cupo_delega_en_el_service(client, territorio):
    owner = _provincial("prov_baja", territorio[0])
    coord = _coordinador("coord_baja")
    _, legajo = _expediente_con_legajo(owner, territorio, "30112333", "BAJA")
    client.force_login(coord)

    with patch("celiaquia.api_views.CupoService.liberar_slot") as liberar:
        response = client.post(
            reverse("celiaquia-cupo-baja-legajo", kwargs={"legajo_id": legajo.pk}),
            {"motivo": "baja solicitada"},
            content_type="application/json",
        )

    assert response.status_code == 200
    assert liberar.called
    assert liberar.call_args.kwargs["motivo"] == "baja solicitada"


def test_el_error_del_service_de_cupo_se_traduce_a_400(client, territorio):
    owner = _provincial("prov_susp", territorio[0])
    coord = _coordinador("coord_susp")
    _, legajo = _expediente_con_legajo(owner, territorio, "30112444", "SUSP")
    client.force_login(coord)

    with patch(
        "celiaquia.api_views.CupoService.suspender_slot",
        side_effect=DjangoValidationError("El legajo no esta dentro del cupo."),
    ):
        response = client.post(
            reverse("celiaquia-cupo-suspender-legajo", kwargs={"legajo_id": legajo.pk}),
            {},
            content_type="application/json",
        )

    assert response.status_code == 400


def test_no_se_opera_el_cupo_de_un_legajo_fuera_de_alcance(client, territorio):
    otra_provincia = Provincia.objects.create(nombre="Salta")
    otro_municipio = Municipio.objects.create(
        nombre="Capital", provincia=otra_provincia
    )
    otra_localidad = Localidad.objects.create(nombre="Centro", municipio=otro_municipio)
    ajeno_owner = _provincial("prov_ajena", otra_provincia)
    _, legajo_ajeno = _expediente_con_legajo(
        ajeno_owner,
        (otra_provincia, otro_municipio, otra_localidad),
        "30112555",
        "AJENO",
    )
    propio = _provincial("prov_propia", territorio[0])
    client.force_login(propio)

    response = client.post(
        reverse("celiaquia-cupo-baja-legajo", kwargs={"legajo_id": legajo_ajeno.pk}),
        {},
        content_type="application/json",
    )

    # 403 por rol antes que 404: el provincial no gestiona cupo en ningun caso.
    assert response.status_code == 403


# --- Pagos ------------------------------------------------------------------


def test_la_creacion_de_pago_delega_en_el_service(client, territorio):
    coord = _coordinador("coord_pago")
    client.force_login(coord)

    with patch("celiaquia.api_views.PagoService.crear_expediente_pago") as crear:
        crear.return_value = None
        client.post(
            reverse("celiaquia-pago-list"),
            {"provincia_id": territorio[0].pk, "periodo": "2026-03"},
            content_type="application/json",
        )

    assert crear.called
    assert crear.call_args.kwargs["periodo"] == "2026-03"


def test_la_provincia_no_genera_expedientes_de_pago(client, territorio):
    owner = _provincial("prov_pago", territorio[0])
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-pago-list"),
        {"provincia_id": territorio[0].pk},
        content_type="application/json",
    )

    assert response.status_code == 403


# --- Registros erroneos ----------------------------------------------------
# La logica vive en `registros_erroneos_service`, el mismo que usan las
# pantallas. Estos tests verifican que la API entre por ahi y con los mismos
# permisos: si alguien reimplementara la validacion del lado de la API, la
# pantalla y el endpoint podrian aceptar cosas distintas.


def _registro_erroneo(expediente, fila=3, datos=None):
    from celiaquia.models import RegistroErroneo

    return RegistroErroneo.objects.create(
        expediente=expediente,
        fila_excel=fila,
        datos_raw=datos or {"documento": "123", "nombre": "Ana"},
        campo_error="documento",
        mensaje_error="Documento invalido",
    )


def test_actualizar_registro_erroneo_delega_en_el_service(client, territorio):
    owner = _provincial("prov_reg_upd", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000001", "REG1")
    registro = _registro_erroneo(expediente)
    client.force_login(owner)

    resumen = {
        "creados": 1,
        "errores": 0,
        "errores_detalle": [],
        "excluidos": 0,
        "excluidos_detalle": [],
        "registros_restantes": 0,
        "alerta_resumen": "",
    }
    with (
        patch("celiaquia.services.registros_erroneos_service.actualizar") as actualizar,
        patch(
            "celiaquia.services.registros_erroneos_service.reprocesar",
            return_value=resumen,
        ) as reprocesar,
    ):
        response = client.post(
            reverse(
                "celiaquia-expediente-actualizar-registro-erroneo",
                kwargs={"pk": expediente.pk, "registro_id": registro.pk},
            ),
            {"datos": {"documento": "40000002"}},
            content_type="application/json",
        )

    assert response.status_code == 200
    assert actualizar.called
    assert actualizar.call_args.args[1].pk == registro.pk
    assert reprocesar.call_args.kwargs["registros_ids"] == [registro.pk]
    assert response.json()["creados"] == 1


def test_actualizar_registro_erroneo_devuelve_los_campos_invalidos(client, territorio):
    """Un 400 de DRF con el detalle y los campos que la pantalla resalta."""

    owner = _provincial("prov_reg_inv", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000003", "REG2")
    registro = _registro_erroneo(expediente)
    client.force_login(owner)

    with patch(
        "celiaquia.services.registros_erroneos_service.actualizar",
        side_effect=DjangoValidationError("Fila 3: documento invalido"),
    ):
        response = client.post(
            reverse(
                "celiaquia-expediente-actualizar-registro-erroneo",
                kwargs={"pk": expediente.pk, "registro_id": registro.pk},
            ),
            {"datos": {"documento": "x"}},
            content_type="application/json",
        )

    assert response.status_code == 400
    assert "invalid_fields" in response.json()


def test_reprocesar_registros_erroneos_devuelve_el_resumen(client, territorio):
    owner = _provincial("prov_reg_rep", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000004", "REG3")
    _registro_erroneo(expediente)
    client.force_login(owner)

    resumen = {
        "creados": 2,
        "errores": 1,
        "errores_detalle": ["Fila 5: documento invalido"],
        "excluidos": 0,
        "excluidos_detalle": [],
        "registros_restantes": 1,
        "alerta_resumen": "Importacion procesada.",
    }
    with patch(
        "celiaquia.services.registros_erroneos_service.reprocesar", return_value=resumen
    ) as reprocesar:
        response = client.post(
            reverse(
                "celiaquia-expediente-reprocesar-registros-erroneos",
                kwargs={"pk": expediente.pk},
            )
        )

    assert response.status_code == 200
    assert reprocesar.called
    assert response.json()["creados"] == 2
    assert response.json()["registros_restantes"] == 1


def test_reprocesar_sin_registros_da_400(client, territorio):
    owner = _provincial("prov_reg_vacio", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000005", "REG4")
    client.force_login(owner)

    response = client.post(
        reverse(
            "celiaquia-expediente-reprocesar-registros-erroneos",
            kwargs={"pk": expediente.pk},
        )
    )

    assert response.status_code == 400


def test_eliminar_registro_erroneo(client, territorio):
    owner = _provincial("prov_reg_del", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000006", "REG5")
    registro = _registro_erroneo(expediente)
    client.force_login(owner)

    response = client.delete(
        reverse(
            "celiaquia-expediente-eliminar-registro-erroneo",
            kwargs={"pk": expediente.pk, "registro_id": registro.pk},
        )
    )

    assert response.status_code == 200


def test_el_tecnico_no_gestiona_registros_erroneos(client, territorio):
    """Mismo permiso que la pantalla: el tecnico revisa legajos, no importa."""

    owner = _provincial("prov_reg_dueno", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000007", "REG6")
    registro = _registro_erroneo(expediente)
    client.force_login(_tecnico("tecnico_reg"))

    response = client.post(
        reverse(
            "celiaquia-expediente-actualizar-registro-erroneo",
            kwargs={"pk": expediente.pk, "registro_id": registro.pk},
        ),
        {"datos": {"documento": "1"}},
        content_type="application/json",
    )

    # 404 y no 403: el alcance se aplica en el queryset, asi que la API no
    # confirma que el expediente exista.
    assert response.status_code in (403, 404)


# --- Comentarios tecnicos, subsanacion y lookups ---------------------------
# Todo delega en el service que ya usaban las pantallas. Lo que se verifica aca
# es el permiso, que es donde una API nueva puede abrir datos sin querer.


def test_los_comentarios_internos_no_se_exponen_a_la_provincia(client, territorio):
    """Un usuario territorial no ve el panel interno, aunque acumule permisos.

    Es la regla de `exigir_acceso_nacion_a_comentarios`: los comentarios se
    publican recien al subsanar o rechazar.
    """

    owner = _provincial("prov_coment", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000010", "COM1")
    client.force_login(owner)

    response = client.get(
        reverse("celiaquia-legajo-comentarios", kwargs={"pk": legajo.pk})
    )

    assert response.status_code == 403


def test_el_coordinador_lee_el_historial_de_comentarios(client, territorio):
    owner = _provincial("prov_coment_2", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000011", "COM2")
    client.force_login(_coordinador("coord_coment"))

    response = client.get(
        reverse("celiaquia-legajo-comentarios", kwargs={"pk": legajo.pk})
    )

    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_crear_comentario_tecnico_delega_en_el_service(client, territorio):
    owner = _provincial("prov_coment_3", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000012", "COM3")
    client.force_login(_coordinador("coord_coment_3"))

    with patch(
        "celiaquia.services.comentarios_tecnicos_service.ComentariosTecnicosService.registrar"
    ) as registrar:
        registrar.return_value = None
        client.post(
            reverse(
                "celiaquia-legajo-crear-comentario-tecnico", kwargs={"pk": legajo.pk}
            ),
            {
                "tipo_documento": "DNI",
                "tiene_observaciones": "SI",
                "observacion_libre": "falta el dorso",
            },
        )

    assert registrar.called
    assert registrar.call_args.kwargs["tipo_documento"] == "DNI"


def test_motivo_preview_devuelve_lineas_y_texto(client, territorio):
    owner = _provincial("prov_motivo", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000013", "MOT1")
    client.force_login(_coordinador("coord_motivo"))

    response = client.get(
        reverse("celiaquia-legajo-motivo-preview", kwargs={"pk": legajo.pk})
    )

    assert response.status_code == 200
    assert set(response.json()) == {"opciones", "tiene_observaciones"}


def test_responder_subsanacion_exige_subsanacion_activa(client, territorio):
    """Mismo guard que la pantalla: sin subsanación activa, 400 y no 500."""

    from django.core.files.uploadedfile import SimpleUploadedFile

    owner = _provincial("prov_subs", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000014", "SUB1")
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-responder-subsanacion", kwargs={"pk": legajo.pk}),
        {"archivos": SimpleUploadedFile("evidencia.pdf", b"contenido")},
    )

    assert response.status_code in (400, 403)


def test_las_localidades_se_acotan_a_la_provincia_del_expediente(client, territorio):
    """El desplegable solo puede ofrecer lo que el validador acepta.

    El validador resuelve municipio y localidad contra la provincia del
    expediente. Ofrecer las del pais entero hacia que el usuario eligiera una
    valida a la vista y el guardado fallara con "municipio N no encontrado".
    """

    provincia, _municipio, localidad = territorio
    otra = Provincia.objects.create(nombre="Salta")
    otro_municipio = Municipio.objects.create(nombre="Cafayate", provincia=otra)
    Localidad.objects.create(nombre="Animaná", municipio=otro_municipio)

    owner = _provincial("prov_loc", provincia)
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000040", "LOC1")
    client.force_login(owner)

    response = client.get(
        reverse("celiaquia-expediente-localidades", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 200
    nombres = {fila["localidad_nombre"] for fila in response.json()}
    assert localidad.nombre in nombres
    assert "Animaná" not in nombres


def test_los_municipios_coinciden_con_los_que_acepta_el_validador(client, territorio):
    provincia, municipio, _localidad = territorio
    otra = Provincia.objects.create(nombre="Chubut")
    Municipio.objects.create(nombre="Rawson", provincia=otra)

    owner = _provincial("prov_muni", provincia)
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000041", "MUN1")
    client.force_login(owner)

    response = client.get(
        reverse("celiaquia-expediente-municipios", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 200
    nombres = {fila["nombre"] for fila in response.json()}
    assert municipio.nombre in nombres
    assert "Rawson" not in nombres


def test_la_plantilla_de_excel_se_descarga(client, territorio):
    client.force_login(_coordinador("coord_plantilla"))

    response = client.get(reverse("celiaquia-expediente-plantilla-excel"))

    assert response.status_code == 200
    assert "spreadsheetml" in response["Content-Type"]


def test_el_excel_masivo_solo_lo_descarga_coordinacion(client, territorio):
    owner = _provincial("prov_excel", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000015", "XLS1")
    client.force_login(owner)

    response = client.get(
        reverse("celiaquia-expediente-excel-masivo", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 403


# --- Validacion RENAPER ----------------------------------------------------
# La consulta real se mockea: lo que se prueba es que la API entre por el mismo
# service que la pantalla y que traduzca bien los errores de negocio.


def test_validar_renaper_solo_tecnica_o_coordinacion(client, territorio):
    owner = _provincial("prov_renaper", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000020", "REN1")
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-validar-renaper", kwargs={"pk": legajo.pk})
    )

    assert response.status_code == 403


def test_validar_renaper_devuelve_la_comparacion(client, territorio):
    owner = _provincial("prov_renaper_2", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000021", "REN2")
    client.force_login(_coordinador("coord_renaper"))

    payload = {
        "success": True,
        "datos_provincia": {"nombre": "Ana"},
        "datos_renaper": {"nombre": "ANA"},
        "datos_ejemplar": {},
        "ciudadano_nombre": "Ana Perez",
        "documento": "40000021",
    }
    with patch(
        "celiaquia.services.validacion_renaper_service.consultar",
        return_value=(payload, 200),
    ) as consultar:
        response = client.post(
            reverse("celiaquia-legajo-validar-renaper", kwargs={"pk": legajo.pk})
        )

    assert response.status_code == 200
    assert consultar.called
    assert response.json()["datos_renaper"] == {"nombre": "ANA"}


def test_un_error_de_renaper_sale_como_400_y_no_como_200(client, territorio):
    """La pantalla devuelve los errores con HTTP 200; la API los traduce."""

    owner = _provincial("prov_renaper_3", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000022", "REN3")
    client.force_login(_coordinador("coord_renaper_3"))

    with patch(
        "celiaquia.services.validacion_renaper_service.consultar",
        return_value=(
            {"success": False, "error": "El ciudadano no tiene documento cargado"},
            200,
        ),
    ):
        response = client.post(
            reverse("celiaquia-legajo-validar-renaper", kwargs={"pk": legajo.pk})
        )

    assert response.status_code == 400
    assert "documento" in str(response.json())


def test_guardar_validacion_renaper_subsanar_deja_el_motivo(client, territorio):
    owner = _provincial("prov_renaper_4", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, "40000023", "REN4", estado="ASIGNADO"
    )
    client.force_login(_coordinador("coord_renaper_4"))

    response = client.post(
        reverse(
            "celiaquia-legajo-guardar-validacion-renaper", kwargs={"pk": legajo.pk}
        ),
        {"estado": "3", "comentario": "La foto del DNI no coincide"},
    )

    assert response.status_code == 200
    legajo.refresh_from_db()
    assert legajo.estado_validacion_renaper == 3
    assert legajo.subsanacion_tipo == "RENAPER"
    assert legajo.revision_tecnico == "SUBSANAR"
    assert legajo.subsanacion_motivo == "La foto del DNI no coincide"


def test_guardar_validacion_renaper_rechaza_un_estado_invalido(client, territorio):
    owner = _provincial("prov_renaper_5", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000024", "REN5")
    client.force_login(_coordinador("coord_renaper_5"))

    response = client.post(
        reverse(
            "celiaquia-legajo-guardar-validacion-renaper", kwargs={"pk": legajo.pk}
        ),
        {"estado": "9"},
    )

    assert response.status_code == 400


def test_corregir_una_fila_limpia_el_error_viejo(client, territorio):
    """Al corregir con exito, el mensaje anterior tiene que desaparecer.

    Antes solo se guardaba `datos_raw`: la fila quedaba corregida pero seguia
    mostrando el error viejo, y parecia que el guardado no habia hecho nada.

    Se mockea la validacion a proposito: lo que se prueba es el efecto del
    guardado exitoso, no las reglas de validacion (que tienen sus propios
    tests).
    """

    owner = _provincial("prov_limpia_error", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000030", "LIMPIA")
    registro = _registro_erroneo(expediente)
    assert registro.mensaje_error
    client.force_login(owner)

    # El procesado posterior de la fila tiene sus propios tests.
    with (
        patch(
            "celiaquia.services.registros_erroneos_service._validar_datos_registro_erroneo"
        ),
        patch("celiaquia.services.registros_erroneos_service.reprocesar"),
    ):
        response = client.post(
            reverse(
                "celiaquia-expediente-actualizar-registro-erroneo",
                kwargs={"pk": expediente.pk, "registro_id": registro.pk},
            ),
            {"datos": {"documento": "20333333338"}},
            content_type="application/json",
        )

    assert response.status_code == 200
    registro.refresh_from_db()
    assert registro.mensaje_error == ""
    assert registro.campo_error == ""


def test_una_correccion_invalida_deja_el_motivo(client, territorio):
    """El camino inverso: si sigue mal, el mensaje se actualiza, no se borra."""

    owner = _provincial("prov_error_queda", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000031", "QUEDA")
    registro = _registro_erroneo(expediente)
    client.force_login(owner)

    with patch(
        "celiaquia.services.registros_erroneos_service._validar_datos_registro_erroneo",
        side_effect=DjangoValidationError("Fila 3: documento invalido"),
    ):
        response = client.post(
            reverse(
                "celiaquia-expediente-actualizar-registro-erroneo",
                kwargs={"pk": expediente.pk, "registro_id": registro.pk},
            ),
            {"datos": {"documento": "x"}},
            content_type="application/json",
        )

    assert response.status_code == 400
    registro.refresh_from_db()
    assert "documento invalido" in registro.mensaje_error


# --- Procesamiento del Excel -----------------------------------------------
# Las validaciones del Excel (22: campos obligatorios, CUIL, edad, provincia
# fuera de alcance, y el duplicado por documento contra el resto de los
# expedientes) viven en `ImportacionService` y corren al procesar. Lo que se
# prueba aca es que el front pueda verlas: antes la API descartaba el resumen
# y respondia solo "Expediente procesado".


def test_procesar_devuelve_el_resumen_con_las_exclusiones(client, territorio):
    """Una persona ya cargada en otro expediente no entra, y hay que decirlo.

    No es un registro erroneo: el Excel esta bien. Si el resumen no vuelve, el
    usuario ve "se crearon N legajos" sin saber por que faltan los demas.
    """

    owner = _provincial("prov_procesa", territorio[0])
    expediente, _ = _expediente_con_legajo(owner, territorio, "40000050", "PROC1")
    client.force_login(owner)

    resumen = {
        "creados": 3,
        "errores": 1,
        "excluidos": 2,
        "excluidos_detalle": [
            {
                "fila": 5,
                "documento": "20111111112",
                "nombre": "Ana",
                "apellido": "Perez",
                "motivo": "Ya está dentro del programa en otro expediente",
                "expediente_origen_id": 7,
            },
            {
                "fila": 9,
                "documento": "20111111113",
                "nombre": "Luis",
                "apellido": "Gomez",
                "motivo": "Ya existe en este expediente",
            },
        ],
    }
    with patch(
        "celiaquia.services.expediente_service.ExpedienteService.procesar_expediente",
        return_value=resumen,
    ):
        response = client.post(
            reverse("celiaquia-expediente-procesar", kwargs={"pk": expediente.pk})
        )

    assert response.status_code == 200
    resultado = response.json()["resultado"]
    assert resultado["creados"] == 3
    assert resultado["excluidos"] == 2
    motivos = {e["motivo"] for e in resultado["excluidos_detalle"]}
    assert "Ya está dentro del programa en otro expediente" in motivos
    # El expediente de origen permite ir a ver donde esta cargada la persona.
    assert resultado["excluidos_detalle"][0]["expediente_origen_id"] == 7


def test_procesar_sin_excel_no_rompe_y_explica(client, territorio):
    owner = _provincial("prov_sin_excel", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000051", "PROC2", estado="CREADO"
    )
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-expediente-procesar", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 400
    assert "Excel" in str(response.json())


def test_no_se_puede_procesar_dos_veces_un_expediente(client, territorio):
    """La regla estaba solo en el template: el boton se ocultaba, nada mas.

    Por la API se podia reprocesar un expediente ya cruzado y mandarlo de vuelta
    a EN_ESPERA, perdiendo el avance.
    """

    owner = _provincial("prov_reproc", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000052", "PROC3", estado="CRUCE_FINALIZADO"
    )
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-expediente-procesar", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 400
    detalle = str(response.json())
    assert "CRUCE_FINALIZADO" in detalle
    assert "CREADO" in detalle


def test_el_cruce_exige_que_el_expediente_este_asignado(client, territorio):
    """Subir el cruce antes de asignar tecnico deja el expediente inconsistente."""

    from django.core.files.uploadedfile import SimpleUploadedFile

    from celiaquia.models import AsignacionTecnico

    owner = _provincial("prov_cruce", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000053", "CRU1", estado="CREADO"
    )
    tecnico = _tecnico("tec_cruce")
    AsignacionTecnico.objects.create(expediente=expediente, tecnico=tecnico)
    client.force_login(tecnico)

    response = client.post(
        reverse("celiaquia-expediente-cruce", kwargs={"pk": expediente.pk}),
        {"archivo": SimpleUploadedFile("cruce.xlsx", b"x")},
    )

    assert response.status_code == 400
    assert "ASIGNADO" in str(response.json())


def test_confirmar_subsanacion_cambia_el_estado_del_legajo(client, territorio):
    """Responder sube la evidencia; confirmar es lo que mueve el estado.

    Era el bug reportado: se cargaban los archivos, se enviaba el comentario, y
    el legajo seguia en SUBSANAR, asi que no se podia aprobar ni rechazar.
    """

    from celiaquia.models import RevisionTecnico

    owner = _provincial("prov_confirma", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000060", "SUB2")
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.save(update_fields=["revision_tecnico"])
    # Confirma la provincia, no coordinacion: es quien sube la evidencia.
    client.force_login(owner)

    with patch(
        "celiaquia.services.subsanacion_service.SubsanacionService.exigir_puede_confirmar"
    ):
        response = client.post(
            reverse("celiaquia-legajo-confirmar-subsanacion", kwargs={"pk": legajo.pk})
        )

    assert response.status_code == 200
    legajo.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANADO


def test_confirmar_sin_evidencia_no_mueve_el_estado(client, territorio):
    """Confirmar sin evidencia dejaria al tecnico aprobando algo sin corregir."""

    from celiaquia.models import RevisionTecnico

    owner = _provincial("prov_sin_evidencia", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000061", "SUB3")
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.save(update_fields=["revision_tecnico"])
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-confirmar-subsanacion", kwargs={"pk": legajo.pk})
    )

    assert response.status_code == 400
    legajo.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANAR


def test_coordinacion_no_confirma_subsanacion(client, territorio):
    """La confirmacion es de la provincia: es quien adjunto la evidencia."""

    from celiaquia.models import RevisionTecnico

    owner = _provincial("prov_dueno_subs", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000062", "SUB4")
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.save(update_fields=["revision_tecnico"])
    client.force_login(_coordinador("coord_no_confirma"))

    response = client.post(
        reverse("celiaquia-legajo-confirmar-subsanacion", kwargs={"pk": legajo.pk})
    )

    assert response.status_code == 403
    legajo.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANAR


# --- Cupos por provincia ---------------------------------------------------


def test_el_dashboard_lista_las_provincias_sin_cupo(client, territorio):
    """Sin esto no habia forma de asignarle cupo a una provincia nueva.

    `GET cupos/` solo devuelve los `ProvinciaCupo` que existen. La pantalla
    Django lista **todas** las provincias, con los contadores vacios para las
    que no tienen: es lo que permite configurarlas por primera vez.
    """

    provincia, _m, _l = territorio
    Provincia.objects.create(nombre="Tierra del Fuego")
    client.force_login(_coordinador("coord_cupos"))

    response = client.get(reverse("celiaquia-cupo-dashboard"))

    assert response.status_code == 200
    filas = response.json()
    nombres = {f["provincia"] for f in filas}
    assert provincia.nombre in nombres
    assert "Tierra del Fuego" in nombres
    sin_configurar = [f for f in filas if not f["configurado"]]
    assert sin_configurar
    assert sin_configurar[0]["total_asignado"] is None
    assert sin_configurar[0]["cupo_id"] is None


def test_asignar_cupo_a_una_provincia_sin_configurar(client, territorio):
    from celiaquia.models import ProvinciaCupo

    provincia, _m, _l = territorio
    client.force_login(_coordinador("coord_asigna_cupo"))
    assert not ProvinciaCupo.objects.filter(provincia=provincia).exists()

    response = client.post(
        reverse(
            "celiaquia-cupo-configurar",
            kwargs={"provincia_id": provincia.id},
        ),
        {"total_asignado": 500},
    )

    assert response.status_code == 200
    cupo = ProvinciaCupo.objects.get(provincia=provincia)
    assert cupo.total_asignado == 500

    # Y ahora aparece como configurada en el cuadro.
    filas = client.get(reverse("celiaquia-cupo-dashboard")).json()
    fila = next(f for f in filas if f["provincia_id"] == provincia.id)
    assert fila["configurado"] is True
    assert fila["total_asignado"] == 500


def test_el_cupo_no_puede_superar_el_maximo_de_la_columna(client, territorio):
    """Pasarse hacia que MySQL tirara `Out of range value`: un 500, no un 400.

    El tope sale del `MaxValueValidator` del propio campo, asi que si el modelo
    cambia de tipo el limite lo sigue.
    """

    from celiaquia.services.cupo_service import TOTAL_ASIGNADO_MAXIMO

    provincia, _m, _l = territorio
    client.force_login(_coordinador("coord_tope_cupo"))
    url = reverse("celiaquia-cupo-configurar", kwargs={"provincia_id": provincia.id})

    pasado = client.post(url, {"total_asignado": TOTAL_ASIGNADO_MAXIMO + 1})
    assert pasado.status_code == 400
    assert "total_asignado" in pasado.json()

    # El borde exacto se acepta.
    borde = client.post(url, {"total_asignado": TOTAL_ASIGNADO_MAXIMO})
    assert borde.status_code == 200


def test_el_service_tambien_frena_el_tope(client, territorio):
    """La pantalla Django entra por el service, no por el serializer."""

    from django.core.exceptions import ValidationError as DjangoValidationError

    from celiaquia.services.cupo_service import (
        CupoService,
        TOTAL_ASIGNADO_MAXIMO,
    )

    provincia, _m, _l = territorio
    with pytest.raises(DjangoValidationError):
        CupoService.configurar_total(provincia, TOTAL_ASIGNADO_MAXIMO + 1)


# --- Permisos de modulo y paridad con la pantalla ----------------------------
#
# La API se armo suponiendo que "logueado" equivalia a "autorizado". Estos
# casos fijan que exige lo mismo que las pantallas Django: el permiso de modulo
# de `celiaquia/urls.py` y las reglas por rol y estado de cada vista.


def _provincial_de_otro_programa(username, provincia):
    """Perfil provincial (CDI, VAT) sin ningun permiso de Celiaquia."""

    user = User.objects.create_user(username=username, password="pass")
    profile, _ = Profile.objects.get_or_create(user=user)
    profile.es_usuario_provincial = True
    profile.save()
    ProfileTerritorialScope.objects.create(profile=profile, provincia=provincia)
    return user


@pytest.mark.parametrize(
    "ruta",
    [
        "celiaquia-expediente-list",
        "celiaquia-legajo-list",
        "celiaquia-reporte-list",
        "celiaquia-cupo-list",
        "celiaquia-cupo-movimiento-list",
        "celiaquia-pago-list",
        "celiaquia-estado-expediente-list",
    ],
)
def test_sin_permiso_de_celiaquia_no_se_lee_la_api(client, territorio, ruta):
    client.force_login(_provincial_de_otro_programa("prov_cdi", territorio[0]))

    assert client.get(reverse(ruta)).status_code == 403


def test_sin_permiso_de_celiaquia_no_se_crean_expedientes(client, territorio):
    EstadoExpediente.objects.get_or_create(nombre="CREADO")
    client.force_login(_provincial_de_otro_programa("prov_vat", territorio[0]))

    response = client.post(reverse("celiaquia-expediente-list"), {"observaciones": "x"})

    assert response.status_code == 403
    assert not Expediente.objects.exists()


def test_ver_expedientes_no_alcanza_para_cupos_pagos_ni_reporte(client, territorio):
    """Cada pantalla tiene su permiso; la provincia estricta no tiene cupos."""

    client.force_login(_provincial("prov_solo_exp", territorio[0]))

    assert client.get(reverse("celiaquia-cupo-list")).status_code == 403
    assert client.get(reverse("celiaquia-pago-list")).status_code == 403
    assert client.get(reverse("celiaquia-reporte-list")).status_code == 403


def test_la_provincia_no_elimina_legajos_de_un_expediente_enviado(client, territorio):
    owner = _provincial("prov_eli_env", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, "40000101", "ELI1", estado="ASIGNADO"
    )
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "ELIMINAR"},
        content_type="application/json",
    )

    assert response.status_code == 403
    assert ExpedienteCiudadano.objects.filter(pk=legajo.pk).exists()


def test_la_provincia_elimina_legajos_antes_de_enviar(client, territorio):
    owner = _provincial("prov_eli_ok", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, "40000102", "ELI2", estado="EN_ESPERA"
    )
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-revisar", kwargs={"pk": legajo.pk}),
        {"accion": "ELIMINAR"},
        content_type="application/json",
    )

    assert response.status_code == 200
    assert not ExpedienteCiudadano.objects.filter(pk=legajo.pk).exists()


def test_la_provincia_no_pide_subsanacion(client, territorio):
    owner = _provincial("prov_pide_subs", territorio[0])
    _, legajo = _expediente_con_legajo(owner, territorio, "40000103", "SUB3")
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-solicitar-subsanacion", kwargs={"pk": legajo.pk}),
        {"motivo": "Falta el certificado."},
        content_type="application/json",
    )

    assert response.status_code == 403
    legajo.refresh_from_db()
    assert legajo.revision_tecnico != RevisionTecnico.SUBSANAR


def test_la_provincia_no_carga_documentos_de_un_expediente_enviado(client, territorio):
    from django.core.files.uploadedfile import SimpleUploadedFile

    owner = _provincial("prov_docs_env", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, "40000104", "DOC1", estado="ASIGNADO"
    )
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-legajo-archivos", kwargs={"pk": legajo.pk}),
        {"archivo": SimpleUploadedFile("dni.pdf", b"x"), "slot": 1},
    )

    assert response.status_code == 403
    legajo.refresh_from_db()
    assert not legajo.archivo1


def test_los_documentos_originales_se_bloquean_una_vez_enviado(client, territorio):
    """Como la pantalla: 409, la correccion va como evidencia de subsanacion."""

    from django.core.files.uploadedfile import SimpleUploadedFile

    owner = _provincial("prov_docs_409", territorio[0])
    _, legajo = _expediente_con_legajo(
        owner, territorio, "40000105", "DOC2", estado="ASIGNADO"
    )
    client.force_login(_coordinador("coord_docs_409"))

    response = client.post(
        reverse("celiaquia-legajo-archivos", kwargs={"pk": legajo.pk}),
        {"archivo": SimpleUploadedFile("dni.pdf", b"x"), "slot": 1},
    )

    assert response.status_code == 409


def test_asignar_tecnico_solo_acepta_tecnicos(client, territorio):
    owner = _provincial("prov_asig_user", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000106", "ASI1", estado="RECEPCIONADO"
    )
    otro = User.objects.create_user(username="no_es_tecnico", password="pass")
    client.force_login(_coordinador("coord_asig_user"))

    response = client.post(
        reverse("celiaquia-expediente-asignar-tecnico", kwargs={"pk": expediente.pk}),
        {"tecnico_id": otro.pk},
        content_type="application/json",
    )

    assert response.status_code == 404
    assert not expediente.asignaciones_tecnicos.exists()


def test_asignar_tecnico_exige_expediente_recepcionado(client, territorio):
    owner = _provincial("prov_asig_estado", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000107", "ASI2", estado="CRUCE_FINALIZADO"
    )
    tecnico = _tecnico("tec_asig_estado")
    client.force_login(_coordinador("coord_asig_estado"))

    response = client.post(
        reverse("celiaquia-expediente-asignar-tecnico", kwargs={"pk": expediente.pk}),
        {"tecnico_id": tecnico.pk},
        content_type="application/json",
    )

    assert response.status_code == 400
    expediente.refresh_from_db()
    assert expediente.estado.nombre == "CRUCE_FINALIZADO"


def test_asignaciones_conservan_equipo_y_exigen_quitar_un_tecnico_identificado(
    client, territorio
):
    owner = _provincial("prov_equipo", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000110", "EQUIPO", estado="RECEPCIONADO"
    )
    primero = _tecnico("tecnico_equipo_1")
    segundo = _tecnico("tecnico_equipo_2")
    cliente_coord = _coordinador("coord_equipo")
    client.force_login(cliente_coord)
    args = {"pk": expediente.pk}
    alta = reverse("celiaquia-expediente-asignar-tecnico", kwargs=args)
    baja = reverse("celiaquia-expediente-desasignar-tecnico", kwargs=args)
    legacy = reverse("expediente_asignar_tecnico", kwargs=args)
    detalle = reverse("celiaquia-expediente-detail", kwargs=args)

    assert client.post(alta, {"tecnico_id": primero.pk}).status_code == 200
    assert (
        client.post(
            legacy, {"tecnico_id": segundo.pk}, HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        ).status_code
        == 200
    )
    assert set(client.get(detalle).json()["equipo_tecnico"]) == {
        primero.username,
        segundo.username,
    }
    assert client.post(baja).status_code == 400
    assert client.post(baja, {"tecnico_id": primero.pk}).status_code == 200
    assert client.get(detalle).json()["equipo_tecnico"] == [segundo.username]
    assert client.delete(f"{legacy}?tecnico_id={segundo.pk}").status_code == 400
    assert client.get(detalle).json()["equipo_tecnico"] == [segundo.username]

    assert client.post(alta, {"tecnico_id": primero.pk}).status_code == 200
    assert client.delete(f"{legacy}?tecnico_id={segundo.pk}").status_code == 200
    assert client.post(baja, {"tecnico_id": primero.pk}).status_code == 400
    resumen = client.get(detalle).json()
    assert resumen["equipo_tecnico"] == [primero.username]
    assert resumen["estado"] == "ASIGNADO"


def test_no_se_confirma_el_envio_con_registros_erroneos_pendientes(client, territorio):
    from celiaquia.models import RegistroErroneo

    owner = _provincial("prov_conf_err", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000108", "CNF1", estado="EN_ESPERA"
    )
    RegistroErroneo.objects.create(
        expediente=expediente, fila_excel=2, datos_raw={}, mensaje_error="CUIL"
    )
    client.force_login(owner)

    response = client.post(
        reverse("celiaquia-expediente-confirmar-envio", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 400
    assert "registros con errores" in str(response.json())
    expediente.refresh_from_db()
    assert expediente.estado.nombre == "EN_ESPERA"


def test_coordinacion_no_procesa_expedientes_de_la_provincia(client, territorio):
    """`ProcesarExpedienteView`: fuera de admin y provincia, solo los propios."""

    owner = _provincial("prov_proc_ajeno", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000109", "PRO1", estado="CREADO"
    )
    client.force_login(_coordinador("coord_proc_ajeno"))

    response = client.post(
        reverse("celiaquia-expediente-procesar", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 403


def test_la_nomina_sintys_exige_un_expediente_asignado(client, territorio):
    owner = _provincial("prov_sintys", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "40000110", "SIN1", estado="CREADO"
    )
    client.force_login(_coordinador("coord_sintys"))

    response = client.get(
        reverse("celiaquia-expediente-nomina-sintys", kwargs={"pk": expediente.pk})
    )

    assert response.status_code == 400


def test_el_cruce_se_puede_reprocesar_con_el_cruce_finalizado():
    """La pantalla ofrece "Reprocesar cruce" justamente en CRUCE_FINALIZADO."""

    from types import SimpleNamespace

    from celiaquia.services.expediente_service import (  # pylint: disable=no-name-in-module
        ESTADOS_PARA_CRUCE,
        exigir_estado,
    )

    finalizado = SimpleNamespace(estado=SimpleNamespace(nombre="CRUCE_FINALIZADO"))
    exigir_estado(finalizado, ESTADOS_PARA_CRUCE, "subir el cruce")

    creado = SimpleNamespace(estado=SimpleNamespace(nombre="CREADO"))
    with pytest.raises(DjangoValidationError):
        exigir_estado(creado, ESTADOS_PARA_CRUCE, "subir el cruce")


def test_los_titulares_del_cupo_no_hacen_una_consulta_por_legajo(client, territorio):
    from django.db import connection
    from django.test.utils import CaptureQueriesContext

    from celiaquia.models import EstadoCupo, ResultadoSintys

    owner = _provincial("prov_cupo_qc", territorio[0])
    cupo = ProvinciaCupo.objects.create(provincia=territorio[0], total_asignado=100)
    client.force_login(_coordinador("coord_cupo_qc"))
    url = reverse("celiaquia-cupo-ocupados", kwargs={"pk": cupo.pk})

    def _titular(doc):
        _, legajo = _expediente_con_legajo(owner, territorio, doc, doc)
        legajo.revision_tecnico = RevisionTecnico.APROBADO
        legajo.resultado_sintys = ResultadoSintys.MATCH
        legajo.estado_cupo = EstadoCupo.DENTRO
        legajo.es_titular_activo = True
        legajo.rol = ExpedienteCiudadano.ROLE_BENEFICIARIO
        legajo.save()

    _titular("40000111")
    with CaptureQueriesContext(connection) as uno:
        assert len(client.get(url).json()) == 1

    for doc in ("40000112", "40000113", "40000114"):
        _titular(doc)
    with CaptureQueriesContext(connection) as cuatro:
        assert len(client.get(url).json()) == 4

    assert len(cuatro.captured_queries) == len(uno.captured_queries)


def test_finalizar_y_reabrir_expediente_con_historial(client, territorio):
    from celiaquia.models import AsignacionTecnico

    owner = _provincial("prov_final", territorio[0])
    tecnico = _tecnico("tec_final")
    coordinador = _coordinador("coord_final")
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "30912911", "FINAL", estado="CRUCE_FINALIZADO"
    )
    asignacion = AsignacionTecnico.objects.create(
        expediente=expediente, tecnico=tecnico, activa=False
    )
    finalizar = reverse("celiaquia-expediente-finalizar", args=[expediente.pk])
    reabrir = reverse("celiaquia-expediente-reabrir", args=[expediente.pk])
    detalle = reverse("celiaquia-expediente-detail", args=[expediente.pk])

    client.force_login(owner)
    assert client.post(finalizar).status_code == 403
    client.force_login(tecnico)
    assert client.post(finalizar).status_code == 404
    asignacion.activa = True
    asignacion.save(update_fields=["activa"])
    assert client.post(finalizar).status_code == 200
    assert client.get(detalle).json()["estado"] == "FINALIZADO"
    assert client.post(reabrir, {"motivo": "Revisar"}).status_code == 403

    client.force_login(coordinador)
    assert client.post(finalizar).status_code == 400
    assert client.post(reabrir, {"motivo": "  "}).status_code == 400
    assert client.get(detalle).json()["estado"] == "FINALIZADO"
    assert client.post(reabrir, {"motivo": "  Revisar acta  "}).status_code == 200
    assert client.get(detalle).json()["estado"] == "CRUCE_FINALIZADO"
    assert list(
        expediente.historial.values_list("estado_nuevo__nombre", "observaciones")
    ) == [("CRUCE_FINALIZADO", "Revisar acta"), ("FINALIZADO", None)]


def test_finalizado_bloquea_edicion_api_y_vista_sin_bloquear_lectura(
    client, territorio
):
    from celiaquia.models import AsignacionTecnico

    owner = _provincial("prov_lock", territorio[0])
    tecnico = _tecnico("tec_lock")
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, "30912912", "LOCK", estado="FINALIZADO"
    )
    AsignacionTecnico.objects.create(expediente=expediente, tecnico=tecnico)
    client.force_login(tecnico)

    assert (
        client.get(reverse("celiaquia-legajo-detail", args=[legajo.pk])).status_code
        == 200
    )
    assert client.get(reverse("celiaquia-expediente-exportar")).status_code == 200
    assert (
        client.post(
            reverse("celiaquia-legajo-guardar-validacion-renaper", args=[legajo.pk]),
            {"estado": "1"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            reverse("legajo_editar", args=[expediente.pk, legajo.pk]),
            {"nombre": "Cambio"},
        ).status_code
        == 403
    )

    legajo.refresh_from_db()
    assert legajo.estado_validacion_renaper == 0
    assert legajo.ciudadano.nombre == "Ana"


def test_finalizacion_en_detalle_django_sin_react(client, territorio, settings):
    settings.REACT_VERTICALES_ACTIVAS = ()
    owner = _provincial("prov_final_html", territorio[0])
    coordinador = _coordinador("coord_final_html")
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "30912913", "FINAL-HTML", estado="CRUCE_FINALIZADO"
    )
    detalle = reverse("expediente_detail", args=[expediente.pk])
    finalizar = reverse("expediente_finalizar", args=[expediente.pk])
    reabrir = reverse("expediente_reabrir", args=[expediente.pk])
    client.force_login(coordinador)

    assert f'action="{finalizar}"' in client.get(detalle).content.decode()
    assert client.post(finalizar).status_code == 302
    html = client.get(detalle).content.decode()
    assert f'action="{reabrir}"' in html
    assert 'name="motivo"' in html
    assert 'data-mode="reprocess"' not in html
    assert client.post(reabrir, {"motivo": "Control de seguimiento"}).status_code == 302

    expediente.refresh_from_db()
    assert expediente.estado.nombre == "CRUCE_FINALIZADO"


@pytest.mark.parametrize(
    "ruta", ["celiaquia-expediente-cruce", "expediente_cruce_cuit"]
)
def test_coordinacion_puede_subir_cruce_sin_asignacion_tecnica(
    client, territorio, ruta
):
    from django.core.files.uploadedfile import SimpleUploadedFile

    owner = _provincial("prov_cruce_coord", territorio[0])
    expediente, _ = _expediente_con_legajo(
        owner, territorio, "30912914", "CRUCE-COORD", estado="ASIGNADO"
    )
    client.force_login(_coordinador("coord_cruce_sin_asignacion"))
    with patch(
        "celiaquia.services.cruce_service.CruceService.procesar_cruce_por_cuit",
        return_value={"procesados": 1},
    ) as procesar:
        response = client.post(
            reverse(ruta, args=[expediente.pk]),
            {"archivo": SimpleUploadedFile("cruce.xlsx", b"archivo")},
        )
    assert response.status_code == 200
    procesar.assert_called_once()
    assert procesar.call_args.args[0].pk == expediente.pk


@pytest.mark.parametrize(
    ("rol", "estado", "asignado", "permitido"),
    [
        ("provincia", "EN_ESPERA", False, True),
        ("provincia", "CONFIRMACION_DE_ENVIO", False, False),
        ("tecnico", "EN_ESPERA", True, False),
        ("tecnico", "ASIGNADO", False, False),
        ("tecnico", "ASIGNADO", True, True),
        ("tecnico", "FINALIZADO", True, False),
        ("coordinacion", "CREADO", False, True),
        ("coordinacion", "FINALIZADO", False, True),
    ],
)
def test_edicion_datos_legajo_respeta_envio_y_equipo(
    client, territorio, rol, estado, asignado, permitido
):
    from celiaquia.models import AsignacionTecnico
    from core.models import Nacionalidad, Sexo

    owner = _provincial("prov_edita_wanda", territorio[0])
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, "30912915", "EDICION", estado=estado
    )
    if rol == "provincia":
        usuario = owner
    elif rol == "coordinacion":
        usuario = _coordinador("coord_edita_wanda")
    else:
        usuario = _tecnico("tec_edita_wanda")
        if asignado:
            AsignacionTecnico.objects.create(expediente=expediente, tecnico=usuario)
    client.force_login(usuario)
    url = reverse("legajo_editar", args=[expediente.pk, legajo.pk])

    lectura = client.get(url)
    sexo, _ = Sexo.objects.get_or_create(sexo="Femenino")
    nacionalidad, _ = Nacionalidad.objects.get_or_create(nacionalidad="Argentina")
    escritura = client.post(
        url,
        {
            "apellido": "Perez",
            "nombre": "Elena",
            "documento": "20123456783",
            "fecha_nacimiento": "1990-01-01",
            "sexo": sexo.pk,
            "nacionalidad": nacionalidad.pk,
            "localidad": territorio[2].pk,
        },
    )

    assert lectura.status_code == (200 if permitido else 403)
    assert escritura.status_code == (200 if permitido else 403), escritura.content
    legajo.ciudadano.refresh_from_db()
    assert legajo.ciudadano.nombre == ("Elena" if permitido else "Ana")


@pytest.mark.parametrize("primero_renaper", [True, False])
@pytest.mark.parametrize("confirmacion", ["individual", "masiva", "api"])
def test_los_pedidos_tecnico_y_renaper_se_responden_por_separado(
    client, territorio, settings, primero_renaper, confirmacion
):
    from django.core.files.uploadedfile import SimpleUploadedFile

    from celiaquia.models import Subsanacion, SubsanacionEstado

    settings.REACT_VERTICALES_ACTIVAS = ()
    owner = _provincial("prov_subsanaciones_independientes", territorio[0])
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, "30912916", "SUB-INDEPENDIENTES", estado="ASIGNADO"
    )
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.estado_validacion_renaper = 3
    legajo.archivo2 = "pruebas/dni.pdf"
    legajo.archivo3 = "pruebas/diagnostico.pdf"
    legajo.subsanacion_renaper_motivo = "Rectificar RENAPER"
    legajo.save()
    solicitud = Subsanacion.objects.create(legajo=legajo)
    client.force_login(owner)

    renaper = reverse("respuesta_subsanacion_renaper", args=[expediente.pk, legajo.pk])
    tecnica = reverse("subsanacion_responder", args=[expediente.pk, legajo.pk])
    if confirmacion == "api":
        confirmar = reverse("celiaquia-legajo-confirmar-subsanacion", args=[legajo.pk])
    else:
        confirmar = reverse("expediente_confirm_subsanacion", args=[expediente.pk])
    datos = {"legajo_id": legajo.pk} if confirmacion == "individual" else {}

    detalle = client.get(reverse("expediente_detail", args=[expediente.pk]))
    html = detalle.content.decode()
    assert "Subsanación RENAPER" in html
    assert "Rectificar RENAPER" in html
    assert "Subsanación solicitada" in html
    if primero_renaper:
        respuesta = client.post(renaper, {"comentario": "Respuesta RENAPER"})
        assert respuesta.status_code == 200 and respuesta.json()["success"] is True
        legajo.refresh_from_db()
        solicitud.refresh_from_db()
        assert legajo.revision_tecnico == RevisionTecnico.SUBSANAR
        assert solicitud.estado == SubsanacionEstado.PENDIENTE

    respuesta_tecnica = client.post(
        tecnica,
        {
            "archivos": SimpleUploadedFile(
                "correccion.pdf", b"pdf", content_type="application/pdf"
            )
        },
    )
    assert respuesta_tecnica.status_code == 200, respuesta_tecnica.content
    assert client.post(confirmar, datos).status_code == 200
    if not primero_renaper:
        legajo.refresh_from_db()
        assert legajo.revision_tecnico == RevisionTecnico.SUBSANAR
        assert not legajo.subsanacion_renaper_comentario
        respuesta = client.post(renaper, {"comentario": "Respuesta RENAPER"})
        assert respuesta.status_code == 200 and respuesta.json()["success"] is True

    legajo.refresh_from_db()
    solicitud.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANADO
    assert legajo.subsanacion_renaper_comentario == "Respuesta RENAPER"
    assert solicitud.estado == SubsanacionEstado.RESPONDIDA
    assert solicitud.archivos.count() == 1
    assert legajo.archivo2.name == "pruebas/dni.pdf"
    assert legajo.archivo3.name == "pruebas/diagnostico.pdf"


def test_responder_renaper_no_reabre_un_pedido_tecnico_historico(client, territorio):
    from django.utils import timezone

    from celiaquia.models import Subsanacion, SubsanacionEstado

    owner = _provincial("prov_renaper_historial", territorio[0])
    expediente, legajo = _expediente_con_legajo(
        owner, territorio, "30912917", "RENAPER-HISTORIAL", estado="ASIGNADO"
    )
    anterior = Subsanacion.objects.create(
        legajo=legajo, estado=SubsanacionEstado.RESPONDIDA
    )
    legajo.subsanacion_enviada_en = timezone.now()
    legajo.estado_validacion_renaper = 3
    legajo.revision_tecnico = RevisionTecnico.SUBSANAR
    legajo.save()
    client.force_login(owner)

    respuesta = client.post(
        reverse("respuesta_subsanacion_renaper", args=[expediente.pk, legajo.pk]),
        {"comentario": "Respuesta actual"},
    )

    assert respuesta.status_code == 200 and respuesta.json()["success"]
    legajo.refresh_from_db()
    anterior.refresh_from_db()
    assert legajo.revision_tecnico == RevisionTecnico.SUBSANADO
    assert legajo.subsanacion_renaper_comentario == "Respuesta actual"
    assert anterior.estado == SubsanacionEstado.RESPONDIDA
