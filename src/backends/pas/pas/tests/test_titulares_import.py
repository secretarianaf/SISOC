import re
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier
from zipfile import ZipFile

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection, close_old_connections
from django.test import override_settings
from django.urls import reverse
from openpyxl import Workbook, load_workbook

from core.models import Municipio, Provincia
from pas.models import (
    PasAviso,
    PasEstado,
    PasExportacionTokens,
    PasHistorialEstado,
    PasPersona,
)
from pas.services.ddjj_service import (
    asegurar_invitacion_vigente,
    regenerar_invitacion,
)
from pas.services.titulares_import_service import importar_titulares


@pytest.fixture
def catalogo_importacion():
    provincia = Provincia.objects.create(nombre="Buenos Aires")
    municipio = Municipio.objects.create(nombre="La Plata", provincia=provincia)
    # get_or_create: en MySQL con transaction=True puede seguir la fila que
    # siembra la migración de PAS si ningún test transaccional vació la DB antes.
    estado, _ = PasEstado.objects.get_or_create(nombre="Activo")
    return provincia, municipio, estado


def archivo_csv(contenido):
    return SimpleUploadedFile(
        "titulares.csv", contenido.encode("utf-8"), content_type="text/csv"
    )


def archivo_excel(*filas, sin_dimensiones=False):
    libro = Workbook(write_only=sin_dimensiones)
    hoja = libro.create_sheet() if sin_dimensiones else libro.active
    hoja.append(("Apellidos", "Nombres", "DNI", "CUIT", "Provincia", "Municipio"))
    for fila in filas:
        hoja.append(fila)
    buffer = BytesIO()
    libro.save(buffer)
    return SimpleUploadedFile("titulares.xlsx", buffer.getvalue())


@pytest.mark.django_db
def test_importacion_excel_lee_filas_fuera_de_la_dimension_declarada(
    catalogo_importacion,
):
    original = archivo_excel(
        ("Numérica", "Ana", 32123456.0, 27321234560.0, "Buenos Aires", "La Plata"),
        (),
        ("Texto", "Eva", "32.123.457", "27-32123457-0", "Buenos Aires", "La Plata"),
    )
    buffer = BytesIO()
    with ZipFile(original) as origen, ZipFile(buffer, "w") as destino:
        for nombre in origen.namelist():
            contenido = origen.read(nombre)
            if nombre == "xl/worksheets/sheet1.xml":
                contenido, reemplazos = re.subn(
                    rb'<dimension ref="[^"]+"/>', b'<dimension ref="A1:F1"/>', contenido
                )
                assert reemplazos == 1
            destino.writestr(nombre, contenido)

    resultado = importar_titulares(
        SimpleUploadedFile("titulares.xlsx", buffer.getvalue())
    )

    assert resultado == {"creados": 2, "duplicados": 0, "errores": [], "total": 2}
    assert set(PasPersona.objects.values_list("dni", "cuit")) == {
        (32123456, "27321234560"),
        (32123457, "27321234570"),
    }


@pytest.mark.django_db
def test_importacion_excel_reporta_fila_fisica_despues_de_fila_vacia(
    catalogo_importacion,
):
    archivo = archivo_excel(
        ("Nueva", "Ana", 32123456, 27321234560, "Buenos Aires", "La Plata"),
        (),
        ("Sin ubicación", "Ana", 32123457, 27321234570, "Otra", "La Plata"),
    )

    resultado = importar_titulares(archivo)

    assert resultado == {
        "creados": 1,
        "duplicados": 0,
        "errores": ["Fila 4: provincia 'Otra' inexistente."],
        "total": 2,
    }
    assert PasPersona.objects.get().cuit == "27321234560"


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("dni", "cuit", "campo"),
    [
        (3212345.6, 27321234560, "DNI"),
        (32123456, 2732123456.5, "CUIT"),
        (-32123456, 27321234560, "DNI"),
        (32123456, 27321234560000001, "CUIT"),
    ],
)
def test_importacion_excel_no_convierte_identificadores_numericos_ambiguos(
    catalogo_importacion, dni, cuit, campo
):
    archivo = archivo_excel(
        ("Nueva", "Ana", dni, cuit, "Buenos Aires", "La Plata"),
    )

    resultado = importar_titulares(archivo)

    assert resultado == {
        "creados": 0,
        "duplicados": 0,
        "errores": [
            f"Fila 2: {campo} debe ser un entero positivo exacto o cargarse como texto."
        ],
        "total": 1,
    }
    assert not PasPersona.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("limite", "maximo", "sin_dimensiones"),
    [
        ("MAX_BYTES_XLSX", 1024, False),
        ("MAX_BYTES_XLSX_DESCOMPRIMIDO", 1024, False),
        ("MAX_FILAS_XLSX", 2, False),
        ("MAX_FILAS_XLSX", 2, True),
        ("MAX_COLUMNAS_XLSX", 5, False),
        ("MAX_COLUMNAS_XLSX", 5, True),
        ("MAX_CARACTERES_XLSX", 20, False),
    ],
)
def test_importacion_excel_rechaza_antes_de_bloquear_catalogo(
    catalogo_importacion, mocker, monkeypatch, limite, maximo, sin_dimensiones
):
    servicio = "pas.services.titulares_import_service"
    monkeypatch.setattr(f"{servicio}.{limite}", maximo)
    _provincia, _municipio, estado = catalogo_importacion
    bloqueo = mocker.patch(
        f"{servicio}.bloquear_catalogo_pas_para_importacion",
        return_value={"activo": estado},
    )
    archivo = archivo_excel(
        ("Una", "Ana", 32123456, 27321234560, "Buenos Aires", "La Plata"),
        ("Otra", "Ana", 32123457, 27321234570, "Buenos Aires", "La Plata"),
        sin_dimensiones=sin_dimensiones,
    )

    with pytest.raises(ValidationError, match="El archivo XLSX supera el límite"):
        importar_titulares(archivo)

    bloqueo.assert_not_called()
    assert not PasPersona.objects.exists()


@pytest.mark.django_db
def test_importacion_csv_conserva_documentos_formateados_y_numeracion(
    catalogo_importacion,
):
    archivo = archivo_csv(
        "Apellidos;Nombres;DNI;CUIT;Provincia;Municipio\n"
        "Nueva;Ana;32.123.456;27-32123456-0;Buenos Aires;La Plata\n"
        "\n"
        "Sin ubicación;Ana;32.123.457;27-32123457-0;Otra;La Plata\n"
    )

    assert importar_titulares(archivo) == {
        "creados": 1,
        "duplicados": 0,
        "errores": ["Fila 3: provincia 'Otra' inexistente."],
        "total": 2,
    }
    assert PasPersona.objects.get(dni=32123456).cuit == "27321234560"


@pytest.mark.django_db
def test_importacion_agrega_nuevos_omite_duplicados_y_crea_token(
    catalogo_importacion,
):
    provincia, municipio, estado = catalogo_importacion
    PasPersona.objects.create(
        id_persona=10,
        apellidos="Existente",
        nombres="Ana",
        dni=30111222,
        cuit="27301112220",
        provincia=provincia,
        municipio=municipio,
        estado=estado,
    )
    archivo = archivo_csv(
        "Apellidos;Nombres;DNI;CUIL;Fecha de nacimiento;Provincia;Municipio\n"
        "Existente;Ana;30111222;27301112220;15/04/1985;Buenos Aires;La Plata\n"
        "Nueva;Beatriz;32123456;27321234560;15/04/1985;Buenos Aires;La Plata\n"
        "Repetida;Beatriz;32123456;27321234560;15/04/1985;Buenos Aires;La Plata\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado == {"creados": 1, "duplicados": 2, "errores": [], "total": 3}
    nueva = PasPersona.objects.get(dni=32123456)
    assert nueva.id_persona == 11
    assert nueva.invitacion_ddjj_vigente is not None


@pytest.mark.django_db
def test_importacion_bloquea_catalogo_pas_antes_de_reservar_identificadores(
    catalogo_importacion, mocker
):
    provincia, municipio, estado = catalogo_importacion
    bloqueo = mocker.patch(
        "pas.services.titulares_import_service.bloquear_catalogo_pas_para_importacion",
        return_value={"activo": estado},
    )
    archivo = archivo_csv(
        "Apellidos;Nombres;DNI;CUIT;Fecha de nacimiento;Provincia;Municipio\n"
        "Nueva;Beatriz;32123456;27321234560;15/04/1985;Buenos Aires;La Plata\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado["creados"] == 1
    bloqueo.assert_called_once_with()


@pytest.mark.django_db(transaction=True)
@pytest.mark.mysql_compat
def test_importaciones_simultaneas_no_reutilizan_id_persona(catalogo_importacion):
    if connection.vendor != "mysql":
        pytest.skip("La contención real se verifica contra MySQL.")

    provincia, municipio, _estado = catalogo_importacion
    inicio = Barrier(2)

    def contenido_csv(desde):
        filas = "".join(
            f"Persona{numero};Prueba;{desde + numero};20{desde + numero}0;"
            f"15/04/1985;{provincia.nombre};{municipio.nombre}\n"
            for numero in range(100)
        )
        return (
            "Apellidos;Nombres;DNI;CUIT;Fecha de nacimiento;Provincia;Municipio\n"
            + filas
        )

    def importar_concurrente(contenido):
        close_old_connections()
        try:
            inicio.wait(timeout=10)
            return importar_titulares(archivo_csv(contenido))
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=2) as executor:
        resultados = list(
            executor.map(
                importar_concurrente,
                (contenido_csv(33_000_000), contenido_csv(34_000_000)),
                timeout=30,
            )
        )

    assert [resultado["creados"] for resultado in resultados] == [100, 100]
    assert not any(resultado["errores"] for resultado in resultados)
    assert PasPersona.objects.count() == 200
    assert PasPersona.objects.values("id_persona").distinct().count() == 200


@pytest.mark.django_db
def test_importacion_acepta_aliases_y_guarda_datos_estado_y_aviso(
    catalogo_importacion,
):
    _provincia, _municipio, estado_activo = catalogo_importacion
    aviso = PasAviso.objects.create(codigo=1, descripcion="COBRANDO 100%")
    aviso.estados.add(estado_activo)
    archivo = archivo_csv(
        "Apellido;Nombre;DNI;CUIL;Fecha de nacimiento;Provincia;Municipio;Genero;Calle;Altura;Email;"
        "UltimoEstadoPas;AvisoLiquidacion\n"
        "Perez;Lucia;33444555;27334445550;15/04/1985;Buenos Aires;La Plata;"
        "F;Calle 7;123;lucia@example.test;ACTIVO;COBRANDO 100% EL 05/08/2026\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado == {"creados": 1, "duplicados": 0, "errores": [], "total": 1}
    persona = PasPersona.objects.get(dni=33444555)
    assert persona.apellidos == "Perez"
    assert persona.nombres == "Lucia"
    assert persona.genero == "F"
    assert persona.calle == "Calle 7"
    assert persona.altura == "123"
    assert persona.domicilio == "Calle 7 123"
    assert persona.correo_electronico == "lucia@example.test"
    assert persona.estado == estado_activo
    assert list(persona.avisos.all()) == [aviso]
    historial = PasHistorialEstado.objects.get(persona=persona)
    assert historial.estado_nuevo == estado_activo
    assert list(historial.avisos_nuevos.all()) == [aviso]


@pytest.mark.django_db
def test_importacion_deja_opcionales_vacios_si_no_estan_en_csv(
    catalogo_importacion,
):
    archivo = archivo_csv(
        "Apellidos;Nombres;DNI;CUIT;Fecha de nacimiento;Provincia;Municipio\n"
        "SinDato;Mario;35555666;20355556660;15/04/1985;Buenos Aires;La Plata\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado["creados"] == 1
    persona = PasPersona.objects.get(dni=35555666)
    assert persona.domicilio == ""
    assert persona.correo_electronico == ""
    assert not persona.avisos.exists()


@pytest.mark.django_db
@pytest.mark.parametrize(
    "encabezado", ["Genero", "ciudadano_genero", "ciudadano_genero_cod"]
)
def test_importacion_acepta_aliases_de_genero(catalogo_importacion, encabezado):
    archivo = archivo_csv(
        f"Apellidos;Nombres;DNI;CUIT;Fecha de nacimiento;Provincia;Municipio;{encabezado}\n"
        "Alias;Genero;35555667;20355556671;15/04/1985;Buenos Aires;La Plata;X\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado["creados"] == 1
    assert PasPersona.objects.get(dni=35555667).genero == "X"


@pytest.mark.django_db
def test_importacion_rechaza_genero_fuera_del_contrato(catalogo_importacion):
    archivo = archivo_csv(
        "Apellidos;Nombres;DNI;CUIT;Fecha de nacimiento;Provincia;Municipio;Genero\n"
        "Invalido;Genero;35555668;20355556682;15/04/1985;Buenos Aires;La Plata;N\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado["creados"] == 0
    assert "género debe ser M, F o X" in resultado["errores"][0]


@pytest.mark.django_db
def test_importacion_aplica_estado_no_activo_y_su_aviso(catalogo_importacion):
    estado_suspendido = PasEstado.objects.create(nombre="Suspendido")
    aviso = PasAviso.objects.create(
        codigo=44,
        descripcion="INCOMPATIBLE ANSES (JUBILACION / PENSION)",
    )
    aviso.estados.add(estado_suspendido)
    archivo = archivo_csv(
        "Apellidos;Nombres;DNI;CUIT;Fecha de nacimiento;Provincia;Municipio;"
        "UltimoEstadoPas;AvisoLiquidacion\n"
        "Gomez;Elena;37777888;27377778880;15/04/1985;Buenos Aires;La Plata;Suspendido;"
        "INCOMPATIBLE ANSES (JUBILACION / PENSION)\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado["creados"] == 1
    persona = PasPersona.objects.get(dni=37777888)
    assert persona.estado == estado_suspendido
    assert list(persona.avisos.all()) == [aviso]
    assert (
        PasHistorialEstado.objects.get(persona=persona).estado_nuevo
        == estado_suspendido
    )


@pytest.mark.django_db
def test_importacion_reporta_aviso_no_asociable_sin_crear_persona(
    catalogo_importacion,
):
    archivo = archivo_csv(
        "Apellidos;Nombres;DNI;CUIT;Fecha de nacimiento;Provincia;Municipio;AvisoLiquidacion\n"
        "Perez;Juan;36666777;20366667770;15/04/1985;Buenos Aires;La Plata;AVISO DESCONOCIDO\n"
    )

    resultado = importar_titulares(archivo)

    assert resultado["creados"] == 0
    assert len(resultado["errores"]) == 1
    assert "no coincide de forma unívoca" in resultado["errores"][0]
    assert not PasPersona.objects.filter(dni=36666777).exists()


@pytest.mark.django_db
def test_regenerar_token_revoca_el_anterior(catalogo_importacion):
    provincia, municipio, estado = catalogo_importacion
    persona = PasPersona.objects.create(
        id_persona=1,
        apellidos="Paz",
        nombres="Luis",
        dni=20111222,
        cuit="20201112220",
        provincia=provincia,
        municipio=municipio,
        estado=estado,
    )
    anterior = asegurar_invitacion_vigente(persona)

    nueva = regenerar_invitacion(persona)

    anterior.refresh_from_db()
    assert anterior.revocada is not None
    assert not anterior.disponible
    assert nueva.disponible
    assert persona.invitacion_ddjj_vigente == nueva


@pytest.mark.django_db
@override_settings(DOMINIO="http://localhost:8002")
def test_exportacion_excel_contiene_cuil_y_token_vigente(client, catalogo_importacion):
    provincia, municipio, estado = catalogo_importacion
    persona = PasPersona.objects.create(
        id_persona=1,
        apellidos="Paz",
        nombres="Luis",
        dni=20111222,
        cuit="20201112220",
        provincia=provincia,
        municipio=municipio,
        estado=estado,
    )
    invitacion = asegurar_invitacion_vigente(persona)
    usuario = get_user_model().objects.create_superuser(
        username="exportador-tokens", email="tokens@example.test", password="test"
    )
    client.force_login(usuario)

    respuesta = client.get(reverse("pas_tokens_exportar"))

    assert respuesta.status_code == 200
    workbook = load_workbook(BytesIO(respuesta.content), read_only=True)
    filas = list(workbook.active.iter_rows(values_only=True))
    assert filas == [
        ("CUIL", "TOKEN"),
        (
            persona.cuit,
            f"http://localhost:8002/pas/ddjj/formulario/{invitacion.token}",
        ),
    ]
    registro = PasExportacionTokens.objects.get()
    assert registro.usuario == usuario
    assert registro.cantidad == 1
    assert registro.fecha is not None


@pytest.mark.django_db
def test_buscador_reemplaza_nuevo_titular_por_importar_y_exportar(
    client, catalogo_importacion
):
    usuario = get_user_model().objects.create_superuser(
        username="admin-padron-pas", email="padron@example.test", password="test"
    )
    client.force_login(usuario)

    respuesta = client.get(reverse("pas_persona_listar"))

    assert respuesta.status_code == 200
    assert b"Importar titulares" in respuesta.content
    assert b"Exportar tokens" in respuesta.content
    assert b"Nuevo titular" not in respuesta.content


@pytest.mark.django_db
def test_importacion_y_exportacion_requieren_permisos(client):
    usuario = get_user_model().objects.create_user(
        username="sin-permisos-padron", password="test"
    )
    client.force_login(usuario)

    assert client.get(reverse("pas_titulares_importar")).status_code == 403
    assert client.get(reverse("pas_tokens_exportar")).status_code == 403


@pytest.mark.django_db
def test_exportacion_rechaza_permiso_generico_de_consulta_pas(client):
    usuario = get_user_model().objects.create_user(
        username="consulta-tokens-padron", password="test"
    )
    usuario.user_permissions.add(Permission.objects.get(codename="view_paspersona"))
    client.force_login(usuario)

    respuesta = client.get(reverse("pas_tokens_exportar"))

    assert respuesta.status_code == 403
    assert PasExportacionTokens.objects.count() == 0

    listado = client.get(reverse("pas_persona_listar"))
    assert listado.status_code == 200
    assert b"Exportar tokens" not in listado.content


@pytest.mark.django_db
def test_exportacion_acepta_permiso_especifico(client):
    usuario = get_user_model().objects.create_user(
        username="exporta-tokens-padron", password="test"
    )
    usuario.user_permissions.add(Permission.objects.get(codename="export_ddjj_tokens"))
    client.force_login(usuario)

    respuesta = client.get(reverse("pas_tokens_exportar"))

    assert respuesta.status_code == 200
    assert respuesta["Content-Type"].endswith("spreadsheetml.sheet")
    assert PasExportacionTokens.objects.get().usuario == usuario


@pytest.mark.django_db
def test_admin_permite_regenerar_token_de_persona(client, catalogo_importacion):
    provincia, municipio, estado = catalogo_importacion
    persona = PasPersona.objects.create(
        id_persona=1,
        apellidos="Admin",
        nombres="Prueba",
        dni=22111222,
        cuit="20221112220",
        provincia=provincia,
        municipio=municipio,
        estado=estado,
    )
    anterior = asegurar_invitacion_vigente(persona)
    usuario = get_user_model().objects.create_superuser(
        username="admin-regenera-token", email="admin@example.test", password="test"
    )
    client.force_login(usuario)

    respuesta = client.post(
        reverse("admin:pas_paspersona_changelist"),
        {
            "action": "regenerar_token_ddjj",
            "_selected_action": [str(persona.pk)],
        },
        follow=True,
    )

    anterior.refresh_from_db()
    assert respuesta.status_code == 200
    assert anterior.revocada is not None
    assert persona.invitacion_ddjj_vigente.token != anterior.token
