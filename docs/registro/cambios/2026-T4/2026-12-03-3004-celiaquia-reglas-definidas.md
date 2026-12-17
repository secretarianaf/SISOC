# Cambio: Celiaquía aplica las reglas ya definidas por el programa (#3004)

## Alcance
Cambios de lógica que el equipo del programa ya respondió en "Celiaquía · Preguntas para desarrollo". Además se corrige el cierre de sesión en `/v2/celiaquia/`, que estaba roto. Quedan fuera las preguntas pendientes: N3, N4.1/N18, N6, N7/N14, N19, N21, estado Finalizado (N23 a N27), varios técnicos por expediente y D2 (criterio único de Provincia).

Rutas principales (`src/backends/celiaquia/celiaquia/` salvo que se indique otra):
- Cerrar sesión: `src/frontends/packages/ui/src/layout/LogoutForm.tsx`, usado por `ds/layout/DsSidebar.tsx` y `layout/Sidebar.tsx`.
- Revisión desde Asignado (N2.1): `permissions.py` (`ESTADOS_REVISION_NACION`, `exigir_expediente_en_revision`), llamado desde `services/revision_service/impl.py`, `services/validacion_renaper_service/impl.py`, `services/comentarios_tecnicos_service/impl.py` y `api_views.py` (`solicitar_subsanacion`).
- Historial para todos los roles (N17), y revisión en la pantalla solo desde Asignado: `canonical_expediente_detail.py` y `templates/celiaquia/expediente_detail.html`.
- Filtro de estado (D3): `services/expediente_filter_config/impl.py` (`ESTADOS_FILTRO`).
- Fila de legajo sin borde de color (D4): `src/frontends/apps/celiaquia/src/canonical/ExpedienteDetalleScreen.tsx`.
- Documentos (D5): `validators.py` (`validar_documento`), `api_serializers.py` (`DocumentoFileField`), `services/legajo_service/impl.py`, `services/subsanacion_service/impl.py` y `views/respuesta_subsanacion_renaper.py`.
- Responsable en la importación (D6) y `CORREO_RESPONSABLE` (D9): `services/importacion_service/impl.py`. Si se carga algún dato del responsable, se requieren apellido, nombre, CUIL, fecha de nacimiento, sexo, nacionalidad, municipio y localidad. La localidad debe pertenecer al municipio indicado. Domicilio, teléfono y correo siguen siendo opcionales; una persona adulta sin datos de responsable se puede importar y una menor debe tener responsable.
- La plantilla nueva incluye `CUIL_RESPONSABLE`, `NACIONALIDAD_RESPONSABLE` y `MUNICIPIO_RESPONSABLE`. Los archivos con el encabezado anterior `CUIT_RESPONSABLE` se siguen leyendo. La corrección y el reproceso aplican las mismas reglas de D6 que la importación.
- Mensajes de error (D7): `mensajes.py` (`texto_de_error`), usado en `views/expediente.py`, `views/legajo.py`, `views/cupo.py` y `views/pago.py`.
- Login sin sesión (D10): `decorators.py` (`permisos_con_sesion`), usado en `urls.py` y `global_urls.py`.

## Comportamiento
- Cerrar sesión envía un POST con el token CSRF a `/logout`. Antes era un link GET a `/logout/`: esa ruta no existe sin barra y `LogoutView` (Django 5) rechaza GET.
- Aprobar, rechazar, pedir subsanación, validar RENAPER y cargar comentarios técnicos se aceptan solo con el expediente en ASIGNADO, PROCESO_DE_CRUCE o CRUCE_FINALIZADO. Antes, el servidor responde 400 con el mensaje "La revisión empieza cuando el expediente tiene un técnico asignado." La edición de Provincia ya se bloqueaba al confirmar el envío; no cambia. La ruta vieja `legajo_subsanar` (`views/legajo.py`) aplica la misma regla y responde 400 en JSON.
- La documentación obligatoria por rol (N12) ya cumplía la regla: 2 archivos para beneficiario o responsable y 3 para quien tiene los dos roles. No hubo cambios.
- Todos los roles ven el historial del expediente en cualquier estado.
- El filtro Estado de la bandeja ofrece CREADO, EN_ESPERA, CONFIRMACION_DE_ENVIO, RECEPCIONADO, ASIGNADO y CRUCE_FINALIZADO. La bandeja v2 sigue con los cinco estados del diseño, que ya no incluye Creado.
- Las subidas de documentos aceptan solo PDF, JPG o PNG de hasta 10 MB. La API responde 400 con "Archivo: tiene que ser PDF, JPG o PNG." o "Archivo: no puede superar los 10 MB.", y no guarda nada. El Excel masivo conserva su límite propio.
- En el Excel, si una fila trae algún dato del responsable, se exigen todos sus campos obligatorios. La fila incompleta va a registros con errores y ya no se descarta el responsable sin avisar. Un mayor sin datos de responsable se sigue importando. `CORREO_RESPONSABLE` se guarda como email del responsable.
- Los errores de validación llegan como texto plano, sin `['…']` ni entidades HTML. El aviso de registros excluidos ya no muestra `<br>` como texto. Como el texto ya no viene escapado del servidor, `static/custom/js/expediente_detail.js` lo escapa con `escapeHtml` antes de insertarlo en los avisos de subida de archivo y de cruce.
- Sin sesión, las pantallas de Celiaquía redirigen al login con `?next=`. Con sesión y sin permiso siguen respondiendo 403.

## Verificación
Local, en la rama `juanikitro/migraci-n-ui-celiaqu-a-2`:
- Front (`src/frontends`): `npx vitest run apps/celiaquia packages` dio 362 tests, 361 aprobados. Falló uno de `ExpedienteListPage` que no se tocó; aislado pasó dos veces seguidas. `npm run typecheck` sin errores. ESLint, 0 errores (8 avisos ya existentes en archivos no tocados). Los tests de cierre de sesión primero fallaron (3) y después pasaron.
- Backend: `pytest src/backends/celiaquia -n 3`, en un contenedor con `USE_SQLITE_FOR_TESTS=1`, dio 921 aprobados (la base tenía 851). Primero fallaron los tests nuevos de revisión desde Asignado (12), login sin sesión (3), importación del responsable (3), mensajes y documentos (error de importación del módulo nuevo), y después pasaron. Los tests existentes que armaban legajos fuera de ASIGNADO, subían archivos `text/plain` o esperaban 403 sin sesión se actualizaron a las reglas nuevas.
- `black --check` limpio en los 44 archivos Python tocados. `pylint` 10/10 en los módulos nuevos; lo que marca en `views/expediente.py` y `views/legajo.py` ya estaba antes.
- Verificación independiente de los cambios de permisos: encontró que la ruta vieja `legajo_subsanar` no tenía la guarda de estado, y dos avisos del JS que insertaban el error sin escapar. Se corrigieron los dos; los tests nuevos de la ruta vieja primero fallaron (3) y después pasaron.
- Ajuste de D6: 47 pruebas de importación, corrección, CUIL y descarga de plantilla aprobadas en Docker con SQLite. Otras 82 pruebas de servicios, corrección y exportación del padrón confirmaron la compatibilidad. Casos cubiertos: domicilio vacío, alias CUIL/CUIT, nacionalidad y municipio sin informar, y localidad fuera del municipio elegido.
- No corrieron: la regeneración de los esquemas OpenAPI (el contenedor no reproduce el entorno de CI; `DocumentoFileField` es un `FileField` con validadores, así que no se espera diferencia), `pytest -m mysql_compat` y el recorrido en navegador.
