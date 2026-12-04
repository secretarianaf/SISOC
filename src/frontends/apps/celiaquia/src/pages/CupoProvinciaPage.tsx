import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Grid from "@mui/material/Grid";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import TuneIcon from "@mui/icons-material/Tune";
import { mensajeDeError } from "@sisoc/api";
import type { CupoMovimiento, Legajo } from "@sisoc/api";
import { SectionHeader, StatCard, useNotify } from "@sisoc/ui/ds";
import { api } from "../api";
import { ConfigurarCupoDialog } from "../componentes/cupos/ConfigurarCupoDialog";
import { EncabezadoCupos } from "../componentes/cupos/EncabezadoCupos";
import { MotivoCupoDialog } from "../componentes/cupos/MotivoCupoDialog";
import type { AccionCupo } from "../componentes/cupos/MotivoCupoDialog";
import { TablaCupo, TablaMovimientos } from "../componentes/cupos/TablasCupo";
import { puedeGestionarCupo } from "../dominio/permisos";
import { useRol } from "../dominio/sesion";

type Pestana = "activos" | "suspension" | "espera" | "movimientos";

const cantidad = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;

/** Último movimiento (el más reciente) de la persona entre los `tipos` dados. */
const ultimoMovimiento = (movs: CupoMovimiento[], legajoId: number, tipos: string[]) =>
  movs
    .filter((m) => m.legajo_id === legajoId && tipos.includes(m.tipo))
    .sort((a, b) => b.creado_en.localeCompare(a.creado_en))[0];

/**
 * Dashboard de cupos de una provincia (`/cupos/:provinciaId`; el parámetro es el
 * id del cupo). Select de provincia en el encabezado, "Cupo de {Provincia}" con
 * las stat cards y una tarjeta "Personas en el cupo" con sus pestañas y los
 * diálogos de Suspender, Dar de baja y Reactivar.
 */
export function CupoProvinciaPage() {
  const { provinciaId } = useParams();
  const cupoId = Number(provinciaId);
  const valido = Number.isFinite(cupoId);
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
  const provinciaIdCupo = cupo.data?.provincia_id;
  const movimientos = useQuery({
    queryKey: ["cupo", cupoId, "movimientos", provinciaIdCupo],
    queryFn: () => api.cupos.movimientos({ provincia: provinciaIdCupo }),
    enabled: provinciaIdCupo !== undefined,
  });
  const todas = useQuery({
    queryKey: ["cupos-dashboard"],
    queryFn: () => api.cupos.dashboard(),
  });

  const activos = ocupados.data ?? [];
  const enSuspension = suspendidos.data ?? [];
  const filasMov = movimientos.data?.results ?? [];
  const porLegajo = useMemo(
    () => new Map([...(ocupados.data ?? []), ...(suspendidos.data ?? [])].map((l) => [l.id, l])),
    [ocupados.data, suspendidos.data],
  );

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
  const lugares = (valor: number | undefined) => (valor === undefined ? "—" : valor.toLocaleString("es-AR"));
  const deTotal = m ? `de ${lugares(m.total_asignado)}` : undefined;
  const accionesActivos: AccionCupo[] = gestiona ? ["suspender", "baja"] : [];
  const accionesSuspension: AccionCupo[] = gestiona ? ["reactivar", "baja"] : [];
  const abrir = (legajo: Legajo, accion: AccionCupo) => setPendiente({ legajo, accion });
  const totalMov = movimientos.data?.count ?? 0;
  const desdeCupo = (l: Legajo) => ultimoMovimiento(filasMov, l.id, ["ALTA", "REACTIVACION"])?.creado_en;
  const desdeSuspension = (l: Legajo) => ultimoMovimiento(filasMov, l.id, ["SUSPENDIDO"])?.creado_en;
  const subtitulo: Record<Pestana, string> = {
    activos: cantidad(activos.length, "persona con cupo activo", "personas con cupo activo"),
    suspension: `${cantidad(enSuspension.length, "persona en suspensión", "personas en suspensión")}: no cobran, pero conservan su lugar.`,
    espera: `${m ? `${cantidad(m.fuera, "persona", "personas")} ` : "Personas "}con legajo aprobado y coincidencia en SINTyS, sin lugar en el cupo.`,
    movimientos: "Altas, suspensiones, reactivaciones y bajas, del más reciente al más antiguo.",
  };

  return (
    <>
      <EncabezadoCupos
        filas={todas.data ?? []}
        provinciaId={cupo.data.provincia_id}
        fallback={{ id: cupo.data.provincia_id, nombre }}
      />

      <SectionHeader
        title={`Cupo de ${nombre}`}
        subtitle="Usados incluye a las personas en suspensión: conservan su lugar."
        action={
          gestiona ? (
            <Button variant="text" startIcon={<TuneIcon />} onClick={() => setConfigurando(true)}>
              Configurar cupo
            </Button>
          ) : undefined
        }
      />

      {sinConfigurar ? (
        <Alert severity="warning" sx={{ mb: 3 }}>
          La provincia no tiene cupo configurado.
        </Alert>
      ) : (
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard volanta="Total asignado" value={lugares(m?.total_asignado)} reference="lugares" color="primary" />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard volanta="Usados" value={lugares(m?.usados)} reference={deTotal} color="warning" />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              volanta="Disponibles"
              value={lugares(m?.disponibles)}
              reference={deTotal}
              color={m?.disponibles === 0 ? "error" : "success"}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard volanta="Fuera de cupo" value={lugares(m?.fuera)} reference="en lista de espera" color="warning" />
          </Grid>
        </Grid>
      )}

      <Card>
        <CardContent>
          <SectionHeader title="Personas en el cupo" subtitle={subtitulo[pestana]} />
          <Tabs
            value={pestana}
            onChange={(_, valor: Pestana) => setPestana(valor)}
            aria-label="Listas del cupo"
            variant="scrollable"
            scrollButtons="auto"
            sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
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
              desde={desdeCupo}
              detalle={() => "—"}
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
              desde={desdeSuspension}
              detalle={(l) => ultimoMovimiento(filasMov, l.id, ["SUSPENDIDO"])?.motivo}
            />
          ) : null}

          {pestana === "espera" ? (
            <Box sx={{ display: "grid", gap: 2 }}>
              <Alert severity="info">
                Nadie pasa solo de la lista de espera al cupo: cuando se libera un lugar, hace falta un nuevo
                cruce del expediente.
              </Alert>
              <Typography variant="body2" color="text.secondary">
                El listado por persona todavía no está disponible en esta pantalla.
              </Typography>
            </Box>
          ) : null}

          {pestana === "movimientos" ? (
            <>
              <TablaMovimientos filas={filasMov} cargando={movimientos.isPending} personas={porLegajo} />
              {totalMov > filasMov.length ? (
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                  Se muestran {filasMov.length} de {totalMov} movimientos.
                </Typography>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      {pendiente ? (
        <MotivoCupoDialog
          accion={pendiente.accion}
          legajo={pendiente.legajo}
          desde={
            pendiente.accion === "reactivar"
              ? desdeSuspension(pendiente.legajo)
              : desdeCupo(pendiente.legajo)
          }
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
