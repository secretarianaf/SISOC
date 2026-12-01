import { useState } from "react";
import { Link as RouterLink, matchPath, useLocation } from "react-router-dom";
import Drawer from "@mui/material/Drawer";
import Toolbar from "@mui/material/Toolbar";
import Box from "@mui/material/Box";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import ExpandMore from "@mui/icons-material/ExpandMore";
import SubdirectoryArrowRight from "@mui/icons-material/SubdirectoryArrowRight";
import LogoutIcon from "@mui/icons-material/Logout";
import type { DsNavItem } from "./types";

export const DS_SIDEBAR_WIDTH = 272;

const matches = (item: DsNavItem, pathname: string) =>
  Boolean(item.to && matchPath({ path: item.to, end: item.end ?? false }, pathname));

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
};

function NavNode({ item, level, pathname, nodeKey, overrides, onToggle, onNavigate }: NavNodeProps) {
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
          pl: 2 * level,
          py: level === 1 ? 1 : 0.75,
          "& .MuiListItemText-primary": level === 1 ? t.typography.subtitle1Medium : undefined,
          // El acento significa "estas aca": los ancestros quedan seleccionados pero sin acento.
          ...(active && !leaf
            ? { "&.Mui-selected .MuiListItemText-primary": { color: t.palette.nav.text } }
            : {}),
        })}
      >
        {level === 3 ? (
          <ListItemIcon>
            <SubdirectoryArrowRight fontSize="small" />
          </ListItemIcon>
        ) : item.icon ? (
          <ListItemIcon>{item.icon}</ListItemIcon>
        ) : null}
        <ListItemText
          primary={item.label}
          slotProps={{ primary: level === 1 ? undefined : { variant: "body2" } }}
        />
        {expandable ? (
          <ExpandMore
            fontSize="small"
            sx={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 150ms" }}
          />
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
  logoutHref?: string;
};

export function DsSidebar({
  navigation,
  variant,
  open = true,
  onClose,
  onLogout,
  logoutHref = "/logout/",
}: DsSidebarProps) {
  const { pathname } = useLocation();
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const onToggle = (key: string, value: boolean) => setOverrides((s) => ({ ...s, [key]: value }));

  const logoutProps = onLogout ? { onClick: onLogout } : { component: "a" as const, href: logoutHref };

  return (
    <Drawer
      variant={variant}
      open={variant === "permanent" ? true : open}
      onClose={onClose}
      sx={{
        width: variant === "permanent" ? DS_SIDEBAR_WIDTH : undefined,
        flexShrink: 0,
        "& .MuiDrawer-paper": {
          width: DS_SIDEBAR_WIDTH,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
        },
      }}
    >
      <Toolbar sx={{ flexShrink: 0 }} />

      {/* Solo este bloque scrollea: Cerrar sesión queda fuera. */}
      <Box
        component="nav"
        aria-label="Navegación principal"
        data-testid="ds-nav-scroll"
        sx={{ flex: 1, overflowY: "auto", px: 1, py: 1 }}
      >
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
            />
          </List>
        ))}
      </Box>

      <Divider sx={{ borderColor: "nav.divider" }} />
      <Box sx={{ p: 1, flexShrink: 0 }} data-testid="ds-nav-foot">
        <ListItemButton {...logoutProps} sx={{ pl: 2 }}>
          <ListItemIcon>
            <LogoutIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Cerrar sesión" slotProps={{ primary: { variant: "subtitle1Medium" } }} />
        </ListItemButton>
      </Box>
    </Drawer>
  );
}
