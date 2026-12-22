# Núcleo de componentes — SISOC Design System

Versión 5, del 14/12/2026. Los componentes que usan todos los módulos o más de uno: los de MUI configurados
con el theme, la navegación y las composiciones compartidas. Cada módulo tiene además su archivo
(`modulo-pas.md`, `modulo-inet.md`, etc.) con sus componentes propios.
Cada componente tiene en Figma (archivo **Nuevo DS SISOC**, página 🧩 Componentes) una descripción con
su base en MUI, los tokens y las excepciones; este documento la resume para implementación. Los tokens
se nombran como en `theme.ts`.

Dos prefijos, que indican de dónde sale cada pieza:

- **`MUI/X`:** un componente real de MUI configurado con el theme.
- **`Sisoc/X`:** una composición propia del producto, armada con componentes de MUI. Incluye los
presets de `Chip` (Filter, State, Score y Requirement chip): MUI tiene un solo `Chip`, así que un
preset no puede llevar el prefijo `MUI/`.

**Qué va en el núcleo:** todos los componentes de MUI, y los `Sisoc/` que usan dos módulos o más. Si
un componente de un módulo empieza a usarse en otro, pasa a este archivo.

## Qué cambió

**Versión 5 (14/12/2026):** dos íconos nuevos de MUI para Situación de Calle, Block y Flag: 55 de MUI
y 57 en total. El borde de los campos outlined (`input.outlinedBorder`) pasa a 3:1 en los dos modos;
el valor está en `especificacion-theme.md`. Ningún componente cambia de estructura.

**Versión 4 (18/11/2026):** `Sisoc/Filter chip` pasa al núcleo: lo usan PAS y Celiaquía. El componente no
cambia.

**Versión 3 (18/11/2026):** dos íconos nuevos de MUI para Celiaquía, LockOpen y NotificationsActive:
53 de MUI y 55 en total. No cambian tokens, theme ni componentes.

**Versión 2 (17/11/2026):** pasan al núcleo tres componentes que ya usan dos módulos o más: `Sisoc/File field`
(Ver para ser libres y Celiaquía), `Sisoc/Notice item` (Acceso y hub, y Celiaquía) y `Sisoc/Bar row` (PAS y
Celiaquía). `Notice item` suma dos booleanos, Chip y Meta, apagados por defecto. Siete íconos nuevos de MUI:
51 de MUI y 53 en total. Cerrar sesión se define como el último ítem del sidebar y no va en el Menu del
avatar; el label pasa a Cerrar sesión, con minúscula.

**Versión 1 (28/10/2026):** primera versión como archivo propio. El contenido es el de la documentación
unificada versión 5, sin cambios de diseño. El historial anterior está en `historial-hasta-v5.md`.

## Reglas que aplican a todos

1. **Ningún componente fija el modo.** Todos heredan claro u oscuro del contenedor. Los de marca
(header, sidebar, footer, navigation card) usan `palette.nav`, que es oscura en los dos modos.
2. **Cerrado o abierto.** Si la cantidad de hijos depende de los datos (pestañas, filas, ítems de
menú, barras de un gráfico), el contenedor no es un componente cerrado: se itera un átomo. Si
depende de un esquema fijo (los grupos de SINTyS, los campos de un programa), el componente trae
una variante por caso y lo que cambia son los valores.
3. **Superficie clickeable completa = `ButtonBase` o `CardActionArea`.** Renderiza un `button`,
así que no admite otros interactivos adentro: los chips y badges que contenga son display.
4. **Paper, Card o ButtonBase.** `Paper variant: outlined` si es solo una superficie con borde.
`Card` si tiene encabezado, contenido o acciones al pie. `ButtonBase` si toda la superficie es
clickeable.
5. **`CardContent` agrega padding propio** (16px, y 24 abajo en el último hijo). El theme lo deja
en 24 parejo.
6. **Sin dato:** se muestra un guión largo (—), nunca un campo vacío.
7. **Capas de estado:** hover 8%, focus 12% y pressed 16% del color del componente, con
`alpha(color, n)`.

---

## 1. Componentes de MUI

| componente | base MUI | variantes y propiedades | para implementar |
|-|-|-|-|
| MUI/Button | Button | 90: size (small, large) × variant (contained, outlined, text) × color (primary, secondary, error) × estado · Start Icon, ícono intercambiable | Contained sin sombra. Outlined con borde `.light` y hover `.main` más 8%. Error es para la acción destructiva de un diálogo de confirmación (Eliminar, Dar de baja); en la página, lo destructivo va como IconButton Error. Secondary Outlined y Text llevan label e ícono en `secondary.text` (override del theme). Ver el pendiente del hover en oscuro en la sección 5 |
| MUI/IconButton | IconButton | 40: size (small 28px, large 48px) × color (default, primary, secondary, error) × estado · ícono | Secondary en `secondary.dark`. Error en `error.main`, para Borrar en las filas de tabla. El foco suma un borde de 2px, no solo el velo |
| MUI/Link | Link | 4 estados · Label | `underline: hover`, `captionBold`. Para acciones inline en tablas |
| MUI/Checkbox | Checkbox | 9: checked (no, sí, indeterminado) × estado | Caja de 18px en un área de 24px, más ajustada que el medium de MUI porque va dentro de tarjetas |
| MUI/Radio | Radio dentro de RadioGroup | 6: checked × estado (enabled, hover, disabled) | Mismo lenguaje que Checkbox: anillo de 20px en un área de 24px. Sin marcar en `action.active`, marcado en `primary.main` |
| MUI/FormControlLabel | FormControlLabel | Control (Radio o Checkbox) · label · ayuda opcional | La ayuda es una segunda línea del label (`caption` en `text.secondary`), no un FormHelperText. Control alineado arriba. Toda la fila es clickeable. Apiladas forman un RadioGroup o un FormGroup |
| MUI/Text field | TextField outlined + InputAdornment start | 8: contenido (placeholder o valor) × multiline (no, sí) × error (no, sí) · label flotante opcional · ícono inicial opcional e intercambiable (Search, Person, Lock, Schedule) | Un solo TextField: la búsqueda es un preset con Search, no otro componente. Alto 56px. Multiline es `multiline minRows={3}` (104px, contenido arriba, crece con el texto) y va sin ícono: es el de Observaciones. Error es la prop `error` con el mensaje en `helperText`: borde en `error.main` (MUI) y etiqueta y ayuda en `error.text` (overrides del theme). Hover y foco no se dibujan: los resuelve el theme |
| MUI/Select | Select dentro de FormControl outlined | 5 estados: enabled, hover, focused, disabled, error · valor · label opcional | Misma caja que Text field (56px) para alinearse en una fila. `IconComponent` ArrowDropDown de 20px en `action.active`. Junto a un Text field va con ancho fijo y el campo en FILL. Los estados son los de `OutlinedInput` en MUI; en error la etiqueta va en `error.text` (override del theme). El menú desplegado es un `Menu` con `MenuItem` |
| MUI/Menu item | MenuItem dentro de Menu | 4 estados: enabled, hover, selected, disabled · Label | El menú es un frame abierto en Figma: la cantidad de opciones depende de los datos. `Menu` con fondo `paper`, radius 4, sombra 8. Opción en `body1`, 36px de alto; seleccionada en `primary.main` al 8%; deshabilitada en `text.disabled` (override del theme) |
| MUI/FormHelperText | FormHelperText | default, error · texto | En código es `helperText`. La regla del campo va como ayuda desde el principio (Entre 5 y 100 estudiantes) y pasa a error solo si no se cumple. Error en `error.text` |
| MUI/TablePagination | TablePagination | selector de filas opcional · textos | `labelRowsPerPage` Filas por página y `labelDisplayedRows` en español (1–6 de 140). Anterior deshabilitado en la primera página y siguiente en la última |
| MUI/Tab | Tab | 4 estados · Label · ícono opcional | Van dentro de `Tabs` con `indicatorColor` y `textColor` en secondary. No hay componente contenedor en Figma: la cantidad de pestañas depende de la pantalla |
| MUI/Avatar | Avatar | 9: tamaño (24, 32, 40) × contenido (imagen, iniciales, ícono) · badge | Display puro |
| MUI/Alert | Alert | 12: severidad × variant (filled, outlined, standard) · volanta, título, descripción, acción, cerrar | Standard y Outlined con textos e ícono en `{severity}.text` (override del theme: MUI pinta el ícono en `main`). El ícono va siempre del color del texto. Filled con fondo `main` y texto `contrastText` en los dos modos (override del theme). La acción también existe en Filled: es la del Snackbar. Es la base de los avisos del sistema |
| MUI/Snackbar | Snackbar + Alert filled | open, closed | Confirmación de una acción sin decisión: reemplaza a las tarjetas modales de éxito. `anchorOrigin` abajo a la izquierda, a `spacing(3)` del sidebar; `autoHideDuration` 6000; el Alert con `elevation={6}`; ancho 520px. Si hay un paso recomendado, va como `action` del Alert (Crear comisión), no como un modal |
| MUI/Circular progress | CircularProgress determinate + Typography | 3: incumplido, parcial, cumplido | 64px. El color sale del puntaje; el track va en `action.disabledBackground` |
| MUI/Linear progress | LinearProgress determinate + Typography | 11: 0 a 100% | Display puro |
| MUI/Timeline item | TimelineItem | 3: completado, actual, pendiente · fecha, descripción | Vive en `@mui/lab`, con API no estable. Alternativa: Box y Stack |
| MUI/Step | Step + StepLabel + StepConnector | 3: completado, activo, pendiente · número, label, estado, conector | Dentro de `Stepper` |
| MUI/Breadcrumbs | Breadcrumbs | Current | Link para los niveles anteriores, Typography para el actual |
| MUI/List item | ListItemButton + ListItemIcon + ListItemText | 27: nivel (1, 2, 3) × estado × caret · Label, ícono | Solo navegación de marca. Sangría 16, 32 y 48px. Submenús con Collapse |

## 2. Navegación y estructura

| componente | base MUI | propiedades | para implementar |
|-|-|-|-|
| Sisoc/Header | AppBar fixed + Toolbar | Mode toggle | `nav.surface`, línea inferior ámbar de 4px, shadow 2. Solo el avatar: abre un Menu con el nombre y el rol. Cerrar sesión no va en ese Menu: es el último ítem del sidebar. Logo y textura de marca sin tokenizar |
| Sisoc/Footer | Box o Paper | — | Composición simple con el logo del Ministerio |

La barra pública (`Sisoc/Public header`) está en `modulo-acceso-hub.md`, y la tarjeta de navegación
de PAS (`Sisoc/Navigation card`), en `modulo-pas.md`.

**Sidebar.** No es un componente: es un `Drawer` con una `List` de `MUI/List item`, porque los
ítems dependen de los módulos de cada persona. Tiene tres niveles:

1. Secciones (Módulos, Administración, Tableros), con la clase `sisoc-section`.
2. Módulos.
3. Tareas del módulo, con el marcador SubdirectoryArrowRight. En PAS son Panel de control (las
pantallas 01 a 04) y Dashboard.

En el ítem donde estás, toda la cadena queda seleccionada: Módulos, Historia Social Digital y
Buscar.

**Cerrar sesión** es el último ítem, al pie del sidebar y separado del resto: nivel 1, ícono Logout, label
Cerrar sesión (con minúscula). Es el único lugar donde está, en todas las pantallas; el Menu del avatar no
lo repite. Si se despliegan varias secciones, la lista puede superar el alto disponible: el bloque de ítems
lleva `overflow-y: auto` y Cerrar sesión queda fuera de ese scroll.

## 3. Composiciones compartidas

| componente | base MUI | variantes y propiedades | para implementar |
|-|-|-|-|
| Sisoc/State chip | Chip | 6 colores · Label · punto opcional | Display puro. Fondo `{color}.main` y texto `{color}.contrastText`; el Neutral va con `action.selected` y `text.primary` (es el `default` de Chip en el theme). Criterio de color en la sección 4 |
| Sisoc/Stat card | Card + Typography | 5 colores · volanta, valor, referencia | El color refuerza el significado del dato, no se calcula |
| Sisoc/Key figure | Box + Typography | valor, label, divisor | Sin superficie propia. Valor en h4Bold. El divisor se apaga en la primera de la fila |
| Sisoc/Status row | Stack row space-between | label, valor | Átomo de Service status. También va apilada en Estado operativo del Dashboard de PAS |
| Sisoc/Program icon | Avatar rounded + SvgIcon | tamaño 44 o 56 · ícono | Fondo `primary.main`, ícono en `primary.contrastText` |
| Sisoc/Pending row | ListItem con secondaryAction | Label | Punto en `warning.main`, contador en State chip Neutral. También va en Requieren atención del Dashboard de PAS |
| Sisoc/Filter bar | Stack row: Select (Filtrar por) + control del valor + Button outlined con Add | control del valor (Text field o Select) · Cancelar · ayuda | La barra solo carga. Enter o Agregar filtro crea el chip; después, el campo pasa al primero sin usar y el valor queda vacío. Al tocar un chip, vuelve a la barra para editarlo: el botón dice Actualizar filtro y aparece Cancelar (también con Esc). Nombre y CUE son texto libre; Provincia y Estado, Select; Localidad, un Autocomplete filtrado por la provincia |
| Sisoc/Applied filter | Chip filled medium con `onDelete` y `onClick` | 3: enabled, hover, editing · campo · valor | El label son dos span: el campo en `text.secondary` y el valor en `text.primary`. Editing suma un borde punteado `primary.main` de 1px. Un filtro por campo: uno nuevo del mismo campo reemplaza al anterior. Los filtros se combinan con Y |
| Sisoc/Filter chip | Chip clickable, en un Stack con la selección en el padre (MUI no tiene ChipGroup) | 10: Filled u Outlined × Enabled, Hover, Focused, Selected, Disabled · Label | Filtro rápido de una sola opción activa. Filled: fondo `action.selected` y label `text.primary`; Selected en `primary.main` con `primary.contrastText`. Outlined: borde `divider`; Selected con borde `primary.main` y capa de `primary.main` al 8%. Disabled con `action.disabledBackground` y `action.disabled`. Hover y foco con las capas `action.hover` y `action.focus`. Radius full, alto 32px, tipografía de chip (13px). Lo usan PAS (criticidad, formación) y Celiaquía (estados sobre la bandeja de expedientes) |
| Sisoc/File field | TextField outlined de solo lectura + InputAdornment start con AttachFile + endAdornment con `Button component: label` que envuelve un input file oculto | 3: Empty, Selected, Error · Label (opcional), Label text, File name, Quitar (booleano) | Misma caja que Text field (56px). Empty: Ningún archivo seleccionado en el color de placeholder y el botón Seleccionar. Selected: nombre del archivo truncado en una línea, IconButton Close (Quitar) y Cambiar. Error: borde `error.main` y etiqueta `error.text`, con el mensaje en `helperText`. Con un archivo obligatorio, Quitar va en false: solo se reemplaza. La regla de formato y tamaño va en `helperText`. Lo usan Ver para ser libres y Celiaquía |
| Sisoc/Notice item | Box con borderTop + Stack: fila con Typography y Chip, detalle y meta | Title, Description · Chip (booleano, con un `Sisoc/State chip` expuesto) · Meta (booleano) con Meta text | Un aviso o comentario: título en `subtitle1Medium` y `text.primary`, detalle en `body2` y `text.secondary`, meta en `caption` y `text.secondary` (autoría y fecha). El chip va a la derecha del título, centrado, con gap `spacing(1)`. Borde superior `divider`, padding `spacing(2)` vertical y `spacing(0.5)` entre líneas. Chip y Meta van apagados por defecto. Se apilan: la cantidad depende de los datos. Es el átomo de Notice panel (Acceso y hub) y de los comentarios técnicos de Celiaquía, con Chip y Meta encendidos |
| Sisoc/Bar row | `BarChart` horizontal de `@mui/x-charts`, o Box + LinearProgress determinate | Label · Value | Una barra con su etiqueta y su valor. Etiqueta en `body2` (140px), riel en `action.disabledBackground` y barra en `chart.series5`, de 8px de alto con radius full, valor en `subtitle2` alineado a la derecha (112px). Cada grupo se escala a su propio máximo y el dato está siempre también en texto. Se apila: la cantidad de filas depende de los datos. Lo usan PAS y Celiaquía |

### Sisoc/Data field

Un dato de solo lectura: etiqueta arriba, valor abajo. Es el átomo de todos los paneles de datos.

- **Base:** dos Typography. En HTML, un `dt` y un `dd` dentro de un `dl`.
- **Estilo:** etiqueta en `caption` y `text.secondary`; valor en `subtitle2` y `text.primary`,
sin gap entre las dos líneas.
- **Grupo:** un Stack vertical con gap `spacing(1)`, con el título en `overline`.
- **Sin dato:** guión largo.

```tsx
<Stack component="dl" spacing={1}>
  <Typography variant="overline" color="text.primary">Automotores</Typography>
  <div>
    <Typography component="dt" variant="caption" color="text.secondary">Dominio</Typography>
    <Typography component="dd" variant="subtitle2" sx={{ m: 0 }}>{valor ?? '—'}</Typography>
  </div>
</Stack>
```

### Filas de tabla: el patrón común

Lo usan las tablas de INET y de Ver para ser libres; cada módulo documenta sus filas con sus
columnas y su ancho mínimo.

Todas son `TableRow` con `TableCell`, con una variante Head (en `TableHead`) y Body (en
`TableBody`), y se iteran: la cantidad de filas depende de los datos. Comparten los estilos de la
tabla del theme (encabezado en `overline` y `text.secondary`, celdas en `body2`, separador
`divider`), padding `spacing(1)` vertical y `spacing(2)` horizontal, y gap de `spacing(0.5)` entre
acciones.

Las celdas numéricas van con `align: right`. Por debajo del ancho mínimo útil, la tabla va con
scroll horizontal (`TableContainer` con `overflow-x: auto`). Cada IconButton de una fila lleva
`Tooltip` y `aria-label` con el nombre de la acción: en Figma no están dibujados, pero en código
son obligatorios.

## 4. Criterios de color para chips y progreso

**Regla de severidad** (Score chip, Circular progress, Linear progress, Alert message):

| valor | estado | color |
|-|-|-|
| 0 | No iniciado | error |
| 1 a 99 | En curso / Parcial | warning |
| 100 o más | Aprobado / Cumplido | success |

**`Sisoc/State chip`:**

- **success:** un programa activo, o algo aprobado u operativo.
- **warning:** lo que requiere mirarse, como alertas detectadas o revisiones pendientes.
- **error:** lo que ya bloquea o exige actuar: suspender, bloqueado, incumplido, persona
fallecida.
- **info:** en gestión o abierto.
- **neutral:** egresado, o una categoría que clasifica sin medir gravedad.
- **primary:** reactivado.

Los contadores de alertas van en warning, para no confundirse con la acción Suspender.

**Stat card:** su color refuerza el significado del dato y no se calcula.

Cada módulo documenta en su archivo cómo aplica estos criterios a sus estados.

## 5. Pendientes que afectan la implementación

- **Hover de Contained Primary y Error en modo oscuro.** El texto (`contrastText`, oscuro en
oscuro) sobre el tono `dark` queda en 3.15:1 y 3.51:1. Hay una propuesta de tokens
`primary.hover` y `error.hover` en espera.
- **Dialog.** En Figma cada pantalla dibuja su diálogo; no hay componente y no está previsto. En
código es el `Dialog` de MUI con el backdrop del theme.

Los pendientes de cada módulo están en su archivo.

## 6. Íconos

57 íconos, todos de 24px, con el color heredado del contenedor.

**De `@mui/icons-material` (55).** Se importan con el mismo nombre más `Icon`
(`Download` → `DownloadIcon`):

Add, Apps, ArrowBack, ArrowDownward, ArrowDropDown, ArrowForward, ArrowUpward, AttachFile, Block,
CalendarToday, Cancel, Check, ChevronLeft, ChevronRight, ChildFriendly, Close, DarkModeOutlined,
Dashboard, Delete, Download, Edit, ErrorOutline, EscalatorWarning, ExpandMore, FileCopy, Flag,
History, Home, InfoOutlined, Inventory2, LocationOn, Lock, LockOpen, Logout, MoveToInbox,
NotificationsActive, Pause, Person, PersonAdd, PersonRemove, PlayArrow, Refresh, Remove, Restaurant,
Schedule, School, Search, Send, Settings, Star, SubdirectoryArrowRight, TaskAlt, UploadFile,
Visibility, WarningAmber.

**Propios (2).** Se suman como SVG envueltos en `SvgIcon`, para que hereden tamaño y color:

| ícono | equivalente cercano en MUI |
|-|-|
| Sisoc/Icon/FamilyShield | HealthAndSafety o Shield. Es el ícono de Centros de Familia en todo el sistema: tarjeta del hub, Transfer card y gráfico. Centros de Primera Infancia usa ChildFriendly |
| Sisoc/Icon/Eyeglasses | sin equivalente. Es el ícono de Ver para ser libres |
