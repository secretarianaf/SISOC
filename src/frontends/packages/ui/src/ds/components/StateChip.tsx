import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import type { ChipProps } from "@mui/material/Chip";

export type StateChipColor = "success" | "warning" | "error" | "info" | "neutral" | "primary";

export interface StateChipProps extends Omit<ChipProps, "color" | "variant" | "onClick" | "onDelete"> {
  /** Criterio de color: nucleo-componentes §4. Neutral clasifica sin medir gravedad. */
  color?: StateChipColor;
  /** Punto indicador antes de la etiqueta. */
  dot?: boolean;
}

/**
 * Chip de estado, solo display. Fondo `{color}.main` y texto `contrastText`;
 * el neutral es el `default` del theme (`action.selected` y `text.primary`).
 */
export function StateChip({ color = "neutral", dot = false, size = "small", ...rest }: StateChipProps) {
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
              width: 8,
              height: 8,
              ml: 1,
              borderRadius: (t) => `${t.radius.full}px`,
              bgcolor: "currentColor",
            }}
          />
        ) : undefined
      }
      {...rest}
    />
  );
}
