import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { SubsanacionObservacion } from "@sisoc/api";

/**
 * Lo que se pidió corregir, una observación por renglón (organismo + detalle).
 *
 * Si el pedido no trae observaciones individuales (datos anteriores a que se
 * guardaran) se muestra el motivo general como texto, igual que antes.
 */
export function ObservacionesSubsanacion({
  observaciones,
  motivo,
}: {
  observaciones?: SubsanacionObservacion[] | null;
  motivo?: string | null;
}) {
  if (!observaciones || observaciones.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        {motivo || "Sin motivo registrado."}
      </Typography>
    );
  }
  return (
    <Box component="ul" sx={{ m: 0, pl: 3, display: "flex", flexDirection: "column", gap: 0.5 }}>
      {observaciones.map((o) => (
        <Typography key={o.id} component="li" variant="body2" color="text.secondary">
          <Typography component="span" variant="subtitle2" color="text.primary">
            {o.tipo_display}
          </Typography>
          {o.detalle ? `: ${o.detalle}` : ""}
        </Typography>
      ))}
    </Box>
  );
}
