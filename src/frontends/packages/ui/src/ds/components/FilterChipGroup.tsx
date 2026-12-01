import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import { alpha } from "@mui/material/styles";

export interface FilterChipOption {
  value: string;
  label: string;
  /** Cantidad opcional: se muestra en la etiqueta, "Asignado · 3". */
  count?: number;
  disabled?: boolean;
}

export interface FilterChipGroupProps {
  options: FilterChipOption[];
  value: string;
  onChange: (value: string) => void;
  variant?: "filled" | "outlined";
  /** Nombre accesible del grupo. */
  "aria-label": string;
}

/**
 * Filtro rápido de una sola opción activa. MUI no tiene ChipGroup: la selección
 * vive en el padre. Cada chip es un botón con `aria-pressed`; funciona con teclado
 * (Tab, Enter y Espacio).
 */
export function FilterChipGroup({
  options,
  value,
  onChange,
  variant = "outlined",
  "aria-label": ariaLabel,
}: FilterChipGroupProps) {
  return (
    <Stack role="group" aria-label={ariaLabel} direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
      {options.map((option) => {
        const selected = option.value === value;
        const label = option.count === undefined ? option.label : `${option.label} · ${option.count}`;
        return (
          <Chip
            key={option.value}
            label={label}
            clickable
            disabled={option.disabled}
            aria-pressed={selected}
            variant={variant}
            color={selected && variant === "filled" ? "primary" : "default"}
            onClick={() => onChange(option.value)}
            sx={[
              { height: 32 },
              variant === "outlined" &&
                ((theme) => ({
                  borderColor: theme.palette.divider,
                  ...(selected && {
                    borderColor: theme.palette.primary.main,
                    color: theme.palette.primary.main,
                    bgcolor: alpha(theme.palette.primary.main, 0.08),
                  }),
                })),
            ]}
          />
        );
      })}
    </Stack>
  );
}
