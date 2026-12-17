import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { BarRow } from "@sisoc/ui/ds";
import type { ItemBarra } from "./itemsBarra";

/**
 * Grupo de Bar rows: cada grupo se escala a su propio máximo y el valor va
 * siempre también en texto (`n (p%)` cuando el back informa el porcentaje).
 */
export function GrupoBarras({
  titulo,
  subtitulo,
  items,
  vacio = "Sin datos para el período.",
}: {
  titulo: string;
  subtitulo?: string;
  items: ItemBarra[];
  vacio?: string;
}) {
  const max = Math.max(0, ...items.map((i) => i.count));
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack>
            <Typography variant="subtitle1Medium" component="h2">
              {titulo}
            </Typography>
            {subtitulo ? (
              <Typography variant="caption" color="text.secondary">
                {subtitulo}
              </Typography>
            ) : null}
          </Stack>
          {items.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {vacio}
            </Typography>
          ) : (
            items.map((item, i) => (
              <BarRow
                key={`${item.label}-${i}`}
                label={item.label}
                value={item.count}
                max={max}
                valueLabel={
                  item.percentage === undefined
                    ? item.count.toLocaleString("es-AR")
                    : `${item.count.toLocaleString("es-AR")} (${item.percentage}%)`
                }
              />
            ))
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
