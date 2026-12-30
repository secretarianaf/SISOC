# Cambio: rediseño de Situación de Calle (DataCalle y Dispositivos) con el Nuevo DS SISOC (#3060)

## Alcance

Se implementó la documentación de UX `modulo-datacalle.md` versión 2 (14/12/2026), copiada en `src/frontends/apps/sisoc/docs/modulo-datacalle.md`, y las pantallas del archivo Figma "Nuevo DS SISOC", página "🖥️ DataCalle · Relevamientos". También se actualizaron las copias del núcleo: `nucleo-componentes.md` v5, `nucleo-implementacion.md` v4 y `especificacion-theme.md` v6.

- **Shell:** las rutas de DataCalle y Dispositivos de `apps/sisoc` se renderizan dentro de `DsAppShell`, con el menú que ya entrega el servidor (`routes/situacionCalle/SituacionCalleShell.tsx`, `navigation.tsx`, `withSituacionCalleShell` en `routes/index.ts`). El resto de los módulos sigue con el shell anterior. `cdfFrame.tsx` suma opciones aditivas para pantallas DS (`headerActions`, `hideBack`); el camino legacy no cambia.
- **Secciones desplegables:** `SectionAccordion` es compartido. Arranca plegado, se abre solo cuando hay errores al guardar y, plegado, muestra "N campos con error".
- **Relevamientos** (`routes/situacionCalle/relevamientos/`):
  - bandeja con filtros, chips por estado, "Sin resultados" y "Sin provincia asignada";
  - detalle con Próximo paso, Resumen, Equipo y Casos relevados, más los diálogos Cerrar y Eliminar;
  - Planificar y Editar, con cambio de provincia y el alta de un dispositivo desde Planificar;
  - ficha del caso con sus variantes (Completa, Rechazada, Sin entrevista por edad, versión anterior del cuestionario).
- **Dispositivos** (`routes/situacionCalle/dispositivos/`, `dispositivoForm*.tsx`, `dispositivosMapa.tsx`):
  - bandeja con Dar de baja y Reactivar;
  - mapa;
  - legajo en 9 secciones, con la ubicación de Georef;
  - formulario en 9 pestañas con la tarjeta Progreso (`form/progreso.ts`).
- **Backend:**
  - Baja lógica de dispositivos: campos `estado` (activo/baja) y `fecha_baja`, migración `dispositivos/0009`, servicios y endpoints `POST /api/web/dispositivos/<pk>/dar-de-baja/` y `.../reactivar/`, más sus equivalentes nativos.
  - Proyecciones nuevas para la web de DataCalle: resumen, sincronización, secciones del caso y bandera `sin_provincia`.
  - Mensajes de validación de CUIT y de latitud/longitud según la documentación de UX.

## Comportamiento

- **Baja de un dispositivo:** es lógica, conserva los datos y se puede revertir con Reactivar. Un dispositivo dado de baja no se ofrece para operativos nuevos, pero un operativo existente que ya lo tenía lo conserva. La baja se bloquea con 409 y un motivo cuando el dispositivo tiene operativos vigentes; los que están en la papelera no cuentan. Usa el mismo permiso y el mismo alcance territorial que eliminar. El endpoint de eliminar sigue existiendo, pero la interfaz ya no lo ofrece.
- **Privacidad (RN-15):**
  - La ficha web del caso no envía ubicación, GPS, grupo, vínculos ni a quién se pidió el consentimiento: ni en `respuestas`, ni en `secciones`, ni en `persona_entrevistada_etiqueta`.
  - El detalle del relevamiento ya no envía `persona` ni `lugar` por caso.
  - Las plantillas nativas de Django no cambiaron.
- **Mapa de dispositivos:** sale de la API web solo con dispositivos ubicados o pendientes de ubicar.
- **Mensajes nativos que cambian:**
  - Al guardar un dispositivo, el mensaje pasa a "Dispositivo X guardado".
  - El error de CUIT ahora dice "Tiene que tener 11 dígitos. Escribiste N".
  - Un alta con `?origen=datacalle` vuelve a Planificar con `?dispositivo_creado=<nombre>`.

## Decisiones tomadas por el agente (a validar)

- **Contraste del borde de los campos:** no se cambió `input.outlinedBorder` del tema. El valor actual (`#78716C` en claro y `#A8A29E` en oscuro, de un arreglo anterior de contraste) ya supera 3:1. Los valores de la v6 lo bajarían y afectarían a INET.
- **Origen del cierre del operativo:** el cierre "desde la app" se infiere porque el operativo trae coordenadas u observación del asentamiento. Hoy no se guarda el canal del cierre.
- **Mapa de dispositivos:** sigue con Leaflet, restilizado. Pasarlo a Google Maps, como pide P-02, exige exponer una clave al cliente. El legajo y el formulario sí usan el iframe de Google Maps.
- **Textos redactados sin fuente en el documento de UX:** Sin resultados, Sin provincia asignada, el motivo de la baja bloqueada, el aviso del alta desde Planificar y el aviso En Baja.
- **Pendientes "a confirmar" del documento de UX** (F-6, F-7, F-10, D-1, I-4 y F-8): se implementaron como los propone el documento.

## Verificación

- **Backend:** `pytest src/backends/dispositivos` da 470 passed; corrió en un contenedor descartable con SQLite. También pasaron `makemigrations --check --dry-run` (sin cambios), black, pylint y el test del registro de URLs (regenerado).
- **Frontend:**
  - tsc y eslint sin errores.
  - vitest de `apps/sisoc`, `packages/ui` y `apps/celiaquia` pasa entero, con dos excepciones conocidas. `PendingSurvey.test.tsx` falla por el entorno: lee `src/backends`, que la copia no incluye. Un test de la bandeja de Celiaquía es inestable bajo carga y pasa corrido solo.
- **Verificación independiente:** revisó la migración, los permisos de baja y reactivación y RN-15. Las dos fugas de payload que encontró se corrigieron, con pruebas de regresión sobre el JSON completo.
- **Navegador:** se recorrió con datos sintéticos (SQLite y build de Vite) en el navegador de Orca, en escritorio de 1440 px y mobile de 390 px. Se revisó el teclado en las secciones desplegables y en las acciones.
- **No verificado:** CI, MySQL y la aceptación de UX.

## Permisos

- **Permisos:** los grupos `Coordinador DataCalle` y `Administrador DataCalle` suman `dispositivos.view/add/change/delete_dispositivo` y `ver_mapa_dispositivo` en `users/bootstrap/groups_seed.py`, porque Coordinación administra dispositivos según la documentación de UX. Se aplican en el próximo arranque con `create_groups` (sincronización aditiva). El alcance territorial sigue limitado a la provincia por `apply_dispositivos_scope`. Para el administrador se agregaron también porque la semilla exige que tenga todo lo del coordinador.

## Limitaciones

- Todavía no hay modo oscuro diseñado para estas pantallas.
