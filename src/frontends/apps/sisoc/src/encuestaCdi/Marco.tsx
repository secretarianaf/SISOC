import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import CssBaseline from "@mui/material/CssBaseline";
import IconButton from "@mui/material/IconButton";
import Toolbar from "@mui/material/Toolbar";
import { ThemeProvider } from "@mui/material/styles";
import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import { getTheme } from "@sisoc/ui";

/**
 * Marco público de la encuesta: el mismo encabezado y pie que las pantallas
 * del nuevo front (V2Layout de @sisoc/ui), sin menú ni usuario porque la
 * encuesta se responde sin sesión. El modo arranca en claro y se recuerda con
 * la misma clave que el resto de las apps v2 (app.theme).
 */
const CLAVE_MODO = "app.theme";

function modoInicial(): "light" | "dark" {
  try {
    return localStorage.getItem(CLAVE_MODO) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

const TEXTURA = {
  position: "absolute",
  inset: 0,
  left: { xs: "40%", md: 250 },
  right: { xs: 0, md: 88 },
  pointerEvents: "none",
  opacity: 0.18,
  backgroundImage: 'url("/static/custom/img/sisoc_header_texture.png")',
  backgroundRepeat: "no-repeat",
  backgroundPosition: "left center",
  backgroundSize: "auto 123px",
  filter: "brightness(0) invert(1)",
  maskImage: "linear-gradient(90deg, transparent, #000 30%, #000 70%, transparent)",
  WebkitMaskImage: "linear-gradient(90deg, transparent, #000 30%, #000 70%, transparent)",
} as const;

export function Marco({ children }: { children: ReactNode }) {
  const [modo, setModo] = useState<"light" | "dark">(modoInicial);
  const tema = useMemo(() => getTheme(modo), [modo]);
  const oscuro = modo === "dark";

  const cambiarModo = () =>
    setModo((actual) => {
      const siguiente = actual === "light" ? "dark" : "light";
      try {
        localStorage.setItem(CLAVE_MODO, siguiente);
      } catch {
        /* sin almacenamiento: el modo dura lo que la página */
      }
      return siguiente;
    });

  return (
    <ThemeProvider theme={tema}>
      <CssBaseline />
      <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", bgcolor: "background.default" }}>
        <AppBar position="static" sx={{ overflow: "hidden" }}>
          <Box aria-hidden="true" sx={TEXTURA} />
          <Toolbar sx={{ position: "relative", gap: 1.5, minHeight: "82px !important", px: { xs: 2, md: 5 } }}>
            <Box
              component="img"
              src="/static/custom/img/sisoc_logo_header.png"
              alt="SISOC"
              sx={{ width: 145, height: 40, objectFit: "contain", flexShrink: 0 }}
            />
            <Box sx={{ flexGrow: 1 }} />
            <IconButton
              color="inherit"
              onClick={cambiarModo}
              aria-label={oscuro ? "Activar modo claro" : "Activar modo oscuro"}
              title={oscuro ? "Activar modo claro" : "Activar modo oscuro"}
            >
              {oscuro ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
            </IconButton>
          </Toolbar>
        </AppBar>
        <Box component="main" sx={{ flex: 1, width: "100%", maxWidth: 900, mx: "auto", px: 2, py: { xs: 3, md: 4 } }}>
          {children}
        </Box>
        <Box
          component="footer"
          sx={{
            minHeight: 120,
            py: 3,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            bgcolor: "nav.surface",
            borderTop: (t) => `${t.border.accent}px solid ${t.palette.secondary.main}`,
          }}
        >
          <Box
            component="img"
            src="/static/custom/img/Presidencia_footer.svg"
            alt="Ministerio de Capital Humano"
            sx={{ width: 189, height: 72, objectFit: "contain" }}
          />
        </Box>
      </Box>
    </ThemeProvider>
  );
}
