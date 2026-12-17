import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import type { FilaCupoProvincia } from "@sisoc/api";

/**
 * Select "Provincia" del Dashboard de cupos. Lista las provincias con cupo y
 * también las que todavía no lo tienen: así Coordinación puede abrir una y
 * asignarle el cupo con "Configurar cupo".
 */
export function SelectorProvincia({
  filas,
  provinciaId,
  fallback,
  onChange,
}: {
  filas: FilaCupoProvincia[];
  provinciaId: number | undefined;
  /** Nombre a mostrar mientras la lista todavía no llegó. */
  fallback?: { id: number; nombre: string };
  onChange: (fila: FilaCupoProvincia) => void;
}) {
  const cargando = filas.length === 0 && fallback !== undefined;
  return (
    <TextField
      select
      size="small"
      label="Provincia"
      value={provinciaId === undefined ? "" : String(provinciaId)}
      onChange={(e) => {
        const fila = filas.find((f) => String(f.provincia_id) === e.target.value);
        if (fila) onChange(fila);
      }}
      sx={{ minWidth: { xs: "100%", md: 220 } }}
    >
      {filas.map((f) => (
        <MenuItem key={f.provincia_id} value={String(f.provincia_id)}>
          {f.provincia}
        </MenuItem>
      ))}
      {/* Mientras carga la lista, el valor actual tiene que existir entre las opciones. */}
      {cargando ? <MenuItem value={String(fallback.id)}>{fallback.nombre}</MenuItem> : null}
    </TextField>
  );
}
