# Núcleo de implementación — SISOC Design System

Versión 4, del 14/12/2026. El orden para llevar el design system a código con MUI 5, en lo que es común a
todos los módulos: theme, componentes de MUI, estructura de la aplicación y composiciones
compartidas. Cada módulo tiene su archivo con sus componentes, pantallas, comportamiento y
pendientes. Acompaña a `theme.ts`, `especificacion-theme.md` y `nucleo-componentes.md`.

## Cómo está organizada la documentación

| archivo | para quién | qué tiene |
|-|-|-|
| `theme.ts` y `especificacion-theme.md` | todos | el theme y su explicación |
| `nucleo-componentes.md` | todos | componentes de MUI, navegación, compartidos, criterios de color e íconos |
| `nucleo-implementacion.md` | todos | este archivo: etapas comunes, verificación final y pendientes generales |
| `modulo-acceso-hub.md` | inicio público, acceso y hub | componentes, pantallas y pendientes del módulo |
| `modulo-pas.md` | PAS | ídem |
| `modulo-inet.md` | INET | ídem |
| `modulo-vpsl.md` | Ver para ser libres | ídem |
| `modulo-hsd.md` | Historia Social Digital (en pausa) | ídem |
| `modulo-celiaquia.md` | Celiaquía (expedientes) | ídem |
| `modulo-datacalle.md` | Situación de Calle (DataCalle y Dispositivos) | ídem |
| `historial-hasta-v5.md` | consulta | los cambios de las versiones 1 a 5, cuando la documentación era un solo juego de archivos |

Cada archivo tiene su propia versión. Quien desarrolla un módulo necesita el theme, su
especificación, los dos archivos del núcleo y el archivo de su módulo.

## Qué cambió

**Versión 4 (14/12/2026):** suma `modulo-datacalle.md` a la tabla de archivos. El theme pasa a la
versión 6, con un solo cambio: el borde de los campos outlined llega a 3:1.

**Versión 3 (18/11/2026):** la etapa 4 suma `Sisoc/Filter chip`, que pasó al núcleo.

**Versión 2 (17/11/2026):** suma `modulo-celiaquia.md` a la tabla de archivos. La etapa 4 suma
`Sisoc/File field`, `Sisoc/Notice item` y `Sisoc/Bar row`, que pasaron al núcleo. Cerrar sesión va al pie
del sidebar, no en el Menu del avatar.

**Versión 1 (28/10/2026):** primera versión de la documentación separada en núcleo y módulos. El contenido
es el de la versión 5 unificada, sin cambios de diseño. El historial anterior está en
`historial-hasta-v5.md`.

## Etapa 1 — Theme y fundamentos

1. Instalar `@mui/material@5`, `@emotion/react`, `@emotion/styled` y la fuente Roboto (300, 400,
500 y 700).
2. Copiar `theme.ts` y envolver la app en `ThemeProvider` con `getTheme(mode)` y `CssBaseline`.
3. Guardar la preferencia de modo de cada persona y exponer el toggle, que vive en el header.

**Verificar antes de seguir:**

- **Compila con TypeScript estricto.** El theme aumenta `Palette` y `Typography`: si tu
`tsconfig` excluye `theme.ts`, las claves `nav`, `chart`, `text` y las variantes propias van a
dar error de tipo.
- **Los dos modos se ven bien en una pantalla vacía.** Fondo `#F5F5F4` y paneles blancos en
claro; fondo `#1C1917` y paneles `#292524` en oscuro.
- **La barra y el drawer se leen como marca en los dos modos.** En oscuro la barra no es la
superficie más oscura; se distingue por el tono y por el borde derecho del drawer. Es esperado,
no un error.

## Etapa 2 — Componentes de MUI configurados

Button, IconButton, Link, Checkbox, Radio y FormControlLabel, TextField, Select y
FormHelperText, Tabs y Tab, Chip (filtro, estado, puntaje, requisito y filtro aplicado), Avatar,
Alert, Snackbar, Dialog, Menu y MenuItem, TablePagination, CircularProgress, LinearProgress, Stepper, Breadcrumbs y
Timeline.

- **La mayoría sale del theme** sin código extra. Lo que requiere atención está en la sección 1
de `nucleo-componentes.md`.
- **Timeline vive en `@mui/lab`**, con API no estable. Decidir si se usa o se arma con Box y
Stack.
- **Snackbar:** con un Alert Filled adentro, `elevation={6}`, abajo a la izquierda del contenido y
6 segundos de duración.
- **Select:** sus estados y su menú salen de `OutlinedInput`, `Menu` y `MenuItem` con el theme;
no llevan código extra.
- **TextField en error:** la prop `error` y el mensaje en `helperText`. Los formularios llevan
`noValidate`, para que nunca aparezcan los globos del navegador.

**Verificar:** cada componente en los dos modos y en todos sus estados (hover, foco por teclado,
pressed, deshabilitado). El foco por teclado tiene que verse en todos los interactivos.

Los paquetes que suma un módulo (por ejemplo `@mui/x-date-pickers` en INET o `@mui/x-charts` en PAS
y HSD) están en el archivo de ese módulo.

## Etapa 3 — Estructura de la aplicación

Header (AppBar), sidebar (Drawer con List), footer y el layout de página.

- **Sidebar en tres niveles**, con Collapse para desplegar. La clase `sisoc-section` va en los
ítems de primer nivel. El ítem donde estás y toda su cadena quedan seleccionados. En PAS, el
tercer nivel es Panel de control y Dashboard.
- **`nav.accent` va solo en el seleccionado.** Un ítem desplegable no se pinta de ámbar: lo indica
el chevron.
- **Header:** solo el avatar. El nombre y el rol van en el Menu que abre.
- **Cerrar sesión:** último ítem del sidebar, al pie y fuera del scroll del bloque de ítems. No se repite
en el Menu del avatar.

**Verificar:** navegar con teclado todo el sidebar; el contraste del ítem seleccionado en los dos
modos (nav.accent sobre nav.surfaceSelected da 5.16:1 en oscuro).

## Etapa 4 — Composiciones compartidas

Antes que las de cada módulo, porque varios las usan:

1. **Sisoc/Data field**, el átomo de los datos de solo lectura.
2. **Sisoc/State chip** con sus seis colores, y los criterios de color del núcleo.
3. **Sisoc/Stat card** y **Sisoc/Key figure.**
4. **Sisoc/Status row** y **Sisoc/Pending row.**
5. **Sisoc/Program icon.**
6. **Sisoc/Filter bar** con **Sisoc/Applied filter**, y **Sisoc/Filter chip** para los filtros rápidos.
7. **Sisoc/File field**, sobre el mismo `OutlinedInput` de TextField.
8. **Sisoc/Notice item**, con Chip y Meta opcionales.
9. **Sisoc/Bar row.** Con `BarChart` de `@mui/x-charts`, o con Box y LinearProgress si el módulo no suma
ese paquete.
10. **El patrón de filas de tabla:** `TableRow` y `TableCell` iterados, scroll horizontal por debajo
del ancho mínimo, y cada IconButton con `Tooltip` y `aria-label`.

**Verificar:** las tablas tienen scroll horizontal por debajo de su ancho mínimo, que está en el
archivo de cada módulo, y ningún grupo de datos se corta entre columnas.

## Etapa 5 — Cada módulo

Con lo anterior hecho, cada módulo sigue su archivo: sus componentes, el orden en que conviene
armarlos, sus pantallas y su comportamiento.

## Verificación final

Antes de dar una pantalla por terminada:

1. **Contraste en los dos modos.** Texto a 4.5:1 como mínimo, o 3:1 para texto grande (24px, o
18.66px en negrita). Los elementos de interfaz y los íconos, a 3:1. El texto deshabilitado está
exento. En Figma se midió así cada texto y cada ícono de las 104 pantallas de la versión 2 (2432
íconos), en los dos modos, con cero fallas. En las 6 pantallas nuevas de la versión 3 se midieron
los textos de lo agregado y los íconos de los botones nuevos, también sin fallas. En las 52 pantallas de
Ver para ser libres de la versión 4 se midió cada texto en los dos modos, sin fallas. En código conviene repetirlo con una herramienta automática (axe o
similar).
2. **Nada con colores fijos en el código de los componentes.** Todo sale de `theme.palette`. Las
únicas excepciones son las de la sección 7 de la especificación del theme.
3. **Foco por teclado visible** en todo lo interactivo.
4. **El gráfico nunca es la única vía para leer un dato:** el monto está también en texto.

## Pendientes generales

Afectan la implementación y conviene seguirlos con el equipo de UX:

- **Hover de Contained Primary y Error en modo oscuro:** el texto queda en 3.15:1 y 3.51:1. Hay
una propuesta de tokens `primary.hover` y `error.hover` en espera.
- **Dialog:** en Figma no es un componente y no está previsto; cada pantalla lo dibuja. En código
es el `Dialog` de MUI.
- **Nombres reales** de los módulos y sus pantallas.

Los pendientes de cada módulo están en su archivo.
