import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import type { ChipProps } from "@mui/material/Chip";

export type StateChipColor = "success" | "warning" | "error" | "info" | "neutral" | "primary";

export interface StateChipProps extends Omit<ChipProps, "color" | "variant" | "onClick" | "onDelete"> {
  /** Criterio de color: nucleo-componentes §4. Neutral clasifica sin medir gravedad. */
  color?: StateChipColor;
  /** Punto indicador antes de la etiqueta (Figma: siempre; `false` lo quita). */
  dot?: boolean;
}

/**
 * Chip de estado, solo display. Fondo `{color}.main` y texto `contrastText`;
 * el neutral es el `default` del theme (`action.selected` y `text.primary`).
 */
export function StateChip({ color = "neutral", dot = true, size = "small", sx, ...rest }: StateChipProps) {
  return (
    <Chip
      size={size}
      color={color === "neutral" ? "default" : color}
      icon={
        dot ? (
          <Box
            component="span"
            aria-hidden="true"
            sx={{
              width: 6,
              height: 6,
              flexShrink: 0,
              borderRadius: (t) => `${t.radius.full}px`,
              bgcolor: "currentColor",
            }}
          />
        ) : undefined
      }
      {...rest}
      sx={[{
        maxWidth: "none",
        px: 1.5,
        gap: 0.75,
        "& .MuiChip-label": { overflow: "visible", px: 0 },
        "& .MuiChip-icon": { m: 0, color: "inherit" },
      }, ...(Array.isArray(sx) ? sx : [sx])]}
    />
  );
}
