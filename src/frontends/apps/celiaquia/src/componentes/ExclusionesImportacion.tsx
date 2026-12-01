import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";
import { DataTable } from "@sisoc/ui/ds";
import type { DataTableColumn } from "@sisoc/ui/ds";
import type { ExclusionImportacion } from "@sisoc/api";

/**
 * Filas que el Excel traía bien pero que no se importaron.
 *
 * Son distintas de los registros con errores: la fila está bien, pero la
 * persona ya está en el programa en otro expediente. No hay nada que corregir
 * en el Excel, así que se informan aparte con un aviso.
 */
const columnas: DataTableColumn<ExclusionImportacion>[] = [
  { id: "fila", header: "Fila", width: 72, render: (e) => e.fila },
  {
    id: "persona",
    header: "Persona",
    render: (e) => (
      <>
        <Typography variant="body2">
          {e.apellido || "—"}, {e.nombre || "—"}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {e.documento || "sin documento"}
        </Typography>
      </>
    ),
  },
  {
    id: "motivo",
    header: "Motivo",
    render: (e) => (
      <>
        <Typography variant="body2">{e.motivo}</Typography>
        {e.estado_expediente_origen ? (
          <Typography variant="caption" color="text.secondary">
            Estado de origen: {e.estado_expediente_origen}
          </Typography>
        ) : null}
      </>
    ),
  },
  {
    id: "expediente",
    header: "Expediente",
    width: 120,
    render: (e) =>
      e.expediente_origen_id ? (
        <Link component={RouterLink} to={`/expedientes/${e.expediente_origen_id}`} variant="body2">
          #{e.expediente_origen_id}
        </Link>
      ) : (
        <Typography variant="body2" color="text.secondary">
          —
        </Typography>
      ),
  },
];

export function ExclusionesImportacion({ exclusiones }: { exclusiones: ExclusionImportacion[] }) {
  if (exclusiones.length === 0) return null;

  return (
    <Stack spacing={2}>
      <Alert severity="info">
        <AlertTitle>
          {exclusiones.length === 1
            ? "1 persona no incorporada"
            : `${exclusiones.length} personas no incorporadas`}
        </AlertTitle>
        Ya están en el programa: no se pueden cargar dos veces.
      </Alert>
      <DataTable
        aria-label="Personas no incorporadas"
        columns={columnas}
        rows={exclusiones}
        getRowId={(e) => `${e.fila}-${e.documento}`}
        minWidth={640}
      />
    </Stack>
  );
}
