import type { ReactNode } from "react";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";

export const EMPTY_VALUE = "—";

export interface DataFieldProps {
  label: string;
  /** Sin dato (null, undefined o vacío) se muestra un guión largo. */
  value?: ReactNode;
}

const isEmpty = (value: ReactNode) =>
  value === null || value === undefined || value === false || value === "";

/** Un dato de solo lectura: etiqueta arriba, valor abajo. Va dentro de un `dl`. */
export function DataField({ label, value }: DataFieldProps) {
  return (
    <div>
      <Typography component="dt" variant="caption" color="text.secondary" sx={{ display: "block" }}>
        {label}
      </Typography>
      <Typography component="dd" variant="subtitle2" color="text.primary" sx={{ m: 0 }}>
        {isEmpty(value) ? EMPTY_VALUE : value}
      </Typography>
    </div>
  );
}

export interface DataFieldGroupProps {
  /** Título del grupo, en overline. */
  title?: string;
  children: ReactNode;
}

/** Agrupa `DataField` con un título en overline. */
export function DataFieldGroup({ title, children }: DataFieldGroupProps) {
  return (
    <Stack component="section" spacing={1}>
      {title ? (
        <Typography variant="overline" color="text.primary">
          {title}
        </Typography>
      ) : null}
      <Stack component="dl" spacing={1} sx={{ m: 0 }}>
        {children}
      </Stack>
    </Stack>
  );
}
