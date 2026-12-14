import CancelIcon from "@mui/icons-material/Cancel";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";

export interface AppliedFilterProps {
  /** Nombre del campo, en text.secondary. */
  field: string;
  /** Valor legible, en text.primary. */
  value: string;
  /** El filtro está cargado en la barra para editarse: borde punteado. */
  editing?: boolean;
  onEdit?: () => void;
  onRemove?: () => void;
}

/** Chip de un filtro aplicado: tocarlo lo vuelve a la barra, la cruz lo quita. */
export function AppliedFilter({ field, value, editing = false, onEdit, onRemove }: AppliedFilterProps) {
  return (
    <Chip
      onClick={onEdit}
      onDelete={onRemove}
      deleteIcon={<CancelIcon titleAccess={`Quitar filtro ${field}`} />}
      data-editing={editing ? "true" : undefined}
      label={
        <>
          <Box component="span" sx={{ color: "text.secondary" }}>
            {field}:
          </Box>{" "}
          <Box component="span" sx={{ color: "text.primary" }}>
            {value}
          </Box>
        </>
      }
      sx={{
        border: (t) =>
          editing ? `${t.border.thin}px dashed ${t.palette.primary.main}` : `${t.border.thin}px solid transparent`,
      }}
    />
  );
}
