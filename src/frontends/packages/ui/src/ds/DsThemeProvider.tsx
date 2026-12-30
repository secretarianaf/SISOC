import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import type { PaletteMode } from "@mui/material";
import { getTheme } from "../theme";
// The DS needs Roboto 400/500/700 (titles are Medium); without it the browser falls back to a system font.
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-500.css";
import "@fontsource/roboto/latin-700.css";

/** Misma clave que el ThemeProvider anterior: la preferencia es comun a todas las apps de /v2/. */
export const DS_COLOR_MODE_KEY = "app.theme";

export type DsColorMode = {
  mode: PaletteMode;
  toggle: () => void;
};

const DsColorModeContext = createContext<DsColorMode>({
  mode: "light",
  toggle: () => {},
});

export const useDsColorMode = () => useContext(DsColorModeContext);

/** El acceso a localStorage puede tirar (ventana privada, cookies bloqueadas): nunca debe romper el render. */
const readStoredMode = (): PaletteMode => {
  try {
    return window.localStorage.getItem(DS_COLOR_MODE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
};

/** Theme del Nuevo DS (`getTheme`) con modo claro/oscuro persistido. */
export function DsThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<PaletteMode>(readStoredMode);

  const toggle = useCallback(() => {
    setMode((current) => {
      const next: PaletteMode = current === "light" ? "dark" : "light";
      try {
        window.localStorage.setItem(DS_COLOR_MODE_KEY, next);
      } catch {
        // Sin almacenamiento la preferencia dura lo que la sesion.
      }
      return next;
    });
  }, []);

  const value = useMemo(() => ({ mode, toggle }), [mode, toggle]);
  const theme = useMemo(() => getTheme(mode), [mode]);

  return (
    <DsColorModeContext.Provider value={value}>
      <MuiThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </MuiThemeProvider>
    </DsColorModeContext.Provider>
  );
}
