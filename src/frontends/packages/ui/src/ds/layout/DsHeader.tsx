import { useState } from "react";
import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Avatar from "@mui/material/Avatar";
import Menu from "@mui/material/Menu";
import Tooltip from "@mui/material/Tooltip";
import DarkModeIcon from "@mui/icons-material/DarkModeOutlined";
import LightModeIcon from "@mui/icons-material/LightModeOutlined";
import MenuIcon from "@mui/icons-material/Menu";
import { useDsColorMode } from "../DsThemeProvider";
import type { DsUser } from "./types";

export type DsHeaderProps = {
  moduleName: string;
  user?: DsUser;
  /** Si se pasa, se muestra el boton de menu (pantallas chicas). */
  onMenuClick?: () => void;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("") || "?";

export function DsHeader({ moduleName, user, onMenuClick }: DsHeaderProps) {
  const { mode, toggle } = useDsColorMode();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const toggleLabel = mode === "light" ? "Cambiar a modo oscuro" : "Cambiar a modo claro";

  return (
    <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
      <Toolbar sx={{ gap: 2 }}>
        {onMenuClick ? (
          <IconButton edge="start" aria-label="Abrir menú" onClick={onMenuClick} sx={{ color: "nav.text" }}>
            <MenuIcon />
          </IconButton>
        ) : null}
        <Typography component="span" variant="subtitle1Medium" sx={{ color: "nav.text" }}>
          SISOC
        </Typography>
        <Typography component="span" variant="body2" sx={{ color: "nav.textMuted" }}>
          {moduleName}
        </Typography>

        <Box sx={{ flex: 1 }} />

        <Tooltip title={toggleLabel}>
          <IconButton onClick={toggle} aria-label={toggleLabel} sx={{ color: "nav.text" }}>
            {mode === "light" ? <DarkModeIcon /> : <LightModeIcon />}
          </IconButton>
        </Tooltip>

        {user ? (
          <>
            <IconButton
              aria-label="Menú de usuario"
              aria-haspopup="menu"
              aria-expanded={anchor ? "true" : undefined}
              onClick={(e) => setAnchor(e.currentTarget)}
              sx={{ p: 0.5 }}
            >
              <Avatar sx={{ width: 32, height: 32, bgcolor: "secondary.main", color: "secondary.contrastText" }}>
                <Typography variant="captionBold">{initials(user.name)}</Typography>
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
            </Menu>
          </>
        ) : null}
      </Toolbar>
    </AppBar>
  );
}
