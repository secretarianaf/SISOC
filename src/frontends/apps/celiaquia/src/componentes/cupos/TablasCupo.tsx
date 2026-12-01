import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import PauseIcon from "@mui/icons-material/Pause";
import PersonRemoveIcon from "@mui/icons-material/PersonRemove";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import type { CupoMovimiento, Legajo } from "@sisoc/api";
import { formatearFecha } from "@sisoc/ui";
import { DataTable, RowAction, RowActions, StateChip } from "@sisoc/ui/ds";
import type { DataTableColumn } from "@sisoc/ui/ds";
import { estadoCruce, estadoMovimiento, estadoRevision } from "../../dominio/estados";
import type { AccionCupo } from "./MotivoCupoDialog";

const persona = (l: Legajo) => (
  <Box>
    <Typography variant="body2">{l.ciudadano}</Typography>
    <Typography variant="caption" color="text.secondary">
      CUIL {l.documento}
    </Typography>
  </Box>
);

/**
 * Sisoc/Cupo row: Legajo 72 · Persona ≥220 · Expediente 100 · Detalle 300 · Acciones 92.
 * Falta la columna Desde: la API no trae la fecha en que la persona entró al cupo
 * ni la de la suspensión.
 */
export function TablaCupo({
  filas,
  cargando,
  acciones,
  onAccion,
  etiqueta,
  vacio,
}: {
  filas: Legajo[];
  cargando: boolean;
  /** Acciones disponibles en esta pestaña; vacío para solo lectura. */
  acciones: AccionCupo[];
  onAccion: (legajo: Legajo, accion: AccionCupo) => void;
  etiqueta: string;
  vacio: string;
}) {
  const columnas: DataTableColumn<Legajo>[] = [
    { id: "legajo", header: "Legajo", width: 72, render: (l) => l.id },
    { id: "persona", header: "Persona", render: persona },
    {
      id: "expediente",
      header: "Expediente",
      width: 100,
      render: (l) => `#${l.expediente_id}`,
    },
    {
      id: "detalle",
      header: "Detalle",
      width: 300,
      render: (l) => {
        const revision = estadoRevision(l.revision_tecnico);
        const cruce = estadoCruce(l.resultado_sintys);
        return (
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <StateChip label={revision.label} color={revision.color} />
            <StateChip label={`Cruce: ${cruce.label}`} color={cruce.color} />
          </Stack>
        );
      },
    },
  ];

  return (
    <DataTable
      aria-label={etiqueta}
      columns={columnas}
      rows={filas}
      getRowId={(l) => l.id}
      loading={cargando}
      emptyMessage={vacio}
      minWidth={784}
      actionsWidth={92}
      actions={
        acciones.length > 0
          ? (l) => (
              <RowActions>
                {acciones.includes("suspender") ? (
                  <RowAction
                    label={`Suspender a ${l.ciudadano}`}
                    icon={<PauseIcon fontSize="small" />}
                    onClick={() => onAccion(l, "suspender")}
                  />
                ) : null}
                {acciones.includes("reactivar") ? (
                  <RowAction
                    label={`Reactivar a ${l.ciudadano}`}
                    icon={<PlayArrowIcon fontSize="small" />}
                    onClick={() => onAccion(l, "reactivar")}
                  />
                ) : null}
                {acciones.includes("baja") ? (
                  <RowAction
                    label={`Dar de baja a ${l.ciudadano}`}
                    color="error"
                    icon={<PersonRemoveIcon fontSize="small" />}
                    onClick={() => onAccion(l, "baja")}
                  />
                ) : null}
              </RowActions>
            )
          : undefined
      }
    />
  );
}

/**
 * Sisoc/Movement row: Fecha 140 · Persona ≥200 · Movimiento 150 · Motivo 300 · Responsable 160.
 * Display puro. La API devuelve el id del legajo, no el nombre de la persona.
 */
export function TablaMovimientos({
  filas,
  cargando,
}: {
  filas: CupoMovimiento[];
  cargando: boolean;
}) {
  const columnas: DataTableColumn<CupoMovimiento>[] = [
    { id: "fecha", header: "Fecha", width: 140, render: (m) => formatearFecha(m.creado_en) },
    {
      id: "persona",
      header: "Persona",
      render: (m) => (m.legajo_id != null ? `Legajo ${m.legajo_id}` : "—"),
    },
    {
      id: "movimiento",
      header: "Movimiento",
      width: 150,
      render: (m) => {
        const e = estadoMovimiento(m.tipo);
        return <StateChip label={e.label} color={e.color} />;
      },
    },
    { id: "motivo", header: "Motivo", width: 300, render: (m) => m.motivo || "—" },
    { id: "responsable", header: "Responsable", width: 160, render: (m) => m.usuario.nombre },
  ];
  return (
    <DataTable
      aria-label="Movimientos del cupo"
      columns={columnas}
      rows={filas}
      getRowId={(m) => m.id}
      loading={cargando}
      emptyMessage="Todavía no hay movimientos en este cupo."
      minWidth={1046}
    />
  );
}
