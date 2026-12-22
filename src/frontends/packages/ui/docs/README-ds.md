# Nuevo DS: tema y shell (`ds/`)

Piezas para los módulos v2 que migran al Nuevo DS SISOC. No conocen ningún módulo: todo entra por props.

- `DsThemeProvider`: `getTheme(mode)` + `CssBaseline`. Modo claro/oscuro en `localStorage` (clave `app.theme`, la misma que el `ThemeProvider` anterior, dentro de try/catch). `useDsColorMode()` devuelve `{ mode, toggle }`.
- `DsAppShell`: Header (toggle de modo, avatar con nombre y rol), Sidebar de 3 niveles, Footer y salto "Saltar al contenido".

## Cómo lo adopta un módulo

```tsx
import { BrowserRouter } from "react-router-dom";
import { DsThemeProvider, DsAppShell } from "@sisoc/ui"; // tras el wiring de exports

const navigation = [
  {
    label: "Módulos",
    children: [
      {
        label: "Celiaquía",
        children: [{ label: "Expedientes", to: "/v2/celiaquia/expedientes" }],
      },
    ],
  },
];

<DsThemeProvider>
  <BrowserRouter>
    <DsAppShell
      moduleName="Celiaquía"
      navigation={navigation}
      user={{ name: "Ana Pérez", roleLabel: "Coordinadora" }}
    >
      {/* rutas */}
    </DsAppShell>
  </BrowserRouter>
</DsThemeProvider>;
```

- `navigation`: `DsNavItem[]` (`label`, `to?`, `icon?`, `end?`, `children?`). Nivel 1 = sección (clase `sisoc-section`), 2 = módulo, 3 = tarea (marcador de subnivel). Un item con `children` despliega; sin `children` navega. La cadena del item activo queda seleccionada y solo la hoja lleva el acento ámbar.
- Cerrar sesión es el último ítem, fuera del scroll. Por defecto es un link a `/logout/` (como el Sidebar anterior); con `onLogout` pasa a ser un botón.
- Props para hosts sin routing de cliente (todas opcionales, el comportamiento por defecto no cambia):
  - `reloadDocument`: los links del menú navegan como documento completo en vez de resolverse en el router.
  - `headerActions`: contenido del header a la derecha, antes del avatar (por ejemplo un botón "Consultas").
  - `brandHref`: destino del logo del header.
  - `accountHref`: agrega "Mi cuenta" (link a ese destino) al menú de usuario del header.
- Debajo de `md` el sidebar es un drawer temporal abierto desde el botón de menú del header.

## Convivencia con lo anterior

Las pantallas canónicas/legacy siguen con `ThemeProvider`, `buildTheme` y `AppShell` hasta que migren. `theme.ts` no se modifica (INET depende de él).

## Shell según Figma

- `DsHeader` (82 px con la línea ámbar): logo SISOC (`brandLogo` para cambiarlo), textura de marca, avatar con iniciales (`user.initials` o derivadas del nombre) y el toggle de modo, en ese orden. No muestra el nombre del módulo (`moduleName` solo da el nombre accesible del logo).
- `DsSidebar` (230 px): arriba "← Tus módulos" (`modulesLink`, default `/inicio/`, `null` lo oculta) y un divisor; secciones de nivel 1 con icono (Módulos, Administración y Tableros tienen uno por defecto), módulos de nivel 2 con punto y tareas de nivel 3 con el marcador de subnivel. Toda la cadena seleccionada se pinta con `nav.accent`. Cerrar sesión queda al pie.
- `DsFooter`: logo blanco del Ministerio de Capital Humano centrado sobre `nav.surface`, con la línea ámbar arriba.
- Assets fijos permitidos (especificacion-theme §7), en `ds/assets/`: `sisoc-logo-dark.png`, `header-texture.png` y `ministerio-capital-humano.png`, exportados del archivo Figma "Nuevo DS SISOC". Los importa el bundler de la app (`vite/client`).
