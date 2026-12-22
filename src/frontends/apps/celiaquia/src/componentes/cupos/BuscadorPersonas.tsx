import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import SearchIcon from "@mui/icons-material/Search";

/** Campo "Buscá por legajo, nombre o CUIL" sobre las tablas del cupo. */
export function BuscadorPersonas({
  value,
  onChange,
}: {
  value: string;
  onChange: (valor: string) => void;
}) {
  return (
    <TextField
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Buscá por legajo, nombre o CUIL"
      sx={{ width: { xs: "100%", sm: 360 }, mb: 2 }}
      slotProps={{
        htmlInput: { "aria-label": "Buscar por legajo, nombre o CUIL" },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
