# Módulo Celiaquía — SISOC Design System

Versión 8, del 26/11/2026. Expedientes de Celiaquía: la nómina que carga cada provincia en un Excel, la revisión de cada legajo, el cruce con SINTyS, el cupo provincial y el cierre del expediente.
Se lee junto con el núcleo: `theme.ts`, `especificacion-theme.md`, `nucleo-componentes.md` (versión 3) y `nucleo-implementacion.md`. Lo que está en el núcleo no se repite acá.
Las reglas del circuito salen del documento *Celiaquía · Preguntas para desarrollo* (https://claude.ai/artifact/SYxfdG5osYGj3G2K6Pa86M), respondido por desarrollo en dos rondas. Entre paréntesis se cita la pregunta que respalda cada regla (N6, N4.1...).

## Qué cambió

**Versión 8 (26/11/2026):** las Stat cards de Cupo provincial y de Resumen van directo sobre el fondo de la pantalla, sin una tarjeta que las envuelva: en oscuro, tarjeta sobre tarjeta no se separaba.

**Versión 7 (25/11/2026):** documentación para implementar, sin cambios de flujo. Suma la matriz de permisos por rol, las transiciones de estado, las validaciones, los textos de diálogos y Snackbars, y el índice de pantallas con enlaces a Figma. El diálogo Eliminar expediente ahora dice que los legajos no se borran, solo se desvinculan (N3).

**Versión 6 (25/11/2026):** el módulo se ajusta a las respuestas de desarrollo, suma el estado Finalizado y el modo oscuro.
- **Circuito:** desaparece Creado: crear el expediente ya lo procesa (N6). Nuevo estado Finalizado después de Cruce finalizado, que cierra el cupo; se puede reabrir (N8, N23 a N27). Cruce finalizado pasa a info y Finalizado queda en success.
- **Subsanación:** un solo camino, también para RENAPER, desde la tarjeta Tu respuesta (N14). Validar RENAPER guarda el resultado con Aceptar identidad (N7).
- **Permisos:** Provincia ve el Historial (N17); Coordinación edita datos del legajo en Cruce finalizado (N4.1); la revisión de Nación empieza al asignar el equipo técnico (N2.1); no se puede quitar a la última persona del equipo técnico (N5).
- **Avisos:** campanita de Novedad en la fila del expediente (N21); Snackbars en suspender, dar de baja y reactivar (N15); reprocesar el cruce se recomienda, no se exige (N4.2); registro con errores para datos de persona responsable incompletos (D6).
- **Pagos:** fuera de alcance; las pantallas quedan como referencia (N11, N13).
- **Modo oscuro:** sección en espejo con las 62 pantallas.
- **Núcleo:** pasaron al núcleo `Sisoc/File field` y los íconos del módulo, incluidos NotificationsActive y LockOpen.

**Versión 5 (18/11/2026):** revisión del agente auditor (CUIL y justificación en Aprobar, columna Observación, chips rápidos de estado, formato GDE), aviso de próximo paso sin overline y auditoría completa.

**Versión 4 (17/11/2026):** rediseño por rol con el circuito completo: bandejas por rol, circuito de Provincia, revisión técnica, cupo y reporte, aviso de próximo paso y pasada de textos.

**Versiones 1 a 3 (12 y 13/11/2026):** primera migración de la bandeja y el detalle, relevados en hml-sisoc.

## Roles

| rol | qué hace | título de la bandeja |
|-|-|-|
| Provincia | crea expedientes, carga documentación, confirma el envío, responde subsanaciones. Solo ve su territorio, según la provincia asignada a la persona usuaria (D2) | Mis expedientes |
| Coordinación (Subsecretaría) | ve todo; recepciona, asigna y quita equipo técnico, corrige evaluaciones, edita datos del legajo en Cruce finalizado, elimina legajos y expedientes, sube el cruce, finaliza y reabre, administra cupos | Bandeja de Subsecretaría |
| Equipo técnico | ve solo lo asignado a su equipo; revisa legajos, carga comentarios técnicos, valida RENAPER, sube el cruce, finaliza y reabre | Mis expedientes asignados |

Cada rol ve solo las acciones que puede hacer: un botón que el servidor rechaza no se dibuja, y la
pantalla y el servidor usan la misma regla (D1). Las pantallas que cambian según el rol llevan el
sufijo · Provincia, · Coordinación o · Equipo técnico; · Nación cuando Coordinación y equipo técnico ven
lo mismo. La matriz de acciones por rol la valida desarrollo (N16).

## Pantallas

62 pantallas en modo claro (sección **Celiaquía · Modo claro**) y 62 en oscuro (**Celiaquía · Modo
oscuro**, en espejo y con el sufijo · Oscuro), en la página 🖥️ Pantallas, en filas por fase.

Seis flujos: **Revisión · Celiaquía · Coordinación**, **· Provincia** y **· Equipo técnico**, cada uno
con su versión **· Oscuro**. Todas las pantallas se alcanzan desde algún flujo de su modo sin usar el
botón de modo, que lleva a la misma pantalla en el modo opuesto. Los elementos en estado Selected no
llevan interacciones.

| grupo | pantallas |
|-|-|
| Bandejas | Coordinación, Provincia, Equipo técnico · Eliminar expediente, Asignar equipo técnico y Expediente eliminado (Coordinación) |
| Detalle del expediente | En espera, Confirmación de envío, Recepcionado, Asignado, Cruce finalizado y Finalizado, por rol |
| Finalizar y reabrir | Finalizar (diálogo) · Expediente finalizado · Reabrir (diálogo) · Reabierto |
| Circuito de Provincia | Nuevo expediente, Vista previa y Número inválido · En espera con errores · Corregir registro · Confirmar envío · Envío confirmado · Asignado con subsanación confirmada |
| Legajo | En espera, A subsanar y A subsanar · Identidad (Provincia) · Subsanado (Nación) con Aprobar, Pedir subsanación, Rechazar y Validación RENAPER · Identidad aceptada y su Aprobar · Aprobado y Corregir evaluación (Coordinación) |
| Resultados de la revisión | Legajo aprobado, Subsanación pedida y Legajo rechazado · Subir Excel de cruce y Cruce ejecutado |
| Cupo | Dashboard de cupos: Con cupo activo, En suspensión, Lista de espera y Movimientos · Suspender, Dar de baja y Reactivar, cada uno con su pantalla de resultado y Snackbar |
| Reporte | Reporte por provincias |
| Fuera de alcance | Pestaña Pagos, Generar expediente de pago, Pago Enviado, Cargar respuesta de SINTyS y Respuesta cargada, con una nota sobre la fila. No se implementan |

## Comportamiento

### Expediente: estados y acciones

Circuito: En espera → Confirmación de envío → Recepcionado → Asignado → Cruce finalizado → Finalizado.
Finalizado vuelve a Cruce finalizado con Reabrir. Creado no existe: crear el expediente lo procesa y
lo deja En espera (N6). Procesado y Proceso de cruce son internos; Pago abierto y Pago cerrado no se
usan. El filtro Estado ofrece solo los seis estados del circuito (D3).

**Acciones de la fila en la bandeja** (siempre Ver y Descargar Excel original; como mucho cuatro):

| estado | Provincia | Coordinación | Equipo técnico |
|-|-|-|-|
| En espera | Editar, Confirmar envío (Send) | Eliminar | no lo ve |
| Confirmación de envío | — | Recepcionar (MoveToInbox), Eliminar | no lo ve |
| Recepcionado | — | Asignar equipo técnico (PersonAdd), Eliminar | no lo ve |
| Asignado | — | Asignar equipo técnico, Eliminar | — |
| Cruce finalizado | — | Eliminar | — |
| Finalizado | — | Eliminar | — |

Provincia nunca elimina expedientes. Nuevo expediente solo lo ve Provincia. Eliminar es posible en
cualquier estado y no borra los legajos: solo los desvincula del expediente (N3).

**Novedad (N21):** una campanita (`NotificationsActive`, 20px, `primary.main`) junto al ID marca el
expediente que tiene algo para el rol que mira la bandeja. Se apaga cuando esa persona abre el expediente.
Lleva `Tooltip` y `aria-label` con el motivo (Novedad: subsanaciones respondidas). No hay un sistema de
notificaciones aparte.

| rol | se enciende cuando |
|-|-|
| Coordinación | llega un expediente (Confirmación de envío) |
| Equipo técnico | le asignan un expediente, o la provincia responde subsanaciones |
| Provincia | Nación pide subsanaciones, o finaliza el expediente |

**Chips rápidos de estado:** sobre la tabla, Filter chip Todos y uno por cada estado en el que el rol
tiene algo para hacer, con la cantidad. Tocar un chip equivale a aplicar el filtro Estado.

**Eliminar expediente:** el Dialog dice el estado, la provincia, la fecha y cuántos legajos tiene, y aclara que los legajos no se borran: solo se desvinculan (N3).

**Asignar equipo técnico:** selección múltiple. Siempre tiene que quedar al menos una persona: para
reemplazar a la única asignada, primero se suma a la nueva (N5).

**Barra del detalle** (`Sisoc/Expediente actions`, Estado y Rol). Una sola acción principal (Contained);
el resto en Button text con startIcon:

| estado | Provincia | Coordinación y equipo técnico |
|-|-|-|
| En espera | Editar datos · Excel original · Historial · **Confirmar envío** | Excel original |
| Confirmación de envío, Recepcionado | Excel original · Historial | Excel original |
| Asignado | Excel original · Historial | Excel original · Nómina SINTyS · Historial · **Subir Excel de cruce** |
| Cruce finalizado | Excel original · Historial | Excel original · Reprocesar cruce · Nómina de aprobados · **Finalizar expediente** (Lock) |
| Finalizado | Excel original · Historial | Excel original · Reabrir expediente (LockOpen) · **Nómina de aprobados** |

Recepcionar y Asignar equipo técnico siguen solo en la bandeja; pueden sumarse al detalle más adelante (N1).
Subir Excel de cruce lo pueden usar Coordinación y el equipo técnico (N19).

### Finalizar y reabrir (N23 a N27)

- **Quién:** Coordinación y el equipo técnico.
- **Cuándo:** solo con el cruce finalizado.
- **Finalizar:** Dialog que explica que el cupo otorgado queda cerrado. Con el expediente Finalizado no
se puede reprocesar el cruce, corregir evaluaciones, suspender, dar de baja ni editar o eliminar legajos.
Al confirmar: Snackbar (Expediente 308 finalizado: el cupo otorgado quedó cerrado).
- **Reabrir:** Dialog con motivo obligatorio, que queda en el historial y la provincia ve. El expediente
vuelve a Cruce finalizado; para cerrar los cambios hay que volver a finalizarlo. Al confirmar: Snackbar.
- **Provincia:** se entera por la campanita y por el aviso de próximo paso.

### Próximo paso por rol

Primer elemento debajo del encabezado en todos los detalles de expediente y legajo: `MUI/Alert` sin
overline. El título dice todo en una línea: **Próximo paso:** y el verbo en voseo, o **Nada pendiente:**
y qué terminó. La descripción da el porqué o la consecuencia, con datos concretos.

| situación | Alert |
|-|-|
| la persona puede avanzar | Standard Info |
| la persona tiene que actuar, pero algo bloquea o urge | Standard Warning |
| el paso es de otro rol | Outlined Info |
| nada pendiente | Standard Success |

**Expediente:**

| estado | Provincia | Nación |
|-|-|-|
| En espera | Próximo paso: confirmá el envío, o Próximo paso: resolvé lo pendiente para confirmar el envío (Warning, con los bloqueos) | Próximo paso: la provincia tiene que confirmar el envío |
| Confirmación de envío | Próximo paso: Nación tiene que recepcionar el expediente | Próximo paso: recepcioná el expediente (desde la bandeja) |
| Recepcionado | espera | Próximo paso: asigná el equipo técnico (desde la bandeja) |
| Asignado | Próximo paso: respondé las subsanaciones (con la cantidad) | Próximo paso: revisá los legajos subsanados (con los contadores); después, subir el Excel de cruce |
| Cruce finalizado | Próximo paso: Nación tiene que finalizar el expediente | Próximo paso: finalizá el expediente |
| Finalizado | Nada pendiente: Nación finalizó el expediente el dd/mm/aaaa | Nada pendiente: expediente finalizado el dd/mm/aaaa |

**Legajo:**

| situación | rol | título |
|-|-|-|
| falta documentación | Provincia | Próximo paso: cargá la documentación que falta (Warning) |
| A subsanar | Provincia | Próximo paso: respondé la subsanación pedida el dd/mm/aaaa (Warning) |
| Subsanado | Nación | Próximo paso: revisá la respuesta de la provincia del dd/mm/aaaa |
| Aprobado | Nación | Nada pendiente: legajo aprobado el dd/mm/aaaa |

En las pantallas · Nación el aviso le habla al equipo técnico, que hace la revisión.

### Circuito de Provincia

- **Nuevo expediente:** Número (opcional, con la ayuda del formato GDE: EX-año-número-APN-repartición; si
no lo cumple, el campo pasa a Error con un Alert Revisá 1 campo), Archivo Excel obligatorio (.xlsx de hasta
5 MB, con municipio y localidad por ID), Observaciones. Descargar plantilla, Buscar IDs de localidades y
Previsualizar Excel (deshabilitado sin archivo). La vista previa muestra las columnas tal como vienen en
el archivo, con scroll horizontal, y avisa que al crear se cargan los legajos. La plantilla no cambia (D8).
- **Crear expediente:** procesa el archivo en el mismo paso y deja el expediente En espera, con Snackbar
(Expediente 258 creado: se cargaron 24 legajos). Las personas excluidas (ya están en otro expediente) se
informan con un Alert info. Si el número no se cargó, se completa con Editar datos mientras esté En espera.
- **Registros con errores:** una fila por fila del Excel, con el campo y qué corregir en lenguaje claro,
nunca el mensaje técnico (D7). Si se cargó algún dato de la persona responsable, hay que completarlos
todos; si no, la fila va a errores (D6). Los mayores de edad no necesitan persona responsable. Corregir
abre un Dialog con los campos en Error y Guardar y validar.
- **Importación:** CORREO_RESPONSABLE se guarda cuando viene completo; no es obligatorio (D9).
- **Confirmar envío:** deshabilitado mientras haya registros con errores, legajos sin la documentación
obligatoria o menores sin persona responsable; el aviso de próximo paso lista los bloqueos. Al confirmar
se bloquea la edición de Provincia (N2.1) y aparece un Snackbar.
- **Documentación del legajo:** casilleros según rol y edad. Se cargan y reemplazan solo en En espera;
después del envío, los originales quedan de solo lectura. El servidor valida formato (PDF, JPG, PNG) y
hasta 10 MB por archivo (D5).

| legajo | archivos obligatorios (N12) |
|-|-|
| beneficiaria menor de 18 | biopsia o constancia médica · foto del DNI |
| beneficiaria de 18 o más | biopsia o constancia médica · negativa ANSES |
| solo responsable | DNI, partida o certificación judicial · certificación ANSES |
| beneficiaria y responsable | biopsia o constancia médica · DNI, partida o certificación judicial · certificación ANSES |

- **Responder una subsanación (N14):** un solo camino para todas las observaciones, también las de
identidad (RENAPER). Observaciones publicadas (Notice item), documentación original de solo lectura y
Tu respuesta: archivos apilables (`Sisoc/Subsanation response`), cada uno con Responde a (las
observaciones abiertas del legajo) y descripción de hasta 255 caracteres. Confirmar subsanación exige al
menos un archivo.

### Revisión técnica

- **Cuándo empieza:** cuando se asigna el equipo técnico (N2.1).
- **Detalle del legajo · Nación:** tarjeta Estado del legajo con las cinco dimensiones
(`Sisoc/Legajo dimension`), historial de subsanación, comentarios técnicos (Notice item con chip Interno o
Publicado y autoría), documentación y datos personales.
- **Decisiones:** solo desde Pendiente o Subsanado. Aprobar muestra nombre, CUIL y rol de la persona y
aclara que no publica comentarios a la provincia. Si la identidad no está validada, suma un Alert Warning
y el campo Justificación obligatorio, que queda en el historial. Pedir subsanación y Rechazar llevan
casillas de observaciones (las nuevas marcadas, incluida Identidad (RENAPER)), detalle y hasta 5 adjuntos
de 10 MB; ambos sacan el legajo del cupo. Cada decisión vuelve al expediente con Snackbar.
- **Validación RENAPER (N7):** tabla con Coincide o Difiere por campo (texto, no solo color) y el ejemplar
del DNI. Acciones Cerrar y Aceptar identidad: el resultado se guarda y la dimensión Identidad pasa a
Aceptada, con Snackbar. Si algo difiere y hay que corregirlo, se pide con Pedir subsanación, marcando
Identidad (RENAPER): no hay un flujo aparte.
- **Corregir evaluación (Coordinación):** Select (Aprobado, Rechazado, Subsanado) y motivo obligatorio. Si
la evaluación pasa a Aprobado desde Pendiente o Rechazado con el cruce hecho, conviene reprocesar el
cruce: la persona entra al padrón recién con el cruce aprobado. No es obligatorio (N4.2). En código, ese
caso cierra con un Snackbar con la acción Reprocesar cruce. Con el expediente Finalizado no se corrige.
- **Editar datos del legajo (Coordinación):** en Cruce finalizado (N4.1).
- **Subir Excel de cruce:** requisitos cumplidos, archivo y Ejecutar cruce; al terminar, Cruce finalizado
con Snackbar del resultado y el PRD.

### Cupo y reporte (Coordinación)

- **Cupo provincial y Resumen:** título y subtítulo como encabezado de sección y las Stat cards directo
sobre `background.default`, sin un `Card` que las envuelva (como en el Dashboard de PAS). Un Paper dentro
de otro Paper no se separa en modo oscuro. Aplica al bloque de cupo del detalle del expediente, al
Dashboard de cupos y al Reporte por provincias.
- **Dashboard de cupos:** Select de provincia, Stat cards (Total, Usados, Disponibles, Fuera de cupo) y
pestañas Con cupo activo, En suspensión, Lista de espera y Movimientos. La pestaña Pagos no se implementa.
- **Suspender, Dar de baja, Reactivar:** Dialog con motivo obligatorio y, al confirmar, Snackbar (N15). La
baja libera el lugar y deja el legajo Rechazado. Con el expediente Finalizado, estas acciones no se ofrecen.
- **Lista de espera:** no pasa sola al cupo cuando se libera un lugar; hace falta un nuevo cruce (N9). La
pestaña no tiene acciones y un aviso lo explica.
- **Reporte por provincias:** Stat cards y Bar row por provincia, por rol de las personas aprobadas y por mes.

### Acceso sin sesión (D10)

Entrar por un enlace directo sin sesión redirige al login con `?next=` y vuelve al módulo después de
ingresar. El 403 queda solo para quien tiene sesión pero no tiene el rol.

## Componentes propios del módulo

| componente | base MUI | estructura | para implementar |
|-|-|-|-|
| Sisoc/Expediente row | TableRow | ID 56 · Número FILL ≥260 · Creación 100 · Provincia 120 · Estado 190 · Equipo técnico 160 · Acciones 124. Mínimo 1138 | Detalle de estado opcional; Editar, Acción de estado, Eliminar y Novedad como booleanos. Novedad pone la campanita junto al ID |
| Sisoc/Legajo row | TableRow | ID 72 · Persona FILL ≥220 · Rol 160 · Estado 120 · Archivos 100 · Observación 220 · Acciones 92. Mínimo 1112 | Hijo a cargo con SubdirectoryArrowRight; CUIL con guiones. Editar y Eliminar como booleanos |
| Sisoc/Error record row | TableRow | Fila 64 · Persona FILL ≥220 · Errores 452 · Acciones 92. Mínimo 908 | Errores en `error.text`, uno por campo |
| Sisoc/Cupo row | TableRow | Legajo 72 · Persona FILL ≥220 · Expediente 100 · Desde 120 · Detalle 300 · Acciones 92. Mínimo 1016 | Suspender (Pause), Reactivar (PlayArrow) y Dar de baja (PersonRemove) como booleanos |
| Sisoc/Movement row | TableRow | Fecha 140 · Persona FILL ≥200 · Movimiento 150 · Motivo 300 · Responsable 160. Mínimo 1046 | Display puro |
| Sisoc/Payment row | TableRow | Período 140 · Provincia FILL ≥160 · Legajos 100 · Estado 180 · Validadas 100 · Suspendidas 110 · Acciones 92 | Fuera de alcance: no se implementa |
| Sisoc/Preview cell | TableCell size: small | Head / Body · Text | Celdas apiladas: columnas y filas dependen del Excel |
| Sisoc/Renaper compare row | TableRow size: small | Campo 140 · Provincia FILL · RENAPER FILL · Resultado 120 | Coincide (success) o Difiere (warning) |
| Sisoc/Expediente actions | Stack row, spacing 1, con Button large | 15 variantes: Estado × Rol | Ver la tabla de la barra del detalle |
| Sisoc/Legajo dimension | Stack: overline + Chip + caption | Label · Detail | Valores y colores en la tabla de Estados |
| Sisoc/Subsanation response | Paper outlined + Stack | File field, Select Responde a, TextField con maxLength 255 | Se apilan |

Las filas siguen el patrón común de `nucleo-componentes.md`: Acciones fija a la derecha con scroll
horizontal (`position: sticky`, `right: 0`, fondo `background.paper`), `Tooltip` y `aria-label` con la
acción y el registro (Eliminar expediente 294, Ver legajo 1663).

**Editar y Eliminar en Legajo row:** Provincia edita y elimina antes del envío. Coordinación elimina hasta
Asignado y edita en Cruce finalizado (N4.1). Con el expediente Finalizado no hay Editar ni Eliminar.

**Columna Observación de Legajo row:** para Nación, las observaciones abiertas con su cantidad y tipo
(2 abiertas: Condición diagnóstica, ANSES), o Respuesta de la provincia para revisar en un legajo
Subsanado; para Provincia, la última observación publicada. Sin observaciones, guión largo.

**Snackbars:** los del módulo no tienen acción, así que llevan la cruz (`onClose`), con
`autoHideDuration` de 6 segundos. La excepción es el de Corregir evaluación a Aprobado, que lleva la
acción Reprocesar cruce.

### Estados

| entidad | estado | color |
|-|-|-|
| Expediente | En espera | warning |
| Expediente | Confirmación de envío, Recepcionado, Asignado, Cruce finalizado | info |
| Expediente | Finalizado | success |
| Legajo (revisión) | Pendiente | neutral |
| Legajo (revisión) | A subsanar | warning |
| Legajo (revisión) | Subsanado | info |
| Legajo (revisión) | Aprobado | success |
| Legajo (revisión) | Rechazado | error |
| Documentación | Incompleta / Completa | warning / success |
| Identidad (RENAPER) | Sin validar / Aceptada / A subsanar / Rechazada | neutral / success / warning / error |
| Cruce SINTyS | Sin cruce / Coincide / No coincide | neutral / success / error |
| Cupo | Sin evaluar / Dentro / Lista de espera | neutral / success / warning |
| Comentario técnico | Interno / Publicado | neutral / info |
| Movimiento de cupo | Alta, Reactivación / Suspensión, Lista de espera / Baja | success / warning / error |

Cruce finalizado es un paso normal del circuito (info); Finalizado es lo terminado (success). La tabla del
expediente muestra solo la revisión técnica; el detalle del legajo muestra las cinco dimensiones. La fila
de legajos no lleva borde de color: el estado lo comunica solo el chip (D4).

## Qué usa del núcleo

Button, IconButton, Link, Checkbox, FormControlLabel, Text field, Select, Menu item, FormHelperText, Alert,
Snackbar, Tab, TablePagination, List item, Header, Footer, State chip, Data field, Program icon,
Stat card, Filter bar, Applied filter, File field, Notice item y Bar row.

`Sisoc/Filter chip` (los chips rápidos de estado) está documentado en `modulo-pas.md`. Como ahora lo usan
PAS y Celiaquía, tiene que pasar al núcleo (pendiente del chat Núcleo DS).

Íconos de `@mui/icons-material` que usa el módulo además de los generales: PersonAdd, Send, UploadFile,
Refresh, PlayArrow, MoveToInbox, Pause, PersonRemove, Lock, LockOpen y NotificationsActive. Todos están en
la sección 6 de `nucleo-componentes.md`.

## Textos

- **Lenguaje neutro:** sin masculino genérico ni desdoblamientos. Con cupo activo, personas con cupo
activo, equipo técnico. El rol de una persona concreta lleva su género (Beneficiaria, Beneficiario); las
categorías no.
- **Un término por cosa:** Excel original, subsanación pedida, Cargar respuesta de SINTyS, Equipo técnico,
Finalizar y Reabrir expediente.
- **Errores:** qué campo y qué hacer, sin culpar a quien lee ni mostrar el mensaje técnico (D7).
- **Fechas:** dd/mm/aaaa; meses en minúscula dentro de la oración.
- **Separador ·:** después, minúscula, salvo nombres propios y nombres de estado.
- **Voseo** en avisos, ayudas y diálogos.

**Para revisar con Contenidos:**
1. Cuándo se dice Nación, Subsecretaría o Coordinación, incluido el título Bandeja de Subsecretaría.
2. Si la sigla PRD se entiende o hay que explicarla.
3. Las alternativas neutras para las categorías de rol.
4. El voseo de los avisos y diálogos.

## Para implementar

### Matriz de permisos

Qué puede hacer cada rol y en qué estado del expediente. La pantalla muestra solo lo permitido y el
servidor aplica la misma regla (D1). Desarrollo la valida contra el sistema (N16): las filas marcadas
**a validar** no tienen una respuesta explícita y siguen lo que hoy dibuja el diseño.

| acción | Provincia | Coordinación | Equipo técnico | estado del expediente |
|-|-|-|-|-|
| Ver bandeja y detalle | su provincia | todo | lo asignado a su equipo | todos (equipo técnico desde Asignado) |
| Descargar Excel original, Historial | sí | sí | sí | todos |
| Crear expediente | sí | — | — | — |
| Editar datos del expediente | sí | — | — | En espera |
| Cargar, reemplazar y quitar documentación | sí | — | — | En espera |
| Editar legajo | sí | sí (N4.1) | — | Provincia: En espera · Coordinación: Cruce finalizado |
| Eliminar legajo | sí | sí | — | Provincia: En espera · Coordinación: hasta Asignado |
| Corregir y eliminar registros con errores | sí | — | — | En espera |
| Confirmar envío | sí | — | — | En espera, sin bloqueos |
| Eliminar expediente | — | sí | — | todos (N3) |
| Recepcionar | — | sí | — | Confirmación de envío |
| Asignar y quitar equipo técnico | — | sí | — | Recepcionado, Asignado; siempre queda una persona (N5) |
| Aprobar, Pedir subsanación, Rechazar legajo | — | a validar | sí | Asignado y Cruce finalizado; legajo Pendiente o Subsanado |
| Validar RENAPER y Aceptar identidad | — | a validar | sí | Asignado y Cruce finalizado |
| Agregar comentario técnico | — | sí (N4) | sí | desde Asignado, salvo Finalizado |
| Responder subsanación | sí | — | — | Asignado; legajo A subsanar |
| Corregir evaluación | — | sí | — | Asignado y Cruce finalizado |
| Subir Excel de cruce | — | sí | sí (N19) | Asignado |
| Reprocesar cruce | — | sí | sí | Cruce finalizado |
| Nómina SINTyS, Nómina de aprobados | — | sí | sí | Asignado en adelante |
| Finalizar expediente | — | sí | sí (N23) | Cruce finalizado (N24) |
| Reabrir expediente | — | sí | sí (N26) | Finalizado |
| Dashboard de cupos y Reporte | — | sí | — | — |
| Suspender, Dar de baja, Reactivar | — | sí | — | el expediente de la persona no está Finalizado |

### Transiciones del expediente

| de | a | quién | condición | efecto |
|-|-|-|-|-|
| — | En espera | Provincia | Excel válido (.xlsx, hasta 5 MB) | crea los legajos en el mismo paso (N6); las filas con errores quedan como registros con errores |
| En espera | Confirmación de envío | Provincia | sin registros con errores, documentación obligatoria completa y menores con persona responsable | se bloquea la edición de Provincia (N2.1); campanita para Coordinación |
| Confirmación de envío | Recepcionado | Coordinación | — | — |
| Recepcionado | Asignado | Coordinación | al menos una persona del equipo técnico | empieza la revisión (N2.1); campanita para el equipo técnico |
| Asignado | Cruce finalizado | Coordinación o equipo técnico | Excel de cruce válido | asigna el cupo y genera el PRD |
| Cruce finalizado | Cruce finalizado | Coordinación o equipo técnico | Reprocesar cruce | recalcula el cupo |
| Cruce finalizado | Finalizado | Coordinación o equipo técnico | — | cierra el cupo otorgado; campanita para Provincia (N27) |
| Finalizado | Cruce finalizado | Coordinación o equipo técnico | motivo obligatorio | queda en el historial y la provincia lo ve (N26) |
| cualquiera | eliminado | Coordinación | confirmación | los legajos se desvinculan, no se borran (N3) |

**Legajo (revisión técnica):** Pendiente → Aprobado, A subsanar o Rechazado. A subsanar → Subsanado cuando
Provincia confirma la subsanación. Subsanado → Aprobado, A subsanar o Rechazado. Corregir evaluación
cambia a Aprobado, Rechazado o Subsanado con motivo obligatorio; de Pendiente o Rechazado a Aprobado,
recomienda reprocesar el cruce (N4.2).

### Validaciones

| dato | regla | mensaje |
|-|-|-|
| Número de expediente | opcional; formato GDE `^EX-\d{4}-\d+-APN-[A-Z0-9]+#[A-Z0-9]+$` | Revisá el formato: EX-año-número-APN-repartición. Por ejemplo, EX-2026-108480391-APN-DDNAYF#MCH |
| Archivo Excel | obligatorio, .xlsx, hasta 5 MB, armado con la plantilla | Obligatorio. Excel (.xlsx) de hasta 5 MB, armado con la plantilla |
| Documento de la persona | CUIL de 11 dígitos | Documento: tiene que ser el CUIL, de 11 dígitos. Se cargó un DNI de 8 |
| Localidad | ID que pertenece al municipio | Localidad: el ID 1234 no pertenece al municipio 56 |
| Persona responsable | obligatoria para menores de 18; si se carga algún dato, se completan todos (D6) | Persona responsable: hay datos cargados, pero faltan el documento y la fecha de nacimiento |
| Documentos del legajo | PDF, JPG o PNG, hasta 10 MB, validado en el servidor (D5) | — |
| Respuesta a una subsanación | al menos un archivo; descripción de hasta 255 caracteres | Hasta 255 caracteres |
| Adjuntos de Pedir subsanación y Rechazar | opcional, hasta 5 archivos de 10 MB | Opcional. Hasta 5 archivos de 10 MB |
| Detalle de Pedir subsanación | obligatorio si no se marcó ninguna observación | Obligatorio si no marcaste ninguna observación |
| Justificación de Aprobar | obligatoria si la identidad no está validada | Queda en el historial del legajo |
| Motivo | obligatorio en Corregir evaluación, Suspender, Dar de baja, Reactivar y Reabrir | — |

Los mensajes de error dicen el campo y qué corregir, sin formato técnico (D7). Los formularios llevan
`noValidate`: nunca los globos del navegador.

### Diálogos

Todos con el `Dialog` de MUI, `aria-labelledby` hacia el título, Cancelar a la izquierda y la acción a la
derecha. Los textos de ejemplo usan los datos de las pantallas.

| diálogo | título | texto | acción principal |
|-|-|-|-|
| Eliminar expediente | ¿Eliminar el expediente 290? | En espera · Corrientes · creado el 07/10/2026. Sus 26 legajos no se borran: solo se desvinculan del expediente. Esta acción no se puede deshacer. | Eliminar expediente (Error) |
| Asignar equipo técnico | Asignar equipo técnico al expediente 295 | Buenos Aires · Asignado · 2 legajos a subsanar. El equipo técnico asignado revisa los legajos y pide las subsanaciones. | Guardar asignación |
| Corregir registro | Corregir la fila 7 del Excel | Sosa, Martina. Corregí los campos marcados: al guardar, la fila se vuelve a validar y, si está bien, se crea el legajo. | Guardar y validar |
| Confirmar envío | ¿Confirmar el envío del expediente 297? | Buenos Aires · 1 legajo con la documentación completa. Después del envío ya no vas a poder eliminar legajos, editar datos personales ni reemplazar documentos: las correcciones se piden por subsanación. | Confirmar envío |
| Aprobar | ¿Aprobar el legajo 1661? | Mariela Acosta · CUIL 27-28441963-1 · responsable y beneficiaria. Al aprobar, el legajo pasa a Aprobado y entra al próximo cruce. Aprobar no publica comentarios a la provincia. | Aprobar legajo |
| Pedir subsanación | Pedir subsanación del legajo 1661 | Elegí qué observaciones ve la provincia: las nuevas vienen marcadas y las ya comunicadas, no. El legajo sale del cupo hasta que se apruebe. | Pedir subsanación |
| Rechazar | Rechazar el legajo 1661 | Elegí las observaciones que explican el rechazo. La provincia las va a ver. | Rechazar legajo (Error) |
| Validación RENAPER | Validación RENAPER · Mariela Acosta | Datos cargados por la provincia comparados con RENAPER. Si las diferencias no cambian la identidad, aceptala: el resultado queda guardado en el legajo. Si hay que corregir algo, pedilo con Pedir subsanación. | Aceptar identidad |
| Corregir evaluación | Corregir la evaluación del legajo 1661 | Mariela Acosta · hoy Aprobado. El cambio queda registrado en el historial del legajo y la provincia lo ve. | Corregir evaluación |
| Subir Excel de cruce | Subir Excel de cruce del expediente 294 | El cruce con SINTyS marca las coincidencias, asigna el cupo y genera el PRD. Al terminar, el expediente pasa a Cruce finalizado. | Ejecutar cruce |
| Finalizar | ¿Finalizar el expediente 308? | Misiones · cruce ejecutado. Al finalizar, el expediente pasa a Finalizado y las personas aprobadas con lugar en el cupo quedan en el padrón. Más un Alert info: El cupo otorgado queda cerrado. | Finalizar expediente |
| Reabrir | ¿Reabrir el expediente 308? | Vuelve a Cruce finalizado: se puede reprocesar el cruce y corregir evaluaciones. Después hay que volver a finalizarlo. | Reabrir expediente |
| Suspender | ¿Suspender a Rocío Mamani? | Legajo 2104 · en el cupo desde el 12/09/2026. Mientras esté en suspensión no cobra, pero conserva su lugar. | Suspender |
| Dar de baja | ¿Dar de baja a Rocío Mamani? | Legajo 2104 · en el cupo desde el 12/09/2026. Más un Alert: La baja libera el lugar en el cupo. | Dar de baja (Error) |
| Reactivar | ¿Reactivar a Julieta Choque? | Legajo 2033 · en suspensión desde el 03/11/2026. Vuelve a cobrar desde el próximo expediente de pago. | Reactivar |

### Snackbars

Abajo a la izquierda, Alert filled success, con cruz y `autoHideDuration` de 6 segundos (núcleo).

| después de | mensaje |
|-|-|
| Crear expediente | Expediente 258 creado: se cargaron 24 legajos |
| Confirmar envío | Expediente 297 enviado a Nación |
| Confirmar subsanación | Subsanación del legajo 1659 confirmada |
| Eliminar expediente | Expediente 290 eliminado |
| Aprobar | Legajo 1661 aprobado |
| Pedir subsanación | Subsanación pedida para el legajo 1661 |
| Rechazar | Legajo 1661 rechazado |
| Aceptar identidad | Identidad de Mariela Acosta aceptada: quedó guardada en el legajo |
| Ejecutar cruce | Cruce finalizado: 1 legajo dentro del cupo. PRD generado. |
| Finalizar | Expediente 308 finalizado: el cupo otorgado quedó cerrado |
| Reabrir | Expediente 308 reabierto: ya podés reprocesar el cruce |
| Suspender | Rocío Mamani quedó en suspensión: conserva su lugar en el cupo |
| Dar de baja | Baja de Rocío Mamani realizada: se liberó un lugar en el cupo |
| Reactivar | Julieta Choque se reactivó: vuelve a cobrar desde el próximo pago |
| Corregir evaluación a Aprobado | sin dibujar: Evaluación corregida, con la acción Reprocesar cruce |

## Orden de implementación

1. **Bandejas por rol** con Sisoc/Expediente row (Novedad incluida), diálogos y Snackbar.
2. **Detalle del expediente** con Sisoc/Expediente actions, el aviso de próximo paso, cupo, datos generales
y Sisoc/Legajo row.
3. **Circuito de Provincia:** Nuevo expediente con Sisoc/Preview cell y creación en un paso, registros con
errores (Sisoc/Error record row), documentación y respuesta a subsanaciones (Sisoc/Subsanation response).
4. **Revisión técnica:** detalle del legajo (Sisoc/Legajo dimension, Notice item), diálogos de decisión,
RENAPER con Aceptar identidad (Sisoc/Renaper compare row) y cruce.
5. **Finalizar y reabrir**, con los bloqueos del estado Finalizado.
6. **Cupo y reporte:** Sisoc/Cupo row, Sisoc/Movement row y Bar row, con los Snackbars de cupo.

**Verificar:**
- Las tablas hacen scroll horizontal por debajo de su mínimo, con Acciones fija.
- Cada rol ve solo sus acciones, y la pantalla y el servidor aplican la misma regla.
- El aviso de próximo paso cambia con el estado y el rol.
- La campanita se enciende y se apaga según la tabla de Novedad.
- Con el expediente Finalizado no queda disponible ninguna acción que cambie el cupo o los legajos.
- Los dos modos pasan el contraste: en Figma, 5.632 textos por modo y 1.725 íconos en oscuro, sin fallas.

## Índice de pantallas en Figma

Archivo **Nuevo DS SISOC**, página 🖥️ Pantallas. Cada pantalla tiene su par oscuro en la misma posición de la sección oscura.

| pantalla | claro | oscuro |
|-|-|-|
| Bandeja de expedientes · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1666-40808) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-73623) |
| Expediente · En espera · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1776-45326) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74548) |
| Expediente · Confirmación de envío · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1692-43397) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-73971) |
| Expediente · Recepcionado · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1692-43896) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74049) |
| Expediente · Asignado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1666-40855) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-73678) |
| Expediente · Cruce finalizado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1692-44352) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74133) |
| Expediente · Cruce finalizado · Finalizar · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1923-70409) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78181) |
| Expediente · Finalizado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1923-70556) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78274) |
| Expediente · Finalizado · Expediente finalizado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1923-70967) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78356) |
| Expediente · Finalizado · Reabrir · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1923-71402) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78439) |
| Expediente · Cruce finalizado · Reabierto · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1923-71860) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78534) |
| Bandeja de expedientes · Eliminar expediente · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1667-41688) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-73760) |
| Bandeja de expedientes · Asignar equipo técnico · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1667-41756) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-73825) |
| Bandeja de expedientes · Expediente eliminado · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1723-43670) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74400) |
| Bandeja de expedientes · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1776-44164) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74456) |
| Nuevo expediente · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1701-43391) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74215) |
| Nuevo expediente · Vista previa · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1718-44110) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74270) |
| Nuevo expediente · Número inválido · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1842-54076) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77643) |
| Expediente · En espera · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1692-42889) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-73893) |
| Expediente · En espera · Con errores · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1779-45706) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74868) |
| Expediente · En espera · Corregir registro · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1779-47021) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74966) |
| Expediente · En espera · Confirmar envío · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1780-46857) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75157) |
| Expediente · Confirmación de envío · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1776-45612) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74626) |
| Expediente · Confirmación de envío · Envío confirmado · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1780-47155) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75245) |
| Expediente · Asignado · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1776-45910) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74704) |
| Expediente · Asignado · Subsanación confirmada · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1781-47381) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75409) |
| Expediente · Cruce finalizado · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1776-46346) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74786) |
| Expediente · Finalizado · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1923-71962) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78617) |
| Legajo · En espera · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1780-46490) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75091) |
| Legajo · A subsanar · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1781-47027) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75324) |
| Legajo · A subsanar · Identidad · Provincia | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1790-51117) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76687) |
| Bandeja de expedientes · Equipo técnico | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1776-44656) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-74504) |
| Legajo · Subsanado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1787-47542) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75492) |
| Legajo · Aprobar · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1788-47718) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75589) |
| Legajo · Pedir subsanación · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1788-48013) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75700) |
| Legajo · Rechazar · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1788-48354) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75817) |
| Legajo · Validación RENAPER · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1788-48717) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-75934) |
| Legajo · Identidad aceptada · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1892-54975) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77774) |
| Legajo · Aprobar · Identidad aceptada · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1892-55273) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77872) |
| Expediente · Asignado · Legajo aprobado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1789-48623) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76054) |
| Expediente · Asignado · Subsanación pedida · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1789-49062) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76137) |
| Expediente · Asignado · Legajo rechazado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1789-49501) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76220) |
| Expediente · Asignado · Subir Excel de cruce · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1790-50620) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76591) |
| Expediente · Cruce finalizado · Cruce ejecutado · Nación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1789-49940) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76303) |
| Legajo · Aprobado · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1790-49989) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76386) |
| Legajo · Corregir evaluación · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1790-50289) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76481) |
| Dashboard de cupos · Con cupo activo · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1798-51533) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76771) |
| Dashboard de cupos · En suspensión · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1800-51132) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76835) |
| Dashboard de cupos · Lista de espera · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1800-51512) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76896) |
| Dashboard de cupos · Movimientos · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1800-51940) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-76959) |
| Dashboard de cupos · Suspender · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1800-52758) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77085) |
| Dashboard de cupos · Persona suspendida · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1892-55674) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77979) |
| Dashboard de cupos · Dar de baja · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1800-53104) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77160) |
| Dashboard de cupos · Baja realizada · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1892-56033) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78044) |
| Dashboard de cupos · Reactivar · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1800-53473) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77236) |
| Dashboard de cupos · Persona reactivada · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1892-56389) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-78109) |
| Reporte por provincias · Coordinación | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1801-54027) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77570) |
| Dashboard de cupos · Pagos · Coordinación (fuera de alcance) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1800-52348) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77023) |
| Dashboard de cupos · Generar expediente de pago · Coordinación (fuera de alcance) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1801-53399) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77426) |
| Pago · Enviado · Coordinación (fuera de alcance) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1801-52692) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77308) |
| Pago · Cargar respuesta SINTyS · Coordinación (fuera de alcance) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1801-53723) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77500) |
| Pago · Respuesta cargada · Coordinación (fuera de alcance) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1801-53043) | [abrir](https://www.figma.com/design/lKUMJNfqRo8f8zik5VSpnx/Nuevo-DS-SISOC?node-id=1927-77367) |

## Pendientes

- **Diseño pendiente:** Reprocesar todos y el bloque de registros con errores en En espera; Eliminar
registro y Eliminar legajo; Editar datos del legajo (formulario); Ver familias; pantalla de Historial;
Agregar comentario técnico; estado de proceso del cruce; formulario de Nuevo expediente con errores;
Snackbar de Corregir evaluación con Reprocesar cruce.
- **Pantallas · Nación compartidas:** Coordinación y equipo técnico ven la misma pantalla, así que Editar
en los legajos de Cruce finalizado también se ve en las de equipo técnico. En código, Editar es solo para
Coordinación.
- **Pagos:** fuera de alcance. Si se retoman, falta definir el estado del pago después de cargar la
respuesta de SINTyS (N10).
- **Ícono del módulo:** el `Program icon` usa Restaurant de forma provisoria.
- **Núcleo (chat Núcleo DS):** pasar `Sisoc/Filter chip` al núcleo, porque lo usan PAS y Celiaquía.
