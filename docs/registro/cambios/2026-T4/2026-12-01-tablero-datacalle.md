# Cambio: Tablero Personas en situación de calle - 2da convocatoria

En pantalla el tablero se llama "Personas en situación de calle - 2da
convocatoria". "DataCalle" queda solo como nombre del grupo en el menú
"Tableros".

## Alcance

El equipo de Datos seguía el relevamiento de personas en situación de calle con
tableros de Power BI (uno general y uno por provincia) sobre la 1ra
convocatoria. Para la 2da convocatoria, que se carga con la app DataCalle de
SISOC, se agrega una pantalla de SISOC, `/datacalle/tablero/`, con datos
agregados (sin personas). Un solo tablero para todos: cada usuario ve las
provincias de su alcance.

- Dueño: `dispositivos/datacalle` (donde viven los operativos y los casos). No
  importa nada del núcleo ni crea objetos de base: lee en vivo `Relevamiento` y
  `Encuesta` con el ORM.
- Migración `datacalle/0005_permisos_tablero_datacalle`: dos llaves nuevas en
  `Relevamiento.Meta.permissions` (`AlterModelOptions`, **sin SQL de esquema**):
  `datacalle.view_tablero_datacalle` (ver el tablero, recortado a las
  provincias del usuario) y `datacalle.view_tablero_datacalle_nacional` (ver
  todo el país).
- Service: `datacalle/services/tablero.py` (`construir_tablero`). Vista
  `TableroDataCalleView` (`datacalle/views_tablero.py`, delgada), template
  `datacalle/tablero.html` sobre `includes/main.html`, Chart.js y Leaflet (con
  SRI), datos por `json_script` (CSP: sin scripts inline ni `onclick`). JS y CSS
  en `static/custom/{js,css}/tablero_datacalle.*`, todo bajo `.dc-tablero`.
- Patrón seguido: los tableros de Celiaquía y de Progresar (service + vista
  delgada + permiso propio + `json_script`).

Para que aparezca en el menú "Tableros" se carga una entrada con
`ruta_interna = /datacalle/tablero/` y las dos llaves.

## Comportamiento

Pestañas: Resumen (mapa por municipio, detalle por provincia o municipio,
avance acumulado por día), Personas observadas, Personas entrevistadas, Salud y
familia, Calle y contexto, Actividad e ingresos. Filtros de fecha, provincia,
municipio y lugar (espacio público / dispositivo), aplicados en el navegador
sobre los datos ya recortados.

Reglas de conteo (las de `encuestas.resumen_de_casos`):

- personas observadas = suma de `personas_observadas` de las cabeceras de grupo;
- entrevistadas = `realiza_entrevista == "si"`; vacío = menor de 14 (la app no
  lo entrevista); otro valor = el motivo;
- personas del grupo sin caso cargado = "sin encuesta abierta";
- cada grupo cuenta en el día de su cabecera, en hora argentina
  (`timezone.localtime`, sin `CONVERT_TZ`), para que un grupo relevado cerca de
  la medianoche no quede partido;
- lo borrado (operativo o caso) no cuenta.

Alcance por usuario (se aplica en el servidor, en la consulta):

- superusuario o llave `..._nacional`: todo el país;
- el resto: solo las provincias completas de su alcance territorial
  (`users.territorial_scope`);
- sin provincia completa (no provincial, sin alcance, o solo municipio): aviso
  "sin provincia asignada", sin datos ni JS.

Sin login: al login; sin la llave: 403. Solo `GET` y `HEAD`; respuesta sin
caché.

Lo que viaja a la pantalla son cantidades por provincia × municipio × lugar ×
día, los operativos (provincia, municipio, estado y fechas, sin denominación) y
la ubicación promedio de cada municipio redondeada a dos decimales. Ni códigos
de entrevistado, ni usuarios, ni coordenadas de casos.

## Verificación

- `pytest src/backends/dispositivos/tests/test_datacalle_tablero.py`: reglas de
  conteo, grupo cerca de la medianoche, preguntas condicionales con su propia
  base, borrados, alcance (nacional, provincia, solo municipio, sin alcance),
  403 sin la llave, sin datos personales en la respuesta, `HEAD`/`POST`.
- `kernel/tests/`, `black`, `djlint`, `pylint`, `makemigrations --check` y
  `url_registry.json` regenerado.
- Verificación visual en el entorno local con datos inventados.
