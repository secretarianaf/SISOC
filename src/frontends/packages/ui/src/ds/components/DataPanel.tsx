import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Typography from "@mui/material/Typography";

export interface DataPanelProps {
  title: string;
  /** Caption bajo el título, por ejemplo "Última actualización: 13/10/2026". */
  subtitle?: ReactNode;
  /** Columnas de `DataFieldGroup` en desktop (Figma: 3). Pasa a 1 en pantallas chicas. */
  columns?: 1 | 2 | 3;
  children: ReactNode;
}

/** Panel de datos (Figma "Datos generales"): Card con título h6, caption y grupos en columnas. */
export function DataPanel({ title, subtitle, columns = 3, children }: DataPanelProps) {
  return (
    <Card component="section" aria-label={title}>
      <CardContent>
        <Typography variant="h6" component="h2">
          {title}
        </Typography>
        {subtitle ? (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {subtitle}
          </Typography>
        ) : null}
        <Box
          sx={{
            mt: 3,
            display: "grid",
            gap: 3,
            gridTemplateColumns: { xs: "1fr", md: `repeat(${columns}, minmax(0, 1fr))` },
          }}
        >
          {children}
        </Box>
      </CardContent>
    </Card>
  );
}
