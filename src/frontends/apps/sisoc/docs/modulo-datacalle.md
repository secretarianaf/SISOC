# Módulo Situación de Calle (DataCalle y Dispositivos) — SISOC Design System

Versión 2, del 14/12/2026. Relevamiento de personas en situación de calle: los operativos de DataCalle que el equipo releva con SISOC Mobile, los casos que llegan desde la app y el registro de dispositivos de alojamiento (paradores, hogares, centros de integración).
Se lee junto con el núcleo: `theme.ts` (versión 6), `especificacion-theme.md`, `nucleo-componentes.md` (versión 5) y `nucleo-implementacion.md` (versión 4). Lo que está en el núcleo no se repite acá.
Las reglas salen del documento funcional del 27/11/2026 (códigos RN-, HU-, P-), de la evaluación del agente auditor del 30/11/2026 (H-) y de las respuestas de desarrollo en *Situación de Calle · Pendientes para Desarrollo* (https://claude.ai/artifact/SaVpac8b9BuSoc3XVFqdDx). Entre paréntesis se cita el código que respalda cada regla.

## Qué cambió

**Versión 2 (14/12/2026):** el chat Núcleo DS aplicó los cambios que pedía el módulo. Flag y Block están en la sección 6 de `nucleo-componentes.md`. El borde de los campos outlined (`input.outlinedBorder`) llega a 3:1: medido en Figma contra `background.paper`, 3.35:1 en claro y 3.45:1 en oscuro. `modulo-datacalle.md` está en la tabla de archivos de `nucleo-implementacion.md`. Sin cambios de diseño en el módulo.

**Versión 1 (14/12/2026):** primera versión. Incluye las respuestas de desarrollo del 03/12/2026: Google Maps embebido sin pin arrastrable (F-5), alta de dispositivo desde Planificar sin conservar lo cargado (F-9), secciones desplegables que se abren a mano (I-1) y validación de CUIT solo por cantidad de dígitos (F-8).

## Roles

| rol | qué hace | dónde |
|-|-|-|
| Administración (Nación) | todo lo de Coordinación provincial en cualquier provincia; puede cambiar la provincia al planificar | web |
| Coordinación provincial | planifica, edita, cierra y elimina operativos de su provincia; ve los casos; administra dispositivos | web |
| Relevador (equipo) | recibe el operativo como tarea, carga los casos y puede cerrar el operativo desde la app | SISOC Mobile |

- **Relevador** se usa solo como nombre de rol (menú, permisos, filtro). En los textos se dice equipo o persona que relevó (T-1).
- **Sin provincia asignada:** la bandeja muestra un estado vacío que explica que administración tiene que asignar una provincia en Usuarios.
- **Sidebar de Coordinación:** solo Relevamientos y Dispositivos.

## Pantallas

141 pantallas en modo claro, en la página **🖥️ DataCalle · Relevamientos**, secciones **DataCalle · Modo claro** y **Dispositivos · Modo claro**. Todavía no hay modo oscuro (pendiente).

Cuatro flujos: **Revisión · DataCalle · Relevamientos**, **· Dispositivos**, **· Administración · Cambiar provincia** y **· Sin provincia asignada**. Todas las pantallas se alcanzan desde algún flujo.

Las pantallas que terminan en **· X abierta** o **· Secciones plegadas** son estados de las secciones desplegables de la pantalla base: no son pantallas nuevas en código.

| grupo | pantallas |
|-|-|
| Bandeja de relevamientos | Relevamientos · Sin resultados · Sin provincia asignada · Relevamiento eliminado |
| Detalle del operativo | Planificado, En curso, Finalizado desde la web, Finalizado desde la app · diálogos Cerrar y Eliminar · Snackbars de planificado, guardado y cerrado |
| Planificar y editar | Planificar · Coordinación provincial, Dispositivo de alojamiento, Con errores, Cambiar provincia (Administración) · Editar relevamiento · Salir para dar de alta · Dispositivo creado |
| Alta de dispositivo desde Planificar | formulario con 9 pestañas |
| Caso | Caso completo · Rechazada · Sin entrevista por edad · Versión anterior del cuestionario |
| Dispositivos | Bandeja · Dar de baja y Dispositivo dado de baja · Mapa de dispositivos y Ver en mapa |
| Legajo del dispositivo | Dispositivo · Dispositivo guardado · Baja bloqueada · En Baja · Reactivado |
| Formularios de dispositivo | Agregar, Agregar con errores y Editar, con 9 pestañas cada uno |

## Comportamiento

### Operativo: estados y acciones

Circuito: Planificado → En curso → Finalizado. No se reabre.

| estado | color | cómo llega | acciones en el detalle |
|-|-|-|-|
| Planificado | warning | al guardar Planificar relevamiento; el equipo ya lo ve en SISOC Mobile | Editar, Eliminar |
| En curso | info | solo, cuando llega el primer caso | Editar, Eliminar, Cerrar relevamiento |
| Finalizado | success | Cerrar relevamiento desde la web, o desde la app con ubicación y observación del asentamiento | Eliminar (a confirmar, F-6) |

- **Cerrar** solo en En curso (T-3). La fecha de fin planificada no cierra el operativo.
- **Editar** no se ofrece en Finalizado (P-16).
- **Eliminar** se hace desde el detalle, no desde la fila (R3). Se lleva los casos y queda en la papelera, de donde se puede recuperar.
- **Bandeja:** Ver y Editar por fila. Eliminar existe como booleano en `Sisoc/Relevamiento row` pero está apagado.

### Próximo paso

Primer elemento debajo del encabezado del detalle: `MUI/Alert` con **Próximo paso:** o **Nada pendiente:**.

| estado | Alert | título |
|-|-|-|
| Planificado | Standard Info | Próximo paso: el equipo empieza a relevar el dd/mm/aaaa |
| En curso | Standard Info, con la acción Cerrar relevamiento | Próximo paso: cerrá el operativo cuando termine el trabajo en campo |
| Finalizado | Standard Success | Nada pendiente: operativo cerrado el dd/mm/aaaa |

La acción Cerrar relevamiento del Alert es un `Button` variant outlined, size large, color primary, con startIcon `Flag`: el mismo estilo que Agregar filtro de `Sisoc/Filter bar`.

### Planificar y editar el operativo

Cuatro secciones desplegables: Identificación, Dónde se releva, Cuándo y Equipo.

- **Fase:** espacio público o dispositivo de alojamiento. Si cambia la fase, se borra el dato de la otra.
- **Dispositivo de alojamiento:** Select con los dispositivos activos de la provincia y el botón Dar de alta un dispositivo.
- **Provincia:** fija para Coordinación provincial. Administración la puede cambiar. Un diálogo avisa que se borran el municipio, las localidades y el equipo, y que la denominación, la fase y las fechas se conservan.
- **Formato en papel:** casilla opcional. Se releva en papel y los casos se cargan después en SISOC Mobile.
- **Equipo:** solo personas con el rol DataCalle de la provincia. Si falta alguien, se da de alta en Usuarios.
- **Editar:** quien sale del equipo deja de ver el operativo en la app y sus casos se conservan. Al guardar: Snackbar.

**Alta de dispositivo desde Planificar (HU-R03, F-9).** Hoy no se puede conservar lo cargado, así que:

1. Dar de alta un dispositivo abre un diálogo que avisa que lo cargado no se guarda.
2. El formulario del dispositivo lleva un Alert info que lo repite.
3. Guardar y volver al relevamiento abre Planificar vacío, con un Snackbar que pide volver a cargar la planificación y elegir el dispositivo.

### Caso

Llega desde SISOC Mobile. La web solo lo muestra, en tres secciones desplegables: Inicio de la encuesta, La persona, y Trayectoria, ingresos y cierre.

| estado | color | qué muestra |
|-|-|-|
| Completa | success | debajo del chip, el formulario: 18 años o más, o 14 a 17 años |
| Rechazada | neutral | la persona no aceptó responder: solo el inicio y el consentimiento |
| Sin entrevista por edad | a confirmar (F-10) | menor de 14 años: solo el inicio y lo observado |

- **Formulario de 14 a 17 años:** un Alert info explica qué preguntas no se hacen, para que no se lean como datos faltantes.
- **Versión anterior del cuestionario (4.0):** las preguntas retiradas en la 4.1.1 se muestran igual, marcadas como retiradas.
- **Privacidad (RN-15):** la ficha web no muestra ubicación, GPS, composición del grupo, vínculos, primer caso del grupo ni a quién se le pidió el consentimiento. El alcance exacto está a confirmar (F-1).
- **Resumen del operativo:** Casos, Personas observadas (suma lo registrado en el primer caso de cada grupo), Entrevistas, Sin entrevista y Sin entrevista por edad. Las dos últimas no se superponen.

### Dispositivos

- **Estados (RN-18, HU-D08):** Activo (success) o Baja (neutral). La baja es lógica: el dispositivo conserva sus datos, no se puede elegir para operativos nuevos y se puede reactivar.
- **Baja bloqueada (RN-06):** si el dispositivo tiene operativos de DataCalle, Dar de baja va deshabilitado con un Tooltip que dice el motivo. En el legajo, un Alert lo explica.
- **Dar de baja:** diálogo con la consecuencia y Snackbar al confirmar.
- **Reactivar:** sin diálogo, con Snackbar (a confirmar, F-7). En el listado reemplaza a Dar de baja; en el legajo va en el Alert de En Baja.
- **Ubicación (RN-04, F-4):** el estado lo devuelve Georef: Ubicado (success), Dirección ambigua y Sin coincidencia (warning), Servicio no disponible (error). Un dispositivo no ubicado no aparece en el mapa, y un Alert pide editar la dirección o cargar la latitud y la longitud.
- **Mapas (F-5):** Google Maps embebido en un iframe, en el formulario (vista previa) y en el legajo. El iframe no permite mover el pin: la ubicación se corrige desde la dirección o la latitud y la longitud. El Mapa de dispositivos usa el mismo proveedor (P-02).
- **Mapa de dispositivos:** `Sisoc/Dispositivo row` con Ubicación y sin Plazas; las plazas van en el popup del punto.

### Formulario de dispositivo

Agregar, Editar y Dar de alta desde Planificar: 9 pestañas, una por sección.

- **Tabs:** variant standard, sin íconos de estado y sin scroll horizontal; entran todas a 1440 px. Por debajo de ese ancho, variant scrollable con flechas (I-3).
- **Etiquetas:** Identificación, Características, Población, Ingreso, Servicios, Registro, Infraestructura, Articulación y Documentos. Las dos últimas están a validar con Contenidos.
- **Obligatorias:** las secciones 1 y 2 (D-1, a confirmar por Funcional).
- **Tarjeta Progreso (I-4):** dice en texto qué falta. Si las 9 secciones están completas: Las 9 secciones están completas. Si no, nombra solo lo que falla, en este orden: Con errores, Obligatorias pendientes y Opcionales sin completar. Se actualiza al cambiar de pestaña o al guardar y se anuncia a lectores de pantalla (`role="status"`).
- **Con errores:** Alert Revisá N campos; los archivos elegidos se conservan.

**Cuándo una sección está completa** (propuesta, a confirmar por desarrollo):

1. Tiene errores si al menos un campo no pasa la validación.
2. Una obligatoria está completa cuando todos sus campos con * tienen un valor válido.
3. Una opcional está completa cuando tiene al menos un campo cargado y ninguno con error.

### Secciones desplegables (I-1, I-2)

Toda sección de campos es un `Accordion` de MUI: título y `ExpandMore` a la derecha (Icon Context Muted); el subtítulo y los campos se ven solo con la sección abierta. Se pueden abrir varias a la vez.

- **Dónde:** detalle del operativo (Datos del operativo, Equipo asignado), Planificar y Editar relevamiento, Caso y legajo del dispositivo (9 secciones, debajo del título Secciones del legajo).
- **Quedan como tarjeta fija:** Resumen, Casos relevados (tabla) y Ubicación en el mapa.
- **Al entrar:** todas plegadas. Se abren a mano (I-1).
- **Errores al guardar:** las secciones con errores se abren solas. Si alguien las pliega, el resumen dice 1 campo con error, en `error.text`. El Alert de arriba sigue visible. La validación tiene que devolver a qué sección pertenece cada campo (I-2).
- **Estado conservado:** si la persona abrió una sección y elige algo que cambia la pantalla (por ejemplo, la fase), la sección sigue abierta.
- **Accesibilidad:** el `AccordionSummary` de MUI ya resuelve `aria-expanded` y `aria-controls`.

### Acceso sin sesión

Igual que el resto de SISOC: un enlace directo sin sesión redirige al login con `?next=` (la barra de las pantallas lo muestra).

## Componentes propios del módulo

| componente | base MUI | estructura | para implementar |
|-|-|-|-|
| Sisoc/Relevamiento row | TableRow | Operativo FILL ≥220 · Jurisdicción 160 · Fechas 180 · Equipo 120 · Estado 120 · Acciones 92. Mínimo 1004 | Fase y área debajo del nombre, duración debajo del período, equipo en palabras (1 persona). Editar y Eliminar como booleanos; Editar no va en Finalizado |
| Sisoc/Caso row | TableRow | Código 130 · Persona FILL ≥220 · Formulario 200 · Cargado 140 · Acciones 76. Mínimo 882 | Persona en lenguaje claro (Varón de 14 a 17 años). Sin grupo ni lugar (RN-15) |
| Sisoc/Team member | ListItem + ListItemAvatar + ListItemText | Avatar 40 · nombre y documento | DNI con puntos de miles. Se apila |
| Sisoc/Dispositivo row | TableRow | Institución FILL ≥220 · Tipo 200 · Jurisdicción 180 · Plazas 100 · Estado 100 · Ubicación 150 (opcional) · Acciones 124. Mínimo 1036, o 1202 con Ubicación | Ver en mapa, Editar, Dar de baja, Reactivar, Ubicación y Plazas visible como booleanos |

Las filas siguen el patrón común de `nucleo-componentes.md`: Acciones fija a la derecha con scroll horizontal (`position: sticky`, `right: 0`, fondo `background.paper`), y cada IconButton con `Tooltip` y `aria-label` con la acción y el registro (Ver relevamiento Recorrida nocturna Hinojo, Ver en mapa Hermanas del Corazón de Jesús). Sin dato, guión largo.

### Estados

| entidad | estado | color |
|-|-|-|
| Operativo | Planificado / En curso / Finalizado | warning / info / success |
| Caso | Completa / Rechazada | success / neutral |
| Dispositivo | Activo / Baja | success / neutral |
| Ubicación | Ubicado / Dirección ambigua, Sin coincidencia / Servicio no disponible | success / warning / error |

## Qué usa del núcleo

Button, IconButton, Link, Checkbox, FormControlLabel, Text field, Select, Autocomplete, FormHelperText, Alert, Snackbar, Tab, Tabs, Table, TablePagination, Avatar, List item, Header, Footer, State chip, Data field, Filter bar, Applied filter y File field. Más `Accordion` de MUI para las secciones desplegables.

Íconos de `@mui/icons-material` que usa el módulo además de los generales: Flag (Cerrar relevamiento), Block (Dar de baja), PlayArrow (Reactivar), LocationOn (Ver en mapa) y ExpandMore (desplegables). Todos están en la sección 6 de `nucleo-componentes.md`.

## Textos

- **Lenguaje neutro:** sin masculino genérico ni desdoblamientos. Equipo, persona que relevó, personas adultas, niñez y adolescencia.
- **Un término por cosa:** Relevamiento en la interfaz (T-2); Relevador solo como rol (T-1); Dar de baja y Reactivar para los dispositivos.
- **Voseo** en avisos, ayudas y diálogos.
- **Fechas:** dd/mm/aaaa.

**Para revisar:**

1. Las etiquetas neutras de las listas fijas (Varones, Personas adultas, Niñez y adolescencia) se pueden cambiar si las valida el equipo del programa (F-3).
2. Las etiquetas cortas de las pestañas, Documentos y Articulación, con Contenidos (C-1).

## Para implementar

### Validaciones

| dato | regla | mensaje |
|-|-|-|
| Denominación del operativo | obligatoria | Escribí un nombre para el operativo |
| Fechas del operativo | la de fin igual o posterior a la de inicio | Tiene que ser igual o posterior a la fecha de inicio (dd/mm/aaaa) |
| Equipo | obligatorio; personas con rol DataCalle de la provincia | — |
| Dispositivo | obligatorio si la fase es Dispositivo de alojamiento; solo activos | — |
| CUIT de la institución | 11 dígitos; el servidor valida la cantidad, no el dígito verificador ni duplicados (F-8) | Tiene que tener 11 dígitos. Escribiste N |
| Latitud y longitud | las dos o ninguna; si están, mandan sobre la dirección | Cargá también la longitud, o borrá la latitud |

Los mensajes dicen el campo y qué hacer. Los formularios llevan `noValidate`: nunca los globos del navegador.

### Diálogos

Todos con el `Dialog` de MUI, `aria-labelledby` hacia el título, Cancelar a la izquierda como texto y la acción a la derecha (D-3).

| diálogo | título | texto | acción principal |
|-|-|-|-|
| Cerrar relevamiento | ¿Cerrar el relevamiento Recorrida nocturna Hinojo? | En curso · 3 casos · período planificado hasta el 22/10/2026. Al cerrarlo, SISOC Mobile deja de aceptar casos y el operativo ya no se puede editar. No se puede reabrir: si el equipo tiene casos sin sincronizar, esperá a que los envíe. | Cerrar relevamiento |
| Eliminar relevamiento | ¿Eliminar el relevamiento Recorrida nocturna Hinojo? | En curso · Buenos Aires · Olavarría · del 15/10/2026 al 22/10/2026. Se eliminan también sus 3 casos y deja de verse en SISOC Mobile. Usalo solo si el operativo se cargó por error: el operativo y sus casos se pueden recuperar desde la papelera. | Eliminar relevamiento y casos (Error) |
| Cambiar provincia | ¿Cambiar la provincia a Córdoba? | Se borran el municipio, las localidades y el equipo que elegiste, porque dependen de la provincia. La denominación, la fase y las fechas se conservan. | Cambiar provincia |
| Salir para dar de alta | ¿Salir de Planificar relevamiento? | Para dar de alta un dispositivo tenés que salir de la planificación, y lo que cargaste no se guarda. Al terminar el alta, volvés a Planificar relevamiento para cargarla de nuevo y elegir el dispositivo. | Salir y dar de alta |
| Dar de baja dispositivo | ¿Dar de baja el dispositivo Hogar San José? | Hogar de tránsito · Buenos Aires · Azul. Pasa a Baja: se conserva con todos sus datos, pero no se puede elegir para operativos nuevos. Lo podés reactivar cuando quieras. | Dar de baja (Error) |

### Snackbars

Abajo a la izquierda, Alert filled success, con cruz y `autoHideDuration` de 6 segundos (núcleo).

| después de | mensaje |
|-|-|
| Planificar relevamiento | Relevamiento Costanera sur planificado: el equipo ya lo ve en SISOC Mobile |
| Editar relevamiento | Cambios guardados: el equipo los ve en SISOC Mobile |
| Cerrar relevamiento | Relevamiento Recorrida nocturna Hinojo cerrado |
| Eliminar relevamiento | Relevamiento Recorrida nocturna Hinojo eliminado con sus 3 casos. Está en la papelera |
| Alta de dispositivo desde Planificar | Dispositivo Casa comunitaria Las Lomas creado. Volvé a cargar la planificación para elegirlo. |
| Guardar dispositivo | Dispositivo Hermanas del Corazón de Jesús guardado |
| Dar de baja | Hogar San José dado de baja. Lo podés reactivar desde el listado o desde su legajo |
| Reactivar | Refugio Municipal Norte reactivado: ya se puede elegir para operativos nuevos |

## Orden de implementación

1. **Bandeja de relevamientos** con `Sisoc/Relevamiento row`, filtros y los estados vacíos (sin resultados, sin provincia).
2. **Detalle del operativo:** Próximo paso, Resumen, secciones desplegables, `Sisoc/Team member` y `Sisoc/Caso row`, con Cerrar y Eliminar.
3. **Planificar y editar:** secciones desplegables, fase, cambio de provincia, validaciones y el alta de dispositivo con su diálogo.
4. **Caso:** las tres secciones y las variantes por estado, formulario y versión, con la privacidad de RN-15.
5. **Dispositivos:** bandeja con `Sisoc/Dispositivo row`, Dar de baja y Reactivar, mapa con Google Maps.
6. **Legajo y formulario de dispositivo:** 9 secciones desplegables, 9 pestañas, tarjeta Progreso y estados de Georef.

**Verificar:**

- Las tablas hacen scroll horizontal por debajo de su mínimo, con Acciones fija.
- Las secciones arrancan plegadas y solo se abren solas por errores.
- La tarjeta Progreso sigue las reglas de I-4 y se anuncia.
- Un dispositivo con operativos no se puede dar de baja, y el motivo se ve antes de intentarlo.
- La ficha web del caso no muestra datos de ubicación ni del grupo.
- El borde de los campos outlined llega a 3:1 contra `background.paper` en los dos modos (theme versión 6).

## Índice de pantallas en Figma

Archivo **Nuevo DS SISOC**, página 🖥️ DataCalle · Relevamientos. Solo modo claro. Los estados abiertos de cada pantalla están en la misma sección, con el sufijo · X abierta.

| pantalla | enlace |
|-|-|
| Relevamientos (bandeja) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2032-73796) |
| Relevamientos · Sin resultados | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2063-6833) |
| Relevamientos · Sin provincia asignada | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2063-6528) |
| Relevamientos · Relevamiento eliminado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2054-7322) |
| Relevamiento · Planificado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2035-531) |
| Relevamiento · Planificado · Relevamiento planificado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2035-2033) |
| Relevamiento · En curso | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2032-73851) |
| Relevamiento · En curso · Relevamiento guardado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2063-7180) |
| Relevamiento · Cerrar relevamiento | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2035-902) |
| Relevamiento · Eliminar relevamiento | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2054-6992) |
| Relevamiento · Finalizado desde la web · Relevamiento cerrado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2035-1011) |
| Relevamiento · Finalizado desde la app | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2054-6654) |
| Planificar relevamiento · Coordinación provincial | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2036-1855) |
| Planificar relevamiento · Dispositivo de alojamiento | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2061-4655) |
| Planificar relevamiento · Salir para dar de alta | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2319-16660) |
| Planificar relevamiento · Dispositivo creado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2319-16888) |
| Planificar relevamiento · Con errores | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2061-4838) |
| Planificar relevamiento · Cambiar provincia · Administración | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2061-5355) |
| Editar relevamiento | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2061-5101) |
| Dar de alta un dispositivo (desde Planificar) · 1. Identificación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2097-29655) |
| Caso | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2037-1995) |
| Caso · Rechazada | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2062-6504) |
| Caso · Sin entrevista por edad | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2062-6781) |
| Caso · Versión anterior del cuestionario | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2062-7053) |
| Dispositivos · Bandeja | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2046-2181) |
| Dispositivos · Bandeja · Dar de baja | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2069-7065) |
| Dispositivos · Bandeja · Dispositivo dado de baja | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2069-7143) |
| Dispositivos · Mapa de dispositivos | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2047-2484) |
| Dispositivos · Mapa de dispositivos · Ver en mapa | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2079-11381) |
| Dispositivos · Dispositivo (legajo) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2246-11723) |
| Dispositivos · Dispositivo · Dispositivo guardado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2071-8458) |
| Dispositivos · Dispositivo · Baja bloqueada | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2071-7192) |
| Dispositivos · Dispositivo · En Baja | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2071-7629) |
| Dispositivos · Dispositivo · Reactivado | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2071-8051) |
| Dispositivos · Agregar dispositivo · 1. Identificación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2097-18800) |
| Dispositivos · Agregar dispositivo · Con errores · 1. Identificación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2097-22746) |
| Dispositivos · Editar dispositivo · 1. Identificación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=2089-9810) |

## Pendientes

- **Funcional:** secciones obligatorias del dispositivo (D-1), pantallas angostas fuera de alcance (D-2), alcance de la privacidad del caso (F-1), textos reales del cuestionario 4.0 y 4.1.1 y una pregunta retirada real (F-2; hoy ¿Tiene obra social? es un ejemplo inventado), si se elimina un operativo Finalizado (F-6), si se edita un dispositivo en Baja y si Reactivar pide confirmación (F-7), estado del caso de menor de 14 años (F-10).
- **Desarrollo:** confirmar la regla de sección completa (I-4); decidir si se valida el dígito verificador y los CUIT duplicados (F-8).
- **Programa y Contenidos:** validar las etiquetas neutras de las listas (F-3) y las etiquetas cortas de las pestañas (C-1).
- **Diseño:** diálogo Salir sin guardar en los formularios de dispositivo (H-01); búsqueda sin resultados en Dispositivos (H-04); Ver en mapa deshabilitado sin ubicación, con enlace a Editar en el legajo (H-05); diálogo Dar de baja sobre el legajo; datos de ejemplo propios en los legajos de Parador Juan XXIII y Refugio Municipal Norte; modo oscuro; auditoría final en los dos modos.
- **Núcleo (chat Núcleo DS):** si otro módulo adopta las secciones desplegables, documentar el patrón `Accordion` en el núcleo.
