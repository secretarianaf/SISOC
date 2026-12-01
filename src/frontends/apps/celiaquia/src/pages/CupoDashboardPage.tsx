import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { mensajeDeError } from "@sisoc/api";
import type { FilaCupoProvincia } from "@sisoc/api";
import { DataTable, PageHeader, RowAction, RowActions, StateChip, useNotify } from "@sisoc/ui/ds";
import type { DataTableColumn } from "@sisoc/ui/ds";
import { api } from "../api";
import { ConfigurarCupoDialog } from "../componentes/cupos/ConfigurarCupoDialog";
import { puedeGestionarCupo } from "../dominio/permisos";
import { useRol } from "../dominio/sesion";

const porcentaje = (f: FilaCupoProvincia) =>
  f.configurado && f.total_asignado
    ? `${Math.round(((f.usados ?? 0) / f.total_asignado) * 100)}%`
    : "—";

/**
 * /cupos: el cuadro de todas las provincias y un Select para abrir el
 * Dashboard de una (`/cupos/:id`). Solo Coordinación asigna o edita el cupo.
 */
export function CupoDashboardPage() {
  const navigate = useNavigate();
  const notify = useNotify();
  const rol = useRol();
  const [aConfigurar, setAConfigurar] = useState<FilaCupoProvincia | null>(null);

  // `dashboard` trae **todas** las provincias, también las que no tienen cupo:
  // sin eso no hay forma de asignarle cupo a una provincia nueva.
  const consulta = useQuery({
    queryKey: ["cupos-dashboard"],
    queryFn: () => api.cupos.dashboard(),
  });

  const filas = consulta.data ?? [];
  const configuradas = filas.filter((f) => f.cupo_id != null);
  const gestiona = puedeGestionarCupo(rol);

  const columnas: DataTableColumn<FilaCupoProvincia>[] = [
    { id: "provincia", header: "Provincia", render: (f) => f.provincia },
    {
      id: "total",
      header: "Total asignado",
      align: "right",
      render: (f) =>
        f.configurado ? f.total_asignado : <StateChip label="Sin configurar" color="neutral" />,
    },
    { id: "usados", header: "Usados", align: "right", render: (f) => f.usados ?? "—" },
    { id: "disponibles", header: "Disponibles", align: "right", render: (f) => f.disponibles ?? "—" },
    { id: "fuera", header: "Fuera de cupo", align: "right", render: (f) => f.fuera ?? "—" },
    { id: "ocupacion", header: "Ocupación", align: "right", render: porcentaje },
  ];

  return (
    <>
      <PageHeader
        title="Cupos por provincia"
        subtitle={consulta.data ? `${filas.length} provincias` : undefined}
        breadcrumbs={[{ label: "Expedientes", href: "/expedientes" }, { label: "Cupos" }]}
      />

      {consulta.isError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {mensajeDeError(consulta.error)}
        </Alert>
      ) : null}

      <Box sx={{ mb: 3, maxWidth: 360 }}>
        <TextField
          select
          fullWidth
          label="Provincia"
          value=""
          onChange={(e) => navigate(`/cupos/${e.target.value}`)}
          helperText="Abrí el dashboard de cupos de una provincia con cupo asignado."
        >
          {configuradas.map((f) => (
            <MenuItem key={f.provincia_id} value={String(f.cupo_id)}>
              {f.provincia}
            </MenuItem>
          ))}
        </TextField>
      </Box>

      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Provincias
      </Typography>
      <DataTable
        aria-label="Cupos por provincia"
        columns={columnas}
        rows={filas}
        getRowId={(f) => f.provincia_id}
        loading={consulta.isPending}
        emptyMessage="No hay provincias para mostrar."
        minWidth={798}
        actionsWidth={124}
        actions={(f) => (
          <RowActions>
            {gestiona ? (
              f.configurado ? (
                <RowAction
                  label={`Editar cupo de ${f.provincia}`}
                  icon={<EditIcon fontSize="small" />}
                  onClick={() => setAConfigurar(f)}
                />
              ) : (
                <RowAction
                  label={`Asignar cupo a ${f.provincia}`}
                  color="primary"
                  icon={<AddIcon fontSize="small" />}
                  onClick={() => setAConfigurar(f)}
                />
              )
            ) : null}
            {f.cupo_id != null ? (
              <RowAction
                label={`Ver cupo de ${f.provincia}`}
                icon={<ArrowForwardIcon fontSize="small" />}
                onClick={() => navigate(`/cupos/${f.cupo_id}`)}
              />
            ) : null}
          </RowActions>
        )}
      />

      {aConfigurar ? (
        <ConfigurarCupoDialog
          provincia={aConfigurar}
          onClose={() => setAConfigurar(null)}
          onGuardado={(total) => {
            notify(`Cupo de ${aConfigurar.provincia} configurado: ${total.toLocaleString("es-AR")} lugares`);
            setAConfigurar(null);
          }}
        />
      ) : null}
    </>
  );
}
