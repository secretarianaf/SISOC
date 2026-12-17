import type { ReactNode } from "react";
import IconButton from "@mui/material/IconButton";
import type { IconButtonProps } from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";

export interface RowActionProps
  extends Omit<IconButtonProps, "color" | "aria-label" | "title" | "children" | "size"> {
  /** Nombre de la acción: obligatorio, es el Tooltip y el aria-label. */
  label: string;
  icon: ReactNode;
  /** `error` es para lo destructivo (Borrar). */
  color?: "default" | "primary" | "error";
}

/** IconButton de una fila de tabla, con Tooltip y aria-label. */
export function RowAction({ label, icon, color = "primary", disabled, ...rest }: RowActionProps) {
  const button = (
    <IconButton size="small" color={color} aria-label={label} disabled={disabled} {...rest}>
      {icon}
    </IconButton>
  );
  return (
    <Tooltip title={label}>
      {/* Un botón deshabilitado no emite eventos: el Tooltip necesita un contenedor. */}
      {disabled ? <span>{button}</span> : button}
    </Tooltip>
  );
}

export interface RowActionsProps {
  children: ReactNode;
}

/** Fila de acciones con gap de spacing(0.5). */
export function RowActions({ children }: RowActionsProps) {
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", justifyContent: "flex-end" }}>
      {children}
    </Stack>
  );
}
