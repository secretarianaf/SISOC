# Especificación del theme — SISOC Design System

Acompaña a `theme.ts`. Todo lo que figura acá sale del archivo de Figma **Nuevo DS SISOC**
(colección Sisoc Tokens, modos Light y Dark) y fue validado contra MUI 5.18 real: el theme
compila con TypeScript estricto, se construye en los dos modos y sus valores coinciden con Figma.

Es una foto: versión 6, del 14/12/2026. Si cambia un token en Figma, hay que regenerar el theme y
este documento. El theme tiene 23 overrides; los cambios de cada versión están en "Qué cambió".
El theme es parte del núcleo de la documentación (ver `nucleo-implementacion.md`). El historial
hasta la versión 5 está en `historial-hasta-v5.md`.

## Qué cambió

**Versión 6 (14/12/2026):** `input.outlinedBorder` pasa de negro y blanco al 23% (el default de
MUI) a negro 45% en claro y blanco 38% en oscuro. Con el 23%, el borde de Text field, Select y File
field daba 1.74:1 en claro y 2.12:1 en oscuro contra `background.paper`, por debajo del 3:1 que
pide WCAG 1.4.11 para el límite de un control. Ahora da 3.35:1 y 3.45:1 sobre `paper`, y 3.31:1
y 3.57:1 sobre `default`. Lo detectó el módulo Situación de Calle. No cambia ningún override.

**Versión 5 (28/10/2026):** el theme es el mismo de las versiones 2, 3 y 4; ajusta la documentación
del módulo PAS, sin cambios de tokens.

## Uso

```tsx
import { ThemeProvider, CssBaseline } from '@mui/material';
import { getTheme } from './theme';

<ThemeProvider theme={getTheme(mode)}>   // mode: 'light' | 'dark'
  <CssBaseline />
  <App />
</ThemeProvider>
```

Todas las pantallas se diseñaron para funcionar en los dos modos. El modo lo decide el usuario
con el toggle del header; ningún componente fija un modo propio.

---

## 1. Tonos y modos son cosas distintas

Es el error más fácil de cometer con este theme.

Los **tonos** `light`, `main` y `dark` son variaciones del mismo color para estados: `main` en
reposo, `dark` en hover, `light` para bordes y fondos tenues. No tienen relación con el modo oscuro.

Los **modos** son dos paletas completas. En oscuro, la escala entera se corre un paso hacia el claro:

| | modo claro | modo oscuro |
|-|-|-|
| primary.light | #379F9B | #54C4C0 |
| primary.main | #04756F | #379F9B |
| primary.dark | #045F5B | #04756F |

### La clave `text` de cada color

Cada color de la paleta tiene una clave extra, `text`: el tono para usarlo **como texto** sobre
una superficie neutra. Apunta al oscuro en claro y al claro en oscuro.

**Nunca uses `palette.{color}.dark` como color de texto.** No invierte con el modo: en pantallas
oscuras queda en 2.96:1. Usá `palette.{color}.text`.

`contrastText` está calculado contra `main`. Sirve para texto sobre un fondo `main`, no sobre
`dark` ni sobre `light`.

`warning` y `secondary` tienen además `darker`, un paso más oscuro, porque el naranja y el ámbar
no llegan a 4.5:1 como texto sobre blanco ni en su tono `dark`.

## 2. Paleta

### Colores semánticos

| color | light | main | dark | contrastText | text | darker |
|-|-|-|-|-|-|-|
| primary · claro | #379F9B | #04756F | #045F5B | #FFFFFF | #045F5B | |
| primary · oscuro | #54C4C0 | #379F9B | #04756F | #1C1917 | #54C4C0 | |
| secondary · claro | #FFCD33 | #FFC000 | #B38600 | #1C1917 | #7A5C00 | #7A5C00 |
| secondary · oscuro | #FFDD75 | #FFCD33 | #FFC000 | #1C1917 | #FFDD75 | #B38600 |
| error · claro | #EF5350 | #D32F2F | #C62828 | #FFFFFF | #C62828 | |
| error · oscuro | #F59593 | #F05956 | #D32F2F | #1C1917 | #F59593 | |
| warning · claro | #FF9800 | #ED6C02 | #E65100 | #1C1917 | #8A3A00 | #8A3A00 |
| warning · oscuro | #FFB74D | #FF9800 | #ED6C02 | #1C1917 | #FFB74D | #E65100 |
| info · claro | #03A9F4 | #01699F | #01579B | #FFFFFF | #01579B | |
| info · oscuro | #3DC1FD | #03A9F4 | #0288D1 | #1C1917 | #3DC1FD | |
| success · claro | #4CAF50 | #2E7D32 | #1B5E20 | #FFFFFF | #1B5E20 | |
| success · oscuro | #79C57C | #4CAF50 | #2E7D32 | #1C1917 | #79C57C | |

`primary.contrastText` es `#1C1917` en modo oscuro porque el primary aclarado no llega al
contraste con blanco. Por eso los botones Contained Primary llevan texto oscuro en oscuro: es el
mismo cálculo que hace MUI y es el comportamiento esperado.

### Superficies, texto y acción

| token | claro | oscuro |
|-|-|-|
| background.default | #F5F5F4 | #1C1917 |
| background.paper | #FFFFFF | #292524 |
| text.primary | #1C1917 | #FAFAF9 |
| text.secondary | #57534E | #A8A29E |
| text.disabled | #A8A29E | #78716C |
| divider | #E7E5E4 | #44403C |
| action.active | negro 54% | #FFFFFF |
| action.hover | negro 4% | blanco 8% |
| action.selected | negro 8% | blanco 16% |
| action.focus | negro 12% | blanco 12% |
| action.disabled | negro 26% | blanco 30% |
| action.disabledBackground | negro 12% | blanco 12% |
| input.outlinedBorder | negro 45% | blanco 38% |
| backdrop | negro 50% | negro 50% |

Jerarquía de superficies: fondo de pantalla en `background.default`, panel o tarjeta en
`background.paper`, bloque destacado con una capa `action.hover` sobre el panel. A diferencia del
default de MUI, `default` y `paper` son distintos, porque varios paneles se separan con borde
`divider` en vez de sombra.

`input.outlinedBorder` es el borde de `OutlinedInput` en reposo. No es `divider`: es su propio
token, y es más oscuro que el 23% de MUI para que el límite del campo llegue a 3:1 contra `paper` y
`default` en los dos modos (WCAG 1.4.11). En hover, el borde pasa a `text.primary`, como en MUI.

`backdrop` es el fondo detrás de un Dialog. Vale lo mismo que el default de MUI y es igual en
los dos modos, pero está en la paleta para que salga del token y no de un valor fijo. Lo aplica
`MuiBackdrop`.

`grey` va de 50 (#FAFAF9) a 900 (#1C1917), igual en los dos modos. No se usa directo en
componentes: los componentes usan los tokens semánticos de arriba.

### `palette.nav`: navegación de marca

Header, Sidebar, Footer y Navigation card son superficies de marca: **oscuras en los dos modos**.

| token | claro | oscuro | uso |
|-|-|-|-|
| nav.surface | #045F5B | #073B38 | fondo de la barra y del drawer |
| nav.surfaceSelected | #033F3C | #0A5D58 | sección activa de primer nivel |
| nav.text | #FAFAF9 | #FAFAF9 | texto e íconos |
| nav.textMuted | #D6D3D1 | #D6D3D1 | textos secundarios |
| nav.hover | blanco 8% | blanco 8% | hover de ítems |
| nav.selected | blanco 16% | blanco 16% | seleccionado de niveles 2 y 3 |
| nav.accent | #FFC000 | #FFCD33 | label del ítem seleccionado |
| nav.divider | blanco 12% | blanco 12% | separadores y borde del drawer |

Tres reglas:

1. **`nav.accent` significa una sola cosa: estás acá.** Va solo en el ítem seleccionado, en los
tres niveles del menú. Que un ítem se despliega lo comunica el chevron, no el color.
2. **La sección activa de primer nivel cambia de superficie** a `nav.surfaceSelected`, sin velo.
Un velo blanco desatura el teal y la sección se lee apagada. En el theme, aplicá la clase
`sisoc-section` a los `ListItemButton` de primer nivel.
3. **En modo oscuro la barra no es la superficie más oscura**: la página está en `#1C1917`. Se
distingue por el tono y por el borde derecho del drawer en `nav.divider`. La separación por
luminancia sola daba 1.22:1.

### `palette.chart`: series de gráficos

| serie | valor | tono | programa |
|-|-|-|-|
| series1 | #045F5B | teal oscuro, base de la pila | AUH |
| series2 | #FFC000 | ámbar | Prestación Alimentar |
| series3 | #04756F | teal medio | Centro de Familia |
| series4 | #FFDD75 | ámbar claro | Asiste a comedor |
| series5 | #379F9B | teal claro | Aduana, solo si se valoriza en pesos |

- **Mismo valor en los dos modos.** Un programa conserva su color al cambiar de modo.
- **No son alias de primary ni secondary**, aunque coincidan con algunos de sus valores. Esos se
corren un paso en oscuro y romperían el orden de claridad entre series.
- **Alternan tono y claridad** para que dos series vecinas se separen por las dos vías. El mínimo
entre series contiguas es 2.4:1; con cinco series de dos tonos no se llega a 3:1, y es un límite
matemático, no un error.
- **Compensación obligatoria**, porque el gráfico nunca es la única vía para leer el dato:
  - separación de 2px en `background.paper` entre segmentos;
  - leyenda junto al gráfico;
  - tooltip con el monto de cada serie;
  - el mismo dato en texto (las tarjetas de transferencia).

**Barras de un tablero (`Sisoc/Bar row`).** Van en `chart.series5`, porque es la serie que llega a
3:1 contra `background.paper` en los dos modos: 3.18:1 en claro y 4.76:1 en oscuro. Es una sola
serie por gráfico, así que no aplica la regla de alternar tono, y el dato va siempre también en
texto, en la misma fila.

**Íconos sobre un cuadro de serie.** Como el fondo no cambia con el modo, el color del ícono
tampoco puede cambiar:

| serie | ícono | contraste |
|-|-|-|
| series1 y series3 | `nav.text` (casi blanco fijo) | 7.2:1 y 5.3:1 |
| series2, series4 y series5 | `secondary.contrastText` (casi negro fijo) | 10.7:1, 13.2:1 y 5.5:1 |

No uses `primary.contrastText`: en modo oscuro es texto oscuro y sobre teal oscuro no llega.

### `palette.brand`

`verdeLogo` #058782 y `turquesa` (light #63D4D0, main #3CC9C4, dark #2A8D89). Solo para piezas de
marca, como el tramo destacado del título del Hero.

## 3. Color de íconos (Icon Context)

En Figma el color de cada ícono lo define un modo de la colección Icon Context. En código es el
`color` del `SvgIcon` o del contenedor:

| modo en Figma | en código | uso |
|-|-|-|
| Default | `text.primary` | íconos de contenido |
| OnPrimary | `primary.contrastText` | sobre `primary.main`; se invierte con el modo |
| OnSecondary | `secondary.contrastText` | sobre ámbar; casi negro fijo |
| OnSurface | `primary.main` | botones Outlined y Text |
| OnError | `error.contrastText` | sobre `error.main`: botones Contained Error |
| OnSurfaceError | `error.main` | botones Outlined y Text Error, IconButton Error |
| Disabled | `text.disabled` | elementos inactivos |
| Muted | `action.active` | íconos secundarios, placeholders |
| OnNav | `nav.text` | superficies de marca; casi blanco fijo |

## 4. Tipografía

Roboto en todo el sistema.

| variante | tamaño / interlineado | peso | letter-spacing | notas |
|-|-|-|-|-|
| h1 | 96 / 112 | 300 | -1.44px | |
| h2 | 60 / 72 | 300 | -0.6px | |
| h3 | 48 / 56 | 400 | 0 | |
| h4 | 34 / 42 | 400 | 0.09px | |
| h5 | 24 / 32 | 400 | 0 | |
| h6 | 20 / 32 | 500 | 0.03px | títulos de panel |
| subtitle1 | 16 / 28 | 400 | 0.14px | |
| subtitle2 | 14 / 22 | 500 | 0.1px | valores de Data field |
| body1 | 16 / 24 | 400 | 0.14px | |
| body2 | 14 / 20 | 400 | 0.24px | celdas, subtítulos de panel |
| button | 14 / 24 | 500 | 0.41px | mayúsculas |
| caption | 12 / 20 | 400 | 0.4px | etiquetas de Data field |
| overline | 12 / 32 | 400 | 1px | mayúsculas; títulos de grupo, encabezados de tabla |

Variantes propias, registradas en el theme y en `Typography`:

| variante | tamaño / interlineado | peso | uso |
|-|-|-|-|
| h4Bold | 34 / 42 | 700 | cifras destacadas (Key figure) |
| subtitle1Medium | 16 / 28 | 500 | títulos de tarjetas de módulo y avisos |
| captionBold | 12 / 20 | 700 | Link, ítem seleccionado del sidebar |
| buttonSmall | 13 / auto | 500 | Button size: small |
| buttonLarge | 15 / auto | 500 | Button size: large |
| chip | 13 / auto | 400 | Chip |

Las pestañas usan `button`, en mayúsculas como en MUI. Una sigla como SINTyS se muestra como
SINTYS. Si se quiere respetar, agregá `textTransform: none` en `MuiTab`, sabiendo que afecta a
todas las pestañas.

## 5. Escalas

- **Spacing:** unidad de 8px. En Figma, `spacing/0-5` = 4 (`theme.spacing(0.5)`),
`spacing/0-75` = 6, `spacing/1` = 8, `spacing/1-5` = 12, `spacing/2` = 16, `spacing/3` = 24,
`spacing/4` = 32, `spacing/5` = 40, `spacing/6` = 48, `spacing/8` = 64, `spacing/10` = 80,
`spacing/12` = 96.
- **Radius**, exportado como `radius`: small 2 · base 4, que es `shape.borderRadius` · medium 8,
para botones, inputs y tarjetas chicas · large 16, para paneles · full 9999, para chips e
IconButton.
- **Borde**, exportado como `border`: thin 1 · focus 2, para foco e indicador de pestaña · accent
4, para la línea ámbar del header.
- **Íconos**, exportado como `iconSize`: small 20 · medium 24 · large 35 · 14 y 18 dentro de
botones small y large.
- **Breakpoints:** los de MUI (0, 600, 900, 1200, 1536).
- **Sombras:** `shadow/01` a `shadow/24` del archivo, en `theme.shadows[1]` a `[24]`, con color
base `#1C1917`. Las que se usan: 2 en el header, 4 en el hover de tarjetas, 6 en el Snackbar y 8 en la
tarjeta de login.

## 6. Overrides de componentes

El theme trae 23 overrides. Lo que cambia respecto del default de MUI:

- **MuiAppBar:** superficie `nav.surface`, texto `nav.text` y línea inferior `secondary.main` de
4px, con elevation 2.
- **MuiDrawer:** superficie `nav.surface` y borde derecho `nav.divider`.
- **MuiListItemButton:** colores `nav`, radius 8. En el seleccionado, el label va en `nav.accent`
y `captionBold`. La clase `sisoc-section` lleva la superficie `nav.surfaceSelected`.
- **MuiListItemIcon:** en `nav.text`, también cuando el ítem está seleccionado.
- **MuiButton:**
  - `disableElevation`, porque los Contained no llevan sombra;
  - radius 8, y tamaños con `buttonSmall` y `buttonLarge`;
  - Outlined con borde en `.light` en reposo, y `.main` más una capa del 8% en hover;
  - Text con una capa del 8% en hover;
  - Secondary Outlined y Text llevan el texto en `secondary.text` (6.25:1 en claro): el ámbar
  `main` como texto sobre blanco da 1.64:1;
  - Primary, Secondary y Error siguen el mismo patrón: Contained en `main` con hover en `dark`,
  Outlined con borde `light` y `main` en hover.

  Pendiente de diseño: en modo oscuro el texto del hover de Contained Primary y Error baja a
  3.15:1 y 3.51:1. Hay una propuesta de tokens `primary.hover` y `error.hover` en espera.
- **MuiIconButton:** tamaños small (28px) y large (48px). El color Secondary usa
`secondary.dark`: el ámbar sobre blanco da 1.6:1.
- **MuiLink:** `underline: hover`, `captionBold` y `primary.main`, que pasa a `primary.dark` en
hover.
- **MuiTabs y MuiTab:**
  - la selección en ámbar (`indicatorColor` y `textColor` en secondary), con el label en
  `secondary.text` y una capa `secondary.main` al 8%;
  - borde inferior `divider` e indicador de 2px.

  Es a propósito: el ámbar es el acento de los controles dentro de un panel. En el resto del
  sistema la selección es primary.
- **MuiChip:** la tipografía `chip`, radius full. El chip por defecto (el Neutral de
`Sisoc/State chip`) va con `action.selected` de fondo: un gris fijo daba 1.43:1 en oscuro.
- **MuiAlert:**
  - Standard por defecto. Los textos y el ícono de Standard y Outlined van en `{severity}.text`.
  MUI pinta el ícono en `main`, y el Warning Standard en claro quedaba en 2.85:1.
  - Filled con fondo `main` y texto `contrastText` en los dos modos, con peso regular. Sin este
  override, MUI pone el fondo en `.dark` en modo oscuro y calcula el texto con
  `getContrastText`. El Snackbar de confirmación es un Alert Filled.
- **MuiCard:** outlined por defecto, radius 16.
- **MuiCardContent:** padding parejo de 24px. El default agrega 24 solo abajo en el último hijo.
- **MuiTableCell:** encabezado en `overline` y `text.secondary`, sin franja de color; cuerpo en
`body2`.
- **MuiOutlinedInput:** radius 8, fondo `paper` y borde `input.outlinedBorder`. En error, el borde
es el `error.main` de MUI, y la etiqueta y la ayuda van en `error.text` (overrides de `MuiFormLabel` y
`MuiFormHelperText`). Es la variante Error de `MUI/Text field` y de `Sisoc/File field`.
- **MuiCheckbox y MuiRadio:** sin marcar, `action.active`. MUI usa `text.secondary` en Radio.
- **MuiFormHelperText:** en error, `error.text`, que invierte con el modo; MUI usa `error.main`.
Margen lateral de 12px en los campos outlined; MUI usa 14.
- **MuiSelect:** ícono de 20px; MUI usa 24.
- **MuiFormLabel:** la etiqueta de un campo en error va en `error.text`, que invierte con el
modo; MUI usa `error.main`.
- **MuiMenuItem:** la opción deshabilitada va en `text.disabled`, con opacidad 1; MUI baja la
opacidad del ítem.
- **MuiBackdrop:** fondo `backdrop`. Los backdrops invisibles (Menu, Popover) no cambian.

## 7. Qué no está en tokens

Estos valores no tienen token y van fijos en código:

- Sisoc/Program icon: 44 y 56px.
- Sisoc/Transfer card: el cuadro de 44px.
- Mapa de Personal data panel: 300px.
- Gráfico de barras: barra de 24px y separación de 2px entre segmentos. No hay token de 2px, y
`border.focus` también vale 2 pero significa otra cosa.
- Puntos indicadores de 6 y 8px (Recent card, Service status, Pending row).
- Sisoc/Bar row: riel y barra de 8px de alto.
- Snackbar: ancho de 520px. La sombra sí tiene token: `elevation={6}` en el Alert, que usa `shadows[6]`.

Tampoco se tokenizan, a propósito:

- los vectores de logos y las imágenes (texturas de marca, mapas), que conservan sus colores;
- el borde blanco al 40% del botón de modo del header público: no hay token, y no se reprodujo.

## Nota del repositorio

En el código, `packages/ui/src/theme.ts` mantiene `input.outlinedBorder` en `#78716C` (claro) y `#A8A29E` (oscuro) desde el arreglo de contraste de VPSL. Ambos ya superan 3:1 contra `paper` y contra `default`, así que la versión 6 se cumple sin cambiar el theme que comparte INET. `theme.test.ts` y `ds/DsThemeProvider.test.tsx` lo fijan.
