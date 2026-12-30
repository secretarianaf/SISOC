import { useState } from "react";
import type { ReactElement } from "react";
import { Link as RouterLink, matchPath, useLocation } from "react-router-dom";
import Drawer from "@mui/material/Drawer";
import Box from "@mui/material/Box";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import ExpandMore from "@mui/icons-material/ExpandMore";
import ChevronRight from "@mui/icons-material/ChevronRight";
import ArrowBack from "@mui/icons-material/ArrowBack";
import AppsIcon from "@mui/icons-material/Apps";
import SettingsIcon from "@mui/icons-material/Settings";
import DashboardIcon from "@mui/icons-material/Dashboard";
import SubdirectoryArrowRight from "@mui/icons-material/SubdirectoryArrowRight";
import LogoutIcon from "@mui/icons-material/Logout";
import { LogoutForm } from "../../layout/LogoutForm";
import { DS_HEADER_HEIGHT } from "./DsHeader";
import type { DsNavItem } from "./types";

export const DS_SIDEBAR_WIDTH = 230;

function LogoutContent() {
  return (
    <>
      <ListItemIcon>
        <LogoutIcon fontSize="small" />
      </ListItemIcon>
      <ListItemText primary="Cerrar sesión" slotProps={{ primary: { variant: "subtitle1Medium" } }} />
    </>
  );
}

/** Iconos de las secciones de nivel 1 conocidas (Figma); un item puede pasar su propio `icon`. */
const SECTION_ICONS: Record<string, ReactElement> = {
  "Módulos": <AppsIcon />,
  "Administración": <SettingsIcon />,
  "Tableros": <DashboardIcon />,
};

const Dot = () => (
  <Box
    component="span"
    aria-hidden="true"
    data-testid="ds-nav-dot"
    sx={{ width: 4, height: 4, ml: 0.75, borderRadius: "50%", bgcolor: "currentColor" }}
  />
);

const matches = (item: DsNavItem, pathname: string) =>
  Boolean(item.to && matchPath({ path: item.to, end: item.end ?? false }, pathname)) ||
  Boolean(item.alsoActiveFor?.some((path) => matchPath({ path, end: false }, pathname)));

/** Un item esta activo si coincide su ruta o la de algun descendiente: toda la cadena queda seleccionada. */
const isActive = (item: DsNavItem, pathname: string): boolean =>
  matches(item, pathname) || Boolean(item.children?.some((c) => isActive(c, pathname)));

type Level = 1 | 2 | 3;

type NavNodeProps = {
  item: DsNavItem;
  level: Level;
  pathname: string;
  nodeKey: string;
  overrides: Record<string, boolean>;
  onToggle: (key: string, open: boolean) => void;
  onNavigate?: () => void;
  reloadDocument?: boolean;
};

function NavNode({ item, level, pathname, nodeKey, overrides, onToggle, onNavigate, reloadDocument }: NavNodeProps) {
  const children = item.children ?? [];
  const expandable = children.length > 0;
  const active = isActive(item, pathname);
  // Hoja = el item donde estas: solo ahi va el acento ambar.
  const leaf = active && !children.some((c) => isActive(c, pathname));
  const open = overrides[nodeKey] ?? active;

  const behavior = expandable
    ? { onClick: () => onToggle(nodeKey, !open), "aria-expanded": open }
    : {
        component: RouterLink,
        to: item.to ?? "#",
        reloadDocument,
        onClick: onNavigate,
        "aria-current": leaf ? ("page" as const) : undefined,
      };

  return (
    <>
      <ListItemButton
        {...behavior}
        className={level === 1 ? "sisoc-section" : undefined}
        selected={active}
        sx={(t) => ({
          // Toda la cadena seleccionada lleva el acento (Figma): lo pone el theme en `.Mui-selected`.
          pl: level === 1 ? 2 : 2 * level,
          mb: 0.5,
          py: level === 1 ? 1 : 0.75,
          "& .MuiListItemText-primary": level === 1 ? t.typography.subtitle1Medium : undefined,
        })}
      >
        {level === 3 ? (
          <ListItemIcon>
            <SubdirectoryArrowRight fontSize="small" />
          </ListItemIcon>
        ) : (item.icon ?? (level === 1 ? SECTION_ICONS[item.label] : undefined)) ? (
          <ListItemIcon>{item.icon ?? SECTION_ICONS[item.label]}</ListItemIcon>
        ) : level === 2 ? (
          <ListItemIcon>
            <Dot />
          </ListItemIcon>
        ) : null}
        <ListItemText
          primary={item.label}
          slotProps={{ primary: level === 1 ? undefined : { variant: "body2" } }}
        />
        {expandable ? (
          open ? <ExpandMore fontSize="small" /> : <ChevronRight fontSize="small" />
        ) : null}
      </ListItemButton>

      {expandable ? (
        <Collapse in={open} timeout="auto" unmountOnExit>
          <List component="div" disablePadding>
            {children.map((child) => (
              <NavNode
                key={child.label}
                item={child}
                level={(level + 1) as Level}
                pathname={pathname}
                nodeKey={`${nodeKey}/${child.label}`}
                overrides={overrides}
                onToggle={onToggle}
                onNavigate={onNavigate}
                reloadDocument={reloadDocument}
              />
            ))}
          </List>
        </Collapse>
      ) : null}
    </>
  );
}

export type DsSidebarProps = {
  navigation: DsNavItem[];
  /** `permanent` en md+, `temporary` en pantallas chicas. */
  variant: "permanent" | "temporary";
  open?: boolean;
  onClose?: () => void;
  onLogout?: () => void;
  /** URL del `LogoutView` de Django. Django 5 solo cierra sesión por POST con CSRF. */
  logoutAction?: string;
  /** Enlace superior "← Tus módulos". `null` lo oculta. */
  modulesLink?: { label?: string; href: string } | null;
  /** Navegación de documento en los links, para hosts sin routing de cliente. */
  reloadDocument?: boolean;
};

export function DsSidebar({
  navigation,
  variant,
  open = true,
  onClose,
  onLogout,
  logoutAction = "/logout",
  modulesLink = { href: "/inicio/" },
  reloadDocument,
}: DsSidebarProps) {
  const { pathname } = useLocation();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const onToggle = (key: string, value: boolean) => setOverrides((s) => ({ ...s, [key]: value }));

  return (
    <Drawer
      variant={variant}
      open={variant === "permanent" ? true : open}
      onClose={onClose}
      sx={{
        width: variant === "permanent" ? DS_SIDEBAR_WIDTH : undefined,
        flexShrink: 0,
        // The permanent paper is fixed to the viewport; the column behind it keeps the brand surface
        // so a page taller than the viewport never shows the page background beside the footer.
        bgcolor: variant === "permanent" ? "nav.surface" : undefined,
        "& .MuiDrawer-paper": {
          width: DS_SIDEBAR_WIDTH,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
        },
      }}
    >
      <Box sx={{ height: DS_HEADER_HEIGHT, flexShrink: 0 }} />

      {/* Solo este bloque scrollea: Cerrar sesión queda fuera. */}
      <Box
        component="nav"
        aria-label="Navegación principal"
        data-testid="ds-nav-scroll"
        sx={{ flex: 1, overflowY: "auto", px: 1, py: 1 }}
      >
        {modulesLink ? (
          <>
            <ListItemButton component="a" href={modulesLink.href} sx={{ pl: 2, py: 1.5, mb: 0.5 }}>
              <ListItemIcon>
                <ArrowBack fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={modulesLink.label ?? "Tus módulos"}
                slotProps={{ primary: { variant: "captionBold" } }}
              />
            </ListItemButton>
            <Divider sx={{ borderColor: "nav.divider", mx: 1, my: 1 }} />
          </>
        ) : null}
        {navigation.map((item) => (
          <List key={item.label} disablePadding sx={{ mb: 0.5 }}>
            <NavNode
              item={item}
              level={1}
              pathname={pathname}
              nodeKey={item.label}
              overrides={overrides}
              onToggle={onToggle}
              onNavigate={onClose}
              reloadDocument={reloadDocument}
            />
          </List>
        ))}
      </Box>

      <Divider sx={{ borderColor: "nav.divider" }} />
      <Box sx={{ p: 1, flexShrink: 0 }} data-testid="ds-nav-foot">
        {onLogout ? (
          <ListItemButton onClick={onLogout} sx={{ pl: 2 }}>
            <LogoutContent />
          </ListItemButton>
        ) : (
          <LogoutForm action={logoutAction}>
            <ListItemButton component="button" type="submit" sx={{ pl: 2, width: "100%" }}>
              <LogoutContent />
            </ListItemButton>
          </LogoutForm>
        )}
      </Box>
    </Drawer>
  );
}
