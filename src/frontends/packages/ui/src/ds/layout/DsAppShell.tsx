import { useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { DsHeader, DS_HEADER_HEIGHT } from "./DsHeader";
import { DsSidebar, type DsSidebarProps } from "./DsSidebar";
import { DsFooter } from "./DsFooter";
import type { DsNavItem, DsUser } from "./types";

export type DsAppShellProps = {
  /** Nombre accesible del logo; el header no lo muestra. */
  moduleName?: string;
  navigation: DsNavItem[];
  user?: DsUser;
  /** Si se pasa, Cerrar sesión es un boton que lo llama; si no, un formulario POST a `logoutAction`. */
  onLogout?: () => void;
  logoutAction?: string;
  /** Logo del header (sobre fondo oscuro); por defecto el logo SISOC del DS. */
  brandLogo?: string;
  /** Enlace superior del sidebar; `null` lo oculta. */
  modulesLink?: DsSidebarProps["modulesLink"];
  /** Navegación de documento en los links del menú, para hosts sin routing de cliente. */
  reloadDocument?: boolean;
  /** Contenido del header a la derecha, antes del avatar. */
  headerActions?: ReactNode;
  /** Destino del logo del header. */
  brandHref?: string;
  /** Si se pasa, el menú de usuario suma "Mi cuenta" con este destino. */
  accountHref?: string;
  children: ReactNode;
};

/** Marco del Nuevo DS, sin conocimiento de ningun modulo: todo entra por props. */
export function DsAppShell({
  moduleName,
  navigation,
  user,
  onLogout,
  logoutAction,
  brandLogo,
  modulesLink,
  reloadDocument,
  headerActions,
  brandHref,
  accountHref,
  children,
}: DsAppShellProps) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      <Box
        component="a"
        href="#ds-main"
        onClick={(e: MouseEvent) => {
          e.preventDefault();
          mainRef.current?.focus();
        }}
        sx={{
          position: "absolute",
          left: 8,
          top: -64,
          zIndex: (t) => t.zIndex.tooltip,
          px: 2,
          py: 1,
          borderRadius: 1,
          bgcolor: "background.paper",
          color: "text.primary",
          "&:focus-visible": { top: 8 },
        }}
      >
        Saltar al contenido
      </Box>

      <DsHeader
        moduleName={moduleName}
        user={user}
        brandLogo={brandLogo}
        brandHref={brandHref}
        accountHref={accountHref}
        actions={headerActions}
        onMenuClick={desktop ? undefined : () => setDrawerOpen(true)}
      />
      <DsSidebar
        navigation={navigation}
        variant={desktop ? "permanent" : "temporary"}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onLogout={onLogout}
        logoutAction={logoutAction}
        modulesLink={modulesLink}
        reloadDocument={reloadDocument}
      />
      <Box
        component="main"
        id="ds-main"
        ref={mainRef}
        tabIndex={-1}
        sx={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          bgcolor: "background.default",
          outline: "none",
        }}
      >
        <Box sx={{ height: DS_HEADER_HEIGHT, flexShrink: 0 }} />
        <Container maxWidth="xl" sx={{ py: { xs: 2, md: 3 }, px: { xs: 2, md: 3 }, flex: 1 }}>
          {children}
        </Container>
        <DsFooter />
      </Box>
    </Box>
  );
}
