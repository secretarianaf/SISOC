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
- Acceso: sin permisos propios. Lo da Datos desde "Administración de tableros"
  (asignaciones de #2912, individuales o por audiencia); el alcance se consulta
  al núcleo en cada solicitud. Ver
  `docs/registro/cambios/2026-T4/2026-12-02-tableros-alcance-general.md`.
- Service: `datacalle/services/tablero.py` (`construir_tablero`). Vista
  `TableroDataCalleView` (`datacalle/views_tablero.py`, delgada), template
  `datacalle/tablero.html` sobre `includes/main.html`, Chart.js y Leaflet (con
  SRI), datos por `json_script` (CSP: sin scripts inline ni `onclick`). JS y CSS
  en `static/custom/{js,css}/tablero_datacalle.*`, todo bajo `.dc-tablero`.
- Patrón seguido: los tableros de Celiaquía y de Progresar (service + vista
  delgada + `json_script`) y el alcance de Celiaquía (#2912).

La ficha del menú ("2da convocatoria", grupo "DataCalle") la crea la migración
`dashboard/0011` con su política activa.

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

- asignación nacional: todo el país;
- asignaciones provinciales (individuales o por audiencia): solo esas
  provincias;
- sin asignación nacional o provincial (también superusuario o solo CDI): 403,
  por el menú y por el enlace directo. Quitar la última asignación o desactivar
  el tablero bloquea el enlace; ocultarlo del menú no revoca el acceso.

Sin login: al login. Núcleo inaccesible: 503. Solo `GET` y `HEAD`; respuesta sin
caché.

Lo que viaja a la pantalla son cantidades por provincia × municipio × lugar ×
día, los operativos (provincia, municipio, estado y fechas, sin denominación) y
la ubicación promedio de cada municipio redondeada a dos decimales. Ni códigos
de entrevistado, ni usuarios, ni coordenadas de casos.

## Verificación

- `pytest src/backends/dispositivos/tests/test_datacalle_tablero.py`: reglas de
  conteo, grupo cerca de la medianoche, preguntas condicionales con su propia
  base, borrados; acceso sin asignación, individual, por audiencia, nacional,
  de más de una provincia, después de revocar la última, tablero desactivado,
  oculto del menú y CDI; sin datos personales en la respuesta, `HEAD`/`POST`.
- `kernel/tests/`, `black`, `djlint`, `pylint`, `makemigrations --check` y
  `url_registry.json` regenerado.
- Verificación visual en el entorno local con datos inventados.
