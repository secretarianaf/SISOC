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
- Debajo de `md` el sidebar es un drawer temporal abierto desde el botón de menú del header.

## Convivencia con lo anterior

Las pantallas canónicas/legacy siguen con `ThemeProvider`, `buildTheme` y `AppShell` hasta que migren. `theme.ts` no se modifica (INET depende de él).
