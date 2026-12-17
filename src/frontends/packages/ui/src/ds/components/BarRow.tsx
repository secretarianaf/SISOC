import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

export interface BarRowProps {
  label: string;
  value: number;
  /** Máximo del grupo: cada grupo se escala a su propio máximo. */
  max: number;
  /** Texto del valor; por defecto, el número con formato es-AR. */
  valueLabel?: string;
}

const clampPercent = (value: number, max: number) =>
  max > 0 && Number.isFinite(value) ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;

/**
 * Barra horizontal con su etiqueta y su valor. El dato está siempre también en texto;
 * el riel expone `role="meter"` para tecnologías de apoyo.
 */
export function BarRow({ label, value, max, valueLabel }: BarRowProps) {
  const text = valueLabel ?? value.toLocaleString("es-AR");
  const percent = clampPercent(value, max);
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      <Typography variant="body2" sx={{ width: 140, flexShrink: 0 }}>
        {label}
      </Typography>
      <Box
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        sx={{ flex: 1, minWidth: 0, height: 8, borderRadius: (t) => `${t.radius.full}px`, bgcolor: "action.disabledBackground", overflow: "hidden" }}
      >
        <Box
          style={{ width: `${percent}%` }}
          sx={{ height: "100%", borderRadius: (t) => `${t.radius.full}px`, bgcolor: "chart.series5" }}
        />
      </Box>
      <Typography variant="subtitle2" sx={{ width: 112, flexShrink: 0, textAlign: "right" }}>
        {text}
      </Typography>
    </Box>
  );
}
