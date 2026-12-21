"""Personas con identidad reservada: carga en la nómina y tope (issue #2917).

En Abordaje Comunitario (Línea Tradicional / Secos) se carga la "Cantidad de
personas con identidad reservada". No figuran en la nómina, pero ocupan lugar:
el máximo de personas con prestación alimentaria pasa a ser
``personas conveniadas - personas con identidad reservada``.
"""

import re

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.urls import reverse

from ciudadanos.models import Ciudadano
from comedores.forms.comedor_form import NominaExtraForm
from comedores.forms.convenio_pnud_form import (
    PRESTACIONES_APROBADAS_FIELDS,
    ComedorDatosConvenioPnudForm,
    IdentidadReservadaForm,
)
from comedores.models import Comedor, ComedorDatosConvenioPnud, Nomina, Programas
from pwa.services.nomina_service import resumen_cupo_nomina_alimentaria

pytestmark = pytest.mark.django_db

TRADICIONAL = "Abordaje Comunitario - Línea Tradicional"
SECOS = "Abordaje Comunitario - Línea Secos"
ETIQUETA = "Cantidad de personas con identidad reservada"


def _comedor(programa_nombre):
    programa, _ = Programas.objects.get_or_create(
        nombre=programa_nombre, defaults={"usa_admision_para_nomina": False}
    )
    return Comedor.objects.create(nombre="Espacio 2917", programa=programa)


def _form(comedor, instance=None, **data):
    return ComedorDatosConvenioPnudForm(
        data={**{name: 0 for name in PRESTACIONES_APROBADAS_FIELDS}, **data},
        instance=instance,
        comedor=comedor,
    )


def _llenar_nomina(comedor, cantidad, desde=0):
    for indice in range(desde, desde + cantidad):
        Nomina.objects.create(
            comedor=comedor,
            ciudadano=Ciudadano.objects.create(
                nombre="Nombre",
                apellido="Apellido",
                documento=29170000 + indice,
                fecha_nacimiento="1990-01-01",
            ),
            estado=Nomina.ESTADO_ACTIVO,
        )


@pytest.fixture(name="admin_client")
def admin_client_fixture(client):
    client.force_login(
        get_user_model().objects.create_superuser(
            username="admin_2917", password="x", email="admin2917@example.com"
        )
    )
    return client


@pytest.mark.parametrize("programa", [TRADICIONAL, SECOS, "PNUD"])
def test_el_campo_no_se_edita_en_datos_del_convenio(programa):
    form = ComedorDatosConvenioPnudForm(comedor=_comedor(programa))

    assert "personas_identidad_reservada" not in form.fields


def test_sin_completar_se_guarda_cero():
    datos = ComedorDatosConvenioPnud.objects.create(
        comedor=_comedor(SECOS), personas_identidad_reservada=4
    )
    form = IdentidadReservadaForm({"personas_identidad_reservada": ""}, instance=datos)

    assert form.is_valid(), form.errors
    assert form.save().personas_identidad_reservada == 0


@pytest.mark.parametrize("valor", ["abc", "1.5", "-3"])
def test_acepta_solo_numeros_enteros_no_negativos(valor):
    form = IdentidadReservadaForm({"personas_identidad_reservada": valor})

    assert not form.is_valid()
    assert "personas_identidad_reservada" in form.errors


@pytest.mark.parametrize("conveniadas", [10, None])
def test_puede_igualar_a_las_conveniadas_o_cargarse_sin_ellas(conveniadas):
    datos = ComedorDatosConvenioPnud(personas_conveniadas=conveniadas)
    form = IdentidadReservadaForm({"personas_identidad_reservada": 10}, instance=datos)

    assert form.is_valid(), form.errors


def test_las_conveniadas_no_pueden_quedar_por_debajo_de_las_reservadas():
    comedor = _comedor(TRADICIONAL)
    datos = ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=10, personas_identidad_reservada=4
    )

    form = _form(comedor, instance=datos, personas_conveniadas=3)
    assert not form.is_valid()
    assert form.errors["personas_conveniadas"] == [
        "No puede ser menor que la Cantidad de personas con identidad reservada "
        "cargada en la nómina (4)."
    ]

    form = _form(comedor, instance=datos, personas_conveniadas=4)
    assert form.is_valid(), form.errors


def test_el_tope_de_nomina_descuenta_las_identidades_reservadas():
    comedor = _comedor(TRADICIONAL)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=5, personas_identidad_reservada=3
    )
    _llenar_nomina(comedor, 1)

    assert resumen_cupo_nomina_alimentaria(comedor_id=comedor.pk) == {
        "tope": 2,
        "ocupados": 1,
        "completo": False,
        "texto": (
            "1 de 2 lugares ocupados "
            "(5 personas conveniadas, 3 con identidad reservada)"
        ),
    }


def test_el_alta_en_nomina_se_rechaza_al_llegar_al_tope_reducido():
    # El alta web reconoce Abordaje Comunitario por el id del programa.
    programa, _ = Programas.objects.update_or_create(
        pk=3, defaults={"nombre": TRADICIONAL, "usa_admision_para_nomina": False}
    )
    comedor = Comedor.objects.create(nombre="Espacio 2917", programa=programa)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=5, personas_identidad_reservada=3
    )
    datos = {"estado": Nomina.ESTADO_ACTIVO, "asistencia_alimentaria": "on"}

    _llenar_nomina(comedor, 1)
    assert NominaExtraForm(datos, comedor=comedor).is_valid()

    # Con 2 en nómina se llega al tope (5 conveniadas - 3 reservadas), aunque
    # todavía no se alcancen las 5 personas conveniadas.
    _llenar_nomina(comedor, 1, desde=1)
    form = NominaExtraForm(datos, comedor=comedor)
    assert not form.is_valid()
    assert "asistencia_alimentaria" in form.errors


def test_el_tope_nunca_es_negativo():
    comedor = _comedor(SECOS)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=2, personas_identidad_reservada=5
    )

    assert resumen_cupo_nomina_alimentaria(comedor_id=comedor.pk) == {
        "tope": 0,
        "ocupados": 0,
        "completo": True,
        "texto": (
            "0 de 0 lugares ocupados "
            "(2 personas conveniadas, 5 con identidad reservada)"
        ),
    }


def test_sin_personas_conveniadas_sigue_sin_haber_tope():
    comedor = _comedor(SECOS)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=None, personas_identidad_reservada=3
    )

    assert resumen_cupo_nomina_alimentaria(comedor_id=comedor.pk) is None


def _url_guardar(comedor):
    return reverse("nomina_identidad_reservada", args=[comedor.pk])


def _usuario_con(client, *codenames):
    usuario = get_user_model().objects.create_user("usuario_2917", password="x")
    usuario.user_permissions.set(Permission.objects.filter(codename__in=codenames))
    client.force_login(usuario)
    return client


def test_editar_el_convenio_conserva_el_dato(admin_client):
    comedor = _comedor(TRADICIONAL)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=8, personas_identidad_reservada=3
    )
    url = reverse("comedor_convenio_pnud", args=[comedor.pk])

    assert "identidad reservada" not in admin_client.get(url).content.decode()

    respuesta = admin_client.post(
        url,
        {
            **{name: 0 for name in PRESTACIONES_APROBADAS_FIELDS},
            "personas_conveniadas": 9,
            "personas_identidad_reservada": 7,
        },
    )

    assert respuesta.status_code == 302
    datos = ComedorDatosConvenioPnud.objects.get(comedor=comedor)
    assert datos.personas_conveniadas == 9
    assert datos.personas_identidad_reservada == 3


@pytest.mark.parametrize("programa", [TRADICIONAL, SECOS])
def test_la_nomina_muestra_y_guarda_el_dato(admin_client, programa):
    comedor = _comedor(programa)
    datos = ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=8, nro_convenio="C-1"
    )
    url_nomina = reverse("nomina_directa_ver", args=[comedor.pk])

    respuesta = admin_client.post(
        _url_guardar(comedor), {"personas_identidad_reservada": 3}
    )

    assert respuesta.status_code == 200
    assert respuesta.json() == {"success": True}
    datos.refresh_from_db()
    assert datos.personas_identidad_reservada == 3
    assert (datos.personas_conveniadas, datos.nro_convenio) == (8, "C-1")
    html = admin_client.get(url_nomina).content.decode()
    assert f"{ETIQUETA}: <strong>3</strong>" in html
    assert 'id="identidadReservadaModal"' in html
    # Sin defer el script corre antes de que exista el modal.
    assert re.search(r'nomina_identidad_reservada[^">]*\.js" defer', html)
    assert f'action="{_url_guardar(comedor)}"' in html


def test_guardar_mas_que_las_conveniadas_se_rechaza(admin_client):
    comedor = _comedor(TRADICIONAL)
    datos = ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=10, personas_identidad_reservada=2
    )

    respuesta = admin_client.post(
        _url_guardar(comedor), {"personas_identidad_reservada": 11}
    )

    assert respuesta.status_code == 400
    assert respuesta.json() == {
        "success": False,
        "message": "No puede superar la cantidad de Personas Conveniadas (10).",
    }
    datos.refresh_from_db()
    assert datos.personas_identidad_reservada == 2


def test_ver_la_nomina_sin_convenio_cargado_muestra_cero_y_no_escribe(admin_client):
    comedor = _comedor(SECOS)

    html = admin_client.get(reverse("nomina_directa_ver", args=[comedor.pk])).content

    assert f"{ETIQUETA}: <strong>0</strong>" in html.decode()
    assert not ComedorDatosConvenioPnud.objects.filter(comedor=comedor).exists()

    admin_client.post(_url_guardar(comedor), {"personas_identidad_reservada": 2})
    datos = ComedorDatosConvenioPnud.objects.get(comedor=comedor)
    assert datos.personas_identidad_reservada == 2


def test_la_nomina_de_otros_programas_no_tiene_el_dato(admin_client):
    comedor = _comedor("PNUD")

    html = admin_client.get(reverse("nomina_directa_ver", args=[comedor.pk])).content
    respuesta = admin_client.post(
        _url_guardar(comedor), {"personas_identidad_reservada": 2}
    )

    assert "identidad reservada" not in html.decode()
    assert respuesta.status_code == 404
    assert not ComedorDatosConvenioPnud.objects.filter(comedor=comedor).exists()


def test_sin_permiso_de_editar_comedor_el_dato_es_de_solo_lectura(client):
    comedor = _comedor(TRADICIONAL)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=8, personas_identidad_reservada=3
    )
    _usuario_con(client, "view_nomina", "add_nomina", "change_nomina")

    html = client.get(reverse("nomina_directa_ver", args=[comedor.pk])).content.decode()
    respuesta = client.post(_url_guardar(comedor), {"personas_identidad_reservada": 1})

    assert f"{ETIQUETA}: <strong>3</strong>" in html
    assert "identidadReservadaModal" not in html
    assert respuesta.status_code == 403
    assert (
        ComedorDatosConvenioPnud.objects.get(
            comedor=comedor
        ).personas_identidad_reservada
        == 3
    )


def test_guardar_solo_acepta_post(admin_client):
    assert admin_client.get(_url_guardar(_comedor(SECOS))).status_code == 405


@pytest.mark.parametrize("programa", [TRADICIONAL, SECOS])
def test_el_legajo_muestra_el_dato_solo_en_nomina(admin_client, programa):
    comedor = _comedor(programa)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=8, personas_identidad_reservada=3
    )

    html = admin_client.get(reverse("comedor_detalle", args=[comedor.pk])).content
    html = " ".join(html.decode().split())

    # El cuadro "Datos del Convenio" está, pero sin el dato.
    assert 'Personas Conveniadas</span> <span class="d-block fw-bold">8</span>' in html
    assert ETIQUETA not in html
    # Apartado "Nómina", junto a los demás contadores.
    assert (
        '<div class="fw-bold fs-2 mb-0 py-0 text-white">3</div> '
        '<p class="mb-0 text-white fw-bold">Personas con identidad reservada</p>'
    ) in html


def test_el_legajo_de_otros_programas_no_muestra_el_dato(admin_client):
    comedor = _comedor("PNUD")
    ComedorDatosConvenioPnud.objects.create(comedor=comedor, personas_conveniadas=8)

    html = admin_client.get(reverse("comedor_detalle", args=[comedor.pk])).content

    assert "identidad reservada" not in html.decode()


@pytest.mark.parametrize("programa", [TRADICIONAL, SECOS])
def test_los_asistentes_suman_las_identidades_reservadas(admin_client, programa):
    comedor = _comedor(programa)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=8, personas_identidad_reservada=3
    )
    _llenar_nomina(comedor, 2)

    contexto = admin_client.get(reverse("comedor_detalle", args=[comedor.pk])).context

    # 2 personas de la nómina + 3 con identidad reservada.
    assert contexto["nomina_asistentes"] == 5
    # Las reservadas no tienen edad: caen en "Sin dato" y el resto se reparte
    # sobre el total, así los porcentajes siguen sumando 100.
    assert contexto["nomina_pct_sin_dato"] == 60
    assert contexto["nomina_pct_adultos"] == 40


def test_los_asistentes_de_otros_programas_no_suman_el_dato(admin_client):
    comedor = _comedor("PNUD")
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=8, personas_identidad_reservada=3
    )
    _llenar_nomina(comedor, 2)

    contexto = admin_client.get(reverse("comedor_detalle", args=[comedor.pk])).context

    assert contexto["nomina_asistentes"] == 2
    assert contexto["nomina_pct_sin_dato"] == 0


@pytest.mark.parametrize(
    "tab, esperado", [("alimentaria", 5), ("todas", 5), ("actividades", 0)]
)
def test_la_nomina_suma_las_reservadas_salvo_en_actividades(
    admin_client, tab, esperado
):
    # Las pestañas reconocen Abordaje Comunitario por el id del programa.
    programa, _ = Programas.objects.update_or_create(
        pk=3, defaults={"nombre": TRADICIONAL, "usa_admision_para_nomina": False}
    )
    comedor = Comedor.objects.create(nombre="Espacio 2917", programa=programa)
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=8, personas_identidad_reservada=3
    )
    _llenar_nomina(comedor, 2)
    url = reverse("nomina_directa_ver", args=[comedor.pk])

    contexto = admin_client.get(url, {"tab": tab}).context

    assert contexto["nomina_tab"] == tab
    assert contexto["cantidad_nomina"] == esperado


def test_otros_programas_no_descuentan_un_valor_guardado():
    comedor = _comedor("PNUD")
    ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=10, personas_identidad_reservada=4
    )

    assert resumen_cupo_nomina_alimentaria(comedor_id=comedor.pk) == {
        "tope": 10,
        "ocupados": 0,
        "completo": False,
        "texto": "0 de 10 lugares ocupados",
    }


@pytest.mark.parametrize(
    "desde, hacia, esperado",
    [
        (TRADICIONAL, "PNUD", 0),
        (SECOS, None, 0),
        # Un valor que quedó de antes no puede reaparecer al volver.
        ("PNUD", SECOS, 0),
        (TRADICIONAL, SECOS, 4),
    ],
)
def test_cambiar_de_programa_descarta_el_dato_si_deja_de_usarse(desde, hacia, esperado):
    comedor = _comedor(desde)
    datos = ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=10, personas_identidad_reservada=4
    )

    comedor.programa = _comedor(hacia).programa if hacia else None
    comedor.save()

    datos.refresh_from_db()
    assert datos.personas_identidad_reservada == esperado
    assert datos.personas_conveniadas == 10


def test_guardar_el_comedor_sin_cambiar_el_programa_conserva_el_dato():
    comedor = _comedor(TRADICIONAL)
    datos = ComedorDatosConvenioPnud.objects.create(
        comedor=comedor, personas_conveniadas=10, personas_identidad_reservada=4
    )

    comedor.nombre = "Otro nombre"
    comedor.save()
    # El programa cambia en memoria pero no se guarda.
    comedor.programa = _comedor("PNUD").programa
    comedor.save(update_fields=["nombre"])

    datos.refresh_from_db()
    assert datos.personas_identidad_reservada == 4


def test_vaciar_el_dato_en_el_admin_guarda_cero(admin_client):
    datos = ComedorDatosConvenioPnud.objects.create(
        comedor=_comedor(SECOS), personas_conveniadas=10, personas_identidad_reservada=4
    )
    url = reverse("admin:comedores_comedordatosconveniopnud_change", args=[datos.pk])
    inicial = admin_client.get(url).context["adminform"].form.initial
    envio = {k: v for k, v in inicial.items() if v is not None}

    respuesta = admin_client.post(url, {**envio, "personas_identidad_reservada": ""})

    assert respuesta.status_code == 302
    datos.refresh_from_db()
    assert datos.personas_identidad_reservada == 0
    assert datos.personas_conveniadas == 10


def test_el_script_de_derivacion_espera_a_que_exista_su_modal(admin_client):
    url = reverse("nomina_directa_ver", args=[_comedor(SECOS).pk])

    html = admin_client.get(url).content.decode()

    script = re.search(r'nomina_derivar[^">]*\.js"( defer)?', html)
    assert script.group(1) == " defer"
    assert html.index('id="derivarConfirmarBtn"') > script.start()
