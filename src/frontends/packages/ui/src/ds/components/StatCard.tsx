import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";

export type StatCardColor = "primary" | "secondary" | "success" | "warning" | "error" | "info";

export interface StatCardProps {
  /** Volanta: texto corto sobre el valor. */
  volanta: string;
  value: ReactNode;
  /** Referencia debajo del valor (por ejemplo, "de 120 lugares"). */
  reference?: ReactNode;
  /** El color refuerza el significado del dato; no se calcula. */
  color?: StatCardColor;
}

/** Tarjeta con una cifra destacada: volanta, valor y referencia. */
export function StatCard({ volanta, value, reference, color = "primary" }: StatCardProps) {
  return (
    <Card
      sx={(t) => ({
        height: "100%",
        // Figma: borde izquierdo de acento (4px) en el color de la tarjeta y elevación suave.
        borderLeft: `${t.border.accent}px solid ${t.palette[color].main}`,
        boxShadow: t.shadows[2],
      })}
    >
      <CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
        <Stack spacing={0.5}>
          <Typography variant="overline" color="text.secondary">
            {volanta}
          </Typography>
          <Typography variant="h4Bold" component="p" sx={{ m: 0, color: `${color}.text` }}>
            {value}
          </Typography>
          {reference ? (
            <Typography variant="caption" color="text.secondary">
              {reference}
            </Typography>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

export interface KeyFigureProps {
  value: ReactNode;
  label: string;
  /** Divisor a la izquierda; se apaga en la primera cifra de la fila. */
  divider?: boolean;
}

/** Cifra clave sin superficie propia: valor en h4Bold y su etiqueta. */
export function KeyFigure({ value, label, divider = false }: KeyFigureProps) {
  return (
    <Box
      sx={{
        pl: divider ? 3 : 0,
        borderLeft: divider ? (t) => `${t.border.thin}px solid ${t.palette.divider}` : "none",
      }}
      data-divider={divider ? "true" : undefined}
    >
      <Typography variant="h4Bold" component="p" color="text.primary" sx={{ m: 0 }}>
        {value}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
    </Box>
  );
}
