import { useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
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
import {
  archivosDeLegajo,
  etiquetaHijosACargo,
  etiquetaRolLegajo,
  formatearCuil,
  observacionDeLegajo,
  ordenarPorFamilia,
  resumenLegajos,
} from "./detalle/formato";

export type RevisionPedida = {
  legajoId: number;
  accion: AccionRevision;
} & Partial<MotivoElegido>;

/**
 * Legajos del expediente (Sisoc/Legajo row): ID, persona con CUIL, rol, estado
 * de la revisión técnica (D4), archivos y observación. El estado de las demás
 * dimensiones se ve en la página del legajo.
 */
export function LegajosTable({
  legajos,
  cargando,
  rol,
  estado,
  onVer,
  onEliminar,
}: {
  legajos: Legajo[];
  cargando: boolean;
  rol: Rol;
  estado: string;
  onVer: (legajo: Legajo) => void;
  onEliminar: (legajo: Legajo) => void;
}) {
  const [q, setQ] = useState("");
  const [pagina, setPagina] = useState(0);
  const [porPagina, setPorPagina] = useState(10);

  const filas = useMemo(() => {
    const texto = q.trim().toLowerCase();
    const coinciden = texto
      ? legajos.filter((l) => `${l.id} ${l.ciudadano} ${l.documento}`.toLowerCase().includes(texto))
      : legajos;
    return ordenarPorFamilia(coinciden);
  }, [q, legajos]);

  // Anidado solo si su responsable también está en las filas mostradas.
  const idsFilas = useMemo(() => new Set(filas.map((l) => l.id)), [filas]);

  // Una búsqueda nueva o menos filas no deben dejar la página fuera de rango.
  const ultima = Math.max(0, Math.ceil(filas.length / porPagina) - 1);
  const paginaActual = Math.min(pagina, ultima);
  const visibles = filas.slice(paginaActual * porPagina, (paginaActual + 1) * porPagina);

  const columnas: DataTableColumn<Legajo>[] = [
    { id: "id", header: "ID", width: 72, render: (l) => `#${l.id}` },
    {
      id: "persona",
      header: "Persona",
      render: (l) => (
        <Typography variant="subtitle1Medium" component="div">
          {l.ciudadano}
        </Typography>
      ),
      secondary: (l) => `CUIL ${formatearCuil(l.documento)}`,
    },
    {
      id: "rol",
      header: "Rol",
      width: 160,
      render: (l) => etiquetaRolLegajo(l.rol),
      secondary: (l) => etiquetaHijosACargo(l.hijos_a_cargo),
    },
    {
      id: "estado",
      header: "Estado",
      width: 140,
      render: (l) => {
        const visual = estadoRevision(l.revision_tecnico);
        return <StateChip label={visual.label} color={visual.color} />;
      },
    },
    { id: "archivos", header: "Archivos", width: 100, render: (l) => archivosDeLegajo(l) },
    {
      id: "observacion",
      header: "Observación",
      width: 240,
      render: (l) => (
        <Typography
          variant="body2"
          sx={{
            maxWidth: 240,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {observacionDeLegajo(l, rol)}
        </Typography>
      ),
    },
  ];

  const sinLegajos = !cargando && legajos.length === 0;

  return (
    <Card component="section" aria-labelledby="legajos-titulo">
      <Stack spacing={2} sx={{ p: 2 }}>
        <div>
          <Typography id="legajos-titulo" variant="h6" component="h2">
            Legajos
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {sinLegajos ? "Sin legajos" : resumenLegajos(legajos, { estado, incompletos: estado === "EN_ESPERA" })}
          </Typography>
        </div>
        {sinLegajos ? (
          <Alert severity="info">Este expediente no tiene legajos cargados.</Alert>
        ) : (
          <TextField
            size="small"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPagina(0);
            }}
            placeholder="Buscá por ID, nombre o CUIL"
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
            sx={{ width: { xs: "100%", sm: 320 } }}
          />
        )}
      </Stack>
      {sinLegajos ? null : (
        <DataTable
          surface="none"
          aria-label="Legajos del expediente"
          columns={columnas}
          rows={visibles}
          getRowId={(l) => l.id}
          isNested={(l) => l.responsable_legajo_id != null && idsFilas.has(l.responsable_legajo_id)}
          loading={cargando}
          minWidth={1000}
          actionsWidth={92}
          emptyMessage="No hay legajos que coincidan con la búsqueda."
          pagination={{
            page: paginaActual,
            rowsPerPage: porPagina,
            count: filas.length,
            onPageChange: setPagina,
            onRowsPerPageChange: (n) => {
              setPorPagina(n);
              setPagina(0);
            },
          }}
          actions={(l) => (
            <RowActions>
              <RowAction label={`Ver legajo ${l.id}`} icon={<Visibility fontSize="small" />} onClick={() => onVer(l)} />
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
      )}
    </Card>
  );
}
