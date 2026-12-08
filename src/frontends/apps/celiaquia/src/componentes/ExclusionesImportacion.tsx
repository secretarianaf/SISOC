import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";
import { DataTable } from "@sisoc/ui/ds";
import type { DataTableColumn } from "@sisoc/ui/ds";
import type { ExclusionImportacion } from "@sisoc/api";
import { estadoExpediente } from "../dominio/estados";
import { formatearCuil } from "./detalle/formato";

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

/** "La persona con CUIL … ya tiene un legajo en el expediente N, en estado X." */
function detalleDe(e: ExclusionImportacion): string {
  if (!e.expediente_origen_id) return `La persona con CUIL ${formatearCuil(e.documento)}: ${e.motivo}.`;
  const estado = e.estado_expediente_origen ? estadoExpediente(e.estado_expediente_origen).label : "";
  return `La persona con CUIL ${formatearCuil(e.documento)} ya tiene un legajo en el expediente ${e.expediente_origen_id}${estado ? `, en estado ${estado}` : ""}.`;
}

export function ExclusionesImportacion({ exclusiones }: { exclusiones: ExclusionImportacion[] }) {
  if (exclusiones.length === 0) return null;

  // Una sola persona se explica en el aviso; varias llevan la tabla con el detalle.
  const unica = exclusiones.length === 1 ? exclusiones[0] : null;

  return (
    <Stack spacing={2}>
      <Alert severity="info">
        <AlertTitle>{unica ? "No se creó 1 legajo" : `${exclusiones.length} personas no se cargaron`}</AlertTitle>
        {unica ? detalleDe(unica) : "Ya están en el programa: no se pueden cargar dos veces."}
      </Alert>
      {unica ? null : (
        <DataTable
          aria-label="Personas no incorporadas"
          columns={columnas}
          rows={exclusiones}
          getRowId={(e) => `${e.fila}-${e.documento}`}
          minWidth={640}
        />
      )}
    </Stack>
  );
}
