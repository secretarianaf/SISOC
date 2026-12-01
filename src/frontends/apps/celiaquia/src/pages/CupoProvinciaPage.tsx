import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Grid from "@mui/material/Grid";
import MenuItem from "@mui/material/MenuItem";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import TuneIcon from "@mui/icons-material/Tune";
import { mensajeDeError } from "@sisoc/api";
import type { Legajo } from "@sisoc/api";
import { PageHeader, StatCard, useNotify } from "@sisoc/ui/ds";
import { api } from "../api";
import { ConfigurarCupoDialog } from "../componentes/cupos/ConfigurarCupoDialog";
import { MotivoCupoDialog } from "../componentes/cupos/MotivoCupoDialog";
import type { AccionCupo } from "../componentes/cupos/MotivoCupoDialog";
import { TablaCupo, TablaMovimientos } from "../componentes/cupos/TablasCupo";
import { puedeGestionarCupo } from "../dominio/permisos";
import { useRol } from "../dominio/sesion";

type Pestana = "activos" | "suspension" | "espera" | "movimientos";

/**
 * Dashboard de cupos de una provincia (`/cupos/:provinciaId`; el parámetro es el
 * id del cupo, como lo entrega el cuadro de `/cupos`).
 * Stat cards sobre el fondo, pestañas y diálogos de Suspender, Dar de baja y Reactivar.
 */
export function CupoProvinciaPage() {
  const { provinciaId } = useParams();
  const cupoId = Number(provinciaId);
  const valido = Number.isFinite(cupoId);
  const navigate = useNavigate();
  const notify = useNotify();
  const rol = useRol();
  const gestiona = puedeGestionarCupo(rol);

  const [pestana, setPestana] = useState<Pestana>("activos");
  const [pendiente, setPendiente] = useState<{ legajo: Legajo; accion: AccionCupo } | null>(null);
  const [configurando, setConfigurando] = useState(false);

  const cupo = useQuery({
    queryKey: ["cupo", cupoId],
    // Por id: el listado está paginado y la provincia puede no estar en la primera página.
    queryFn: () => api.cupos.obtener(cupoId),
    enabled: valido,
  });
  const metricas = useQuery({
    queryKey: ["cupo", cupoId, "metricas"],
    queryFn: () => api.cupos.metricas(cupoId),
    enabled: valido,
  });
  const ocupados = useQuery({
    queryKey: ["cupo", cupoId, "ocupados"],
    queryFn: () => api.cupos.ocupados(cupoId),
    enabled: valido,
  });
  const suspendidos = useQuery({
    queryKey: ["cupo", cupoId, "suspendidos"],
    queryFn: () => api.cupos.suspendidos(cupoId),
    enabled: valido,
  });
  const provinciaId_ = cupo.data?.provincia_id;
  const movimientos = useQuery({
    queryKey: ["cupo", cupoId, "movimientos", provinciaId_],
    queryFn: () => api.cupos.movimientos({ provincia: provinciaId_ }),
    enabled: provinciaId_ !== undefined,
  });
  const todas = useQuery({
    queryKey: ["cupos-dashboard"],
    queryFn: () => api.cupos.dashboard(),
  });

  if (cupo.isPending && valido) {
    return (
      <Box role="status" sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress aria-label="Cargando" />
      </Box>
    );
  }
  if (!valido || cupo.isError || !cupo.data) {
    return (
      <Alert severity="error">
        {cupo.isError ? mensajeDeError(cupo.error) : "Cupo inexistente."}
      </Alert>
    );
  }

  const nombre = cupo.data.provincia;
  const sinConfigurar = cupo.data.total_asignado == null;
  const m = metricas.data;
  const activos = ocupados.data ?? [];
  const enSuspension = suspendidos.data ?? [];
  const lugares = (valor: number | undefined) => (valor === undefined ? "—" : valor.toLocaleString("es-AR"));
  const accionesActivos: AccionCupo[] = gestiona ? ["suspender", "baja"] : [];
  const accionesSuspension: AccionCupo[] = gestiona ? ["reactivar", "baja"] : [];
  const abrir = (legajo: Legajo, accion: AccionCupo) => setPendiente({ legajo, accion });
  const totalMov = movimientos.data?.count ?? 0;
  const filasMov = movimientos.data?.results ?? [];

  return (
    <>
      <PageHeader
        title={nombre}
        subtitle="Dashboard de cupos"
        breadcrumbs={[{ label: "Cupos", href: "/cupos" }, { label: nombre }]}
        actions={
          gestiona ? (
            <Button variant="contained" startIcon={<TuneIcon />} onClick={() => setConfigurando(true)}>
              Configurar cupo
            </Button>
          ) : undefined
        }
      />

      <Box sx={{ mb: 3, maxWidth: 360 }}>
        <TextField
          select
          fullWidth
          label="Provincia"
          value={String(cupoId)}
          onChange={(e) => navigate(`/cupos/${e.target.value}`)}
        >
          {(todas.data ?? [])
            .filter((f) => f.cupo_id != null)
            .map((f) => (
              <MenuItem key={f.provincia_id} value={String(f.cupo_id)}>
                {f.provincia}
              </MenuItem>
            ))}
          {/* Mientras carga la lista, el valor actual tiene que existir entre las opciones. */}
          {todas.data === undefined ? (
            <MenuItem value={String(cupoId)}>{nombre}</MenuItem>
          ) : null}
        </TextField>
      </Box>

      {sinConfigurar ? (
        <Alert severity="warning" sx={{ mb: 3 }}>
          La provincia no tiene cupo configurado.
        </Alert>
      ) : (
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard volanta="Total" value={lugares(m?.total_asignado)} color="primary" />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard volanta="Usados" value={lugares(m?.usados)} color="info" />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard volanta="Disponibles" value={lugares(m?.disponibles)} color="success" />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard volanta="Fuera de cupo" value={lugares(m?.fuera)} color="warning" />
          </Grid>
        </Grid>
      )}

      <Tabs
        value={pestana}
        onChange={(_, valor: Pestana) => setPestana(valor)}
        aria-label="Listas del cupo"
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 2 }}
      >
        <Tab value="activos" label={`Con cupo activo (${activos.length})`} />
        <Tab value="suspension" label={`En suspensión (${enSuspension.length})`} />
        <Tab value="espera" label={`Lista de espera${m ? ` (${m.fuera})` : ""}`} />
        <Tab value="movimientos" label="Movimientos" />
      </Tabs>

      {pestana === "activos" ? (
        <TablaCupo
          etiqueta="Personas con cupo activo"
          filas={activos}
          cargando={ocupados.isPending}
          acciones={accionesActivos}
          onAccion={abrir}
          vacio="No hay personas con cupo activo."
        />
      ) : null}

      {pestana === "suspension" ? (
        <TablaCupo
          etiqueta="Personas en suspensión"
          filas={enSuspension}
          cargando={suspendidos.isPending}
          acciones={accionesSuspension}
          onAccion={abrir}
          vacio="No hay personas en suspensión."
        />
      ) : null}

      {pestana === "espera" ? (
        <Box sx={{ display: "grid", gap: 2 }}>
          <Alert severity="info">
            La lista de espera no pasa sola al cupo cuando se libera un lugar: hace falta un nuevo cruce.
          </Alert>
          <Typography variant="body2" color="text.secondary">
            {m
              ? `${m.fuera} ${m.fuera === 1 ? "persona está" : "personas están"} en lista de espera. `
              : ""}
            El listado por persona todavía no está disponible en esta pantalla.
          </Typography>
        </Box>
      ) : null}

      {pestana === "movimientos" ? (
        <>
          <TablaMovimientos filas={filasMov} cargando={movimientos.isPending} />
          {totalMov > filasMov.length ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Se muestran {filasMov.length} de {totalMov} movimientos.
            </Typography>
          ) : null}
        </>
      ) : null}

      {pendiente ? (
        <MotivoCupoDialog
          accion={pendiente.accion}
          legajo={pendiente.legajo}
          onClose={() => setPendiente(null)}
          onHecho={(mensaje) => {
            notify(mensaje);
            setPendiente(null);
          }}
        />
      ) : null}

      {configurando ? (
        <ConfigurarCupoDialog
          provincia={cupo.data}
          onClose={() => setConfigurando(false)}
          onGuardado={() => {
            notify(`Cupo de ${nombre} configurado`);
            setConfigurando(false);
          }}
        />
      ) : null}
    </>
  );
}
