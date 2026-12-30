import { useState, type ReactNode } from "react";
import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Avatar from "@mui/material/Avatar";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import DarkModeIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeIcon from "@mui/icons-material/LightModeOutlined";
import MenuIcon from "@mui/icons-material/Menu";
import { useDsColorMode } from "../DsThemeProvider";
import sisocLogo from "../assets/sisoc-logo-dark.png";
import headerTexture from "../assets/header-texture.png";
import type { DsUser } from "./types";

/** Alto del header (Figma Sisoc/Header: 82 con la línea de acento incluida). */
export const DS_HEADER_HEIGHT = 82;

export type DsHeaderProps = {
  /** Solo nombre accesible del logo: el header no muestra el módulo (Figma). */
  moduleName?: string;
  user?: DsUser;
  /** Logo de marca sobre fondo oscuro; por defecto el logo SISOC del DS. */
  brandLogo?: string;
  /** Destino del logo; sin él es solo imagen. */
  brandHref?: string;
  /** Si se pasa, se muestra el boton de menu (pantallas chicas). */
  onMenuClick?: () => void;
  /** Contenido a la derecha, antes del avatar. */
  actions?: ReactNode;
  /** Si se pasa (y hay usuario), el menú de usuario suma "Mi cuenta". */
  accountHref?: string;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("") || "?";

export function DsHeader({ moduleName, user, onMenuClick, brandLogo = sisocLogo, brandHref, actions, accountHref }: DsHeaderProps) {
  const { mode, toggle } = useDsColorMode();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const toggleLabel = mode === "light" ? "Cambiar a modo oscuro" : "Cambiar a modo claro";

  const logo = (
    <Box
      component="img"
      src={brandLogo}
      alt={moduleName ? `SISOC · ${moduleName}` : "SISOC"}
      sx={{ display: "block", height: 40, width: "auto", maxWidth: 145 }}
    />
  );

  return (
    <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1, height: DS_HEADER_HEIGHT }}>
      <Toolbar sx={{ height: "100%", minHeight: "0 !important", px: { xs: 2, md: 5 }, gap: 2, position: "relative" }}>
        {/* Textura de marca: imagen fija (no hay token para una imagen), con desvanecido a los lados. */}
        <Box
          aria-hidden="true"
          sx={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            backgroundImage: `url("${headerTexture}")`,
            backgroundSize: "cover",
            backgroundPosition: "left center",
            maskImage: "linear-gradient(to right, transparent 12%, rgba(0,0,0,0.6) 30%, rgba(0,0,0,0.6) 70%, transparent)",
          }}
        />
        {onMenuClick ? (
          <IconButton edge="start" aria-label="Abrir menú" onClick={onMenuClick} sx={{ color: "nav.text", position: "relative" }}>
            <MenuIcon />
          </IconButton>
        ) : null}
        <Box sx={{ position: "relative", display: "flex", alignItems: "center" }}>
          {brandHref ? (
            <Box component="a" href={brandHref} sx={{ display: "flex" }}>
              {logo}
            </Box>
          ) : (
            logo
          )}
        </Box>

        <Box sx={{ flex: 1 }} />

        <Box sx={{ position: "relative", display: "flex", alignItems: "center", gap: 1 }}>
          {actions}
          {user ? (
            <>
              <IconButton
                aria-label="Menú de usuario"
                aria-haspopup="menu"
                aria-expanded={anchor ? "true" : undefined}
                onClick={(e) => setAnchor(e.currentTarget)}
                sx={{ p: 0 }}
              >
                {/* Figma draws a grey avatar. `grey.*` is not used directly in components, so the
                    avatar takes the nav tokens: nav.textMuted (#D6D3D1) over nav.surface is 5.0:1 in
                    light (#045F5B) and 8.3:1 in dark (#073B38), and the initials in nav.surface over
                    nav.textMuted keep the same ratios (>= 3:1 in both modes). */}
                <Avatar sx={{ width: 40, height: 40, bgcolor: "nav.textMuted", color: "nav.surface" }}>
                  <Typography variant="subtitle1Medium" component="span">
                    {user.initials ?? initials(user.name)}
                  </Typography>
                </Avatar>
              </IconButton>
              <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
                <Box sx={{ px: 2, py: 1, maxWidth: 280 }}>
                  <Typography variant="subtitle1Medium" sx={{ color: "text.primary" }}>
                    {user.name}
                  </Typography>
                  {user.roleLabel ? (
                    <Typography variant="body2" sx={{ color: "text.secondary" }}>
                      {user.roleLabel}
                    </Typography>
                  ) : null}
                </Box>
                {accountHref ? (
                  <MenuItem component="a" href={accountHref}>
                    Mi cuenta
                  </MenuItem>
                ) : null}
              </Menu>
            </>
          ) : null}
          <Tooltip title={toggleLabel}>
            <IconButton onClick={toggle} aria-label={toggleLabel} size="large" sx={{ color: "nav.text" }}>
              {mode === "light" ? <DarkModeIcon /> : <LightModeIcon />}
            </IconButton>
          </Tooltip>
        </Box>
      </Toolbar>
    </AppBar>
  );
}
