import { useMemo, useState } from "react";
import Card from "@mui/material/Card";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import DeleteIcon from "@mui/icons-material/Delete";
import SearchIcon from "@mui/icons-material/Search";
import Visibility from "@mui/icons-material/Visibility";
import { DataTable, RowAction, RowActions, StateChip } from "@sisoc/ui/ds";
import type { DataTableColumn } from "@sisoc/ui/ds";
import type { AccionRevision, Legajo } from "@sisoc/api";
import type { MotivoElegido } from "./MotivoRevision";
import { estadoRevision } from "../dominio/estados";
import { puedeEliminarLegajo } from "../dominio/permisos";
import type { Rol } from "../dominio/permisos";
import { etiquetaRolLegajo, formatearCuil, observacionDeLegajo } from "./detalle/formato";

export type RevisionPedida = {
  legajoId: number;
  accion: AccionRevision;
} & Partial<MotivoElegido>;

/**
 * Legajos del expediente (Sisoc/Legajo row): ID, persona con CUIL, rol, estado
 * de la revisión técnica (D4), archivos y observación. El estado de las demás
 * dimensiones se ve en el detalle del legajo.
 */
export function LegajosTable({
  legajos,
  cargando,
  rol,
  estado,
  abiertoId,
  onVer,
  onEliminar,
}: {
  legajos: Legajo[];
  cargando: boolean;
  rol: Rol;
  estado: string;
  abiertoId?: number | null;
  onVer: (legajo: Legajo) => void;
  onEliminar: (legajo: Legajo) => void;
}) {
  const [q, setQ] = useState("");

  const filas = useMemo(() => {
    const texto = q.trim().toLowerCase();
    if (!texto) return legajos;
    return legajos.filter((l) => `${l.id} ${l.ciudadano} ${l.documento}`.toLowerCase().includes(texto));
  }, [q, legajos]);

  const columnas: DataTableColumn<Legajo>[] = [
    { id: "id", header: "ID", width: 72, render: (l) => l.id },
    {
      id: "persona",
      header: "Persona",
      render: (l) => (
        <>
          <Typography variant="subtitle1Medium" component="div">
            {l.ciudadano}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            CUIL {formatearCuil(l.documento)}
          </Typography>
        </>
      ),
    },
    { id: "rol", header: "Rol", width: 160, render: (l) => etiquetaRolLegajo(l.rol) },
    {
      id: "estado",
      header: "Estado",
      width: 120,
      render: (l) => {
        const visual = estadoRevision(l.revision_tecnico);
        return <StateChip label={visual.label} color={visual.color} />;
      },
    },
    {
      id: "archivos",
      header: "Archivos",
      width: 100,
      render: (l) => {
        const total = l.archivos?.length ?? 0;
        return total === 0 ? "—" : `${l.archivos.filter((a) => a.cargado).length} de ${total}`;
      },
    },
    {
      id: "observacion",
      header: "Observación",
      width: 220,
      render: (l) => (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          title={observacionDeLegajo(l, rol)}
        >
          {observacionDeLegajo(l, rol)}
        </Typography>
      ),
    },
  ];

  return (
    <Card>
      <Stack spacing={2} sx={{ p: 2 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography variant="h6" component="h2">
              Legajos
            </Typography>
            <StateChip label={`${legajos.length}`} color="neutral" />
          </Stack>
          <TextField
            size="small"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por ID, nombre o CUIL"
            slotProps={{
              htmlInput: { "aria-label": "Buscar legajos" },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ minWidth: { sm: 320 } }}
          />
        </Stack>
      </Stack>
      <DataTable
        surface="none"
        aria-label="Legajos del expediente"
        columns={columnas}
        rows={filas}
        getRowId={(l) => l.id}
        loading={cargando}
        minWidth={1112}
        actionsWidth={92}
        emptyMessage={q.trim() ? "No hay legajos que coincidan con la búsqueda." : "El expediente todavía no tiene legajos."}
        actions={(l) => (
          <RowActions>
            <RowAction
              label={`Ver legajo ${l.id}`}
              icon={<Visibility fontSize="small" />}
              color={abiertoId === l.id ? "primary" : "default"}
              onClick={() => onVer(l)}
            />
            {puedeEliminarLegajo(rol, estado) ? (
              <RowAction
                label={`Eliminar legajo ${l.id}`}
                icon={<DeleteIcon fontSize="small" />}
                color="error"
                onClick={() => onEliminar(l)}
              />
            ) : null}
          </RowActions>
        )}
      />
    </Card>
  );
}
