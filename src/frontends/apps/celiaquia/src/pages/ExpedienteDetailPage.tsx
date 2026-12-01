import { useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ConfirmDialog, DataField, DataFieldGroup, NextStepAlert, PageHeader, StateChip, useNotify } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import { mensajeDeError, SinPermiso } from "@sisoc/api";
import type { Legajo, ProcesamientoResultado } from "@sisoc/api";
import { api } from "../api";
import { LegajosTable } from "../componentes/LegajosTable";
import type { RevisionPedida } from "../componentes/LegajosTable";
import { RegistrosErroneos } from "../componentes/RegistrosErroneos";
import { ExclusionesImportacion } from "../componentes/ExclusionesImportacion";
import { AsignacionTecnico } from "../componentes/AsignacionTecnico";
import { BarraExpediente } from "../componentes/detalle/BarraExpediente";
import { BloqueCupo } from "../componentes/detalle/BloqueCupo";
import { DetalleLegajo } from "../componentes/detalle/DetalleLegajo";
import { estadoExpediente } from "../dominio/estados";
import { bloqueosDeEnvio, proximoPasoExpediente } from "../dominio/proximoPaso";
import { useRol } from "../dominio/sesion";
import { puedeAsignarTecnico } from "../dominio/permisos";

/** Snackbar text after each review decision (modulo-celiaquia.md, "Snackbars"). */
const textoDecision = (accion: RevisionPedida["accion"], legajoId: number) =>
  accion === "APROBAR"
    ? `Legajo ${legajoId} aprobado`
    : accion === "SUBSANAR"
      ? `Subsanación pedida para el legajo ${legajoId}`
      : accion === "RECHAZAR"
        ? `Legajo ${legajoId} rechazado`
        : `Legajo ${legajoId} eliminado`;

function PantallaEstado({ children }: { children: React.ReactNode }) {
  return <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>{children}</Box>;
}

export function ExpedienteDetailPage() {
  const { id } = useParams();
  const expedienteId = Number(id);
  const queryClient = useQueryClient();
  const notify = useNotify();
  const rol = useRol();
  const panelRef = useRef<HTMLDivElement>(null);

  const [legajoAbiertoId, setLegajoAbiertoId] = useState<number | null>(null);
  const [legajoAEliminar, setLegajoAEliminar] = useState<Legajo | null>(null);
  const [procesado, setProcesado] = useState<ProcesamientoResultado | null>(null);

  const habilitado = Number.isFinite(expedienteId);

  const expediente = useQuery({
    queryKey: ["expediente", expedienteId],
    queryFn: () => api.expedientes.obtener(expedienteId),
    enabled: habilitado,
  });

  const legajos = useQuery({
    queryKey: ["expediente", expedienteId, "legajos"],
    queryFn: () => api.expedientes.legajos(expedienteId),
    enabled: habilitado,
  });

  const asignaciones = useQuery({
    queryKey: ["expediente", expedienteId, "asignaciones"],
    queryFn: () => api.expedientes.asignaciones(expedienteId),
    enabled: habilitado,
  });

  const registros = useQuery({
    queryKey: ["expediente", expedienteId, "registros-erroneos"],
    queryFn: () => api.expedientes.registrosErroneos(expedienteId),
    enabled: habilitado,
  });

  const revisar = useMutation({
    mutationFn: (pedido: RevisionPedida) =>
      api.legajos.revisar(pedido.legajoId, {
        accion: pedido.accion,
        texto_libre: pedido.texto_libre,
        observaciones_ids: pedido.observaciones_ids,
        documentacion_complementaria: pedido.documentacion_complementaria,
      }),
    onSuccess: (_data, pedido) => {
      notify(textoDecision(pedido.accion, pedido.legajoId));
      // Cada decisión vuelve al expediente.
      setLegajoAbiertoId(null);
      setLegajoAEliminar(null);
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
    },
    onError: (e) => {
      setLegajoAEliminar(null);
      notify(mensajeDeError(e), { severity: "error" });
    },
  });

  if (expediente.isPending) {
    return (
      <PantallaEstado>
        <CircularProgress aria-label="Cargando el expediente" />
      </PantallaEstado>
    );
  }
  if (expediente.isError) {
    const sinPermiso = expediente.error instanceof SinPermiso;
    return (
      <Alert severity={sinPermiso ? "warning" : "error"} sx={{ my: 2 }}>
        <AlertTitle>{sinPermiso ? "Sin permiso" : "No se pudieron cargar los datos"}</AlertTitle>
        {sinPermiso ? expediente.error.message : mensajeDeError(expediente.error)}
      </Alert>
    );
  }

  const exp = expediente.data;
  const visual = estadoExpediente(exp.estado);
  const lista = legajos.data?.results ?? [];
  const cantidadRegistros = registros.data?.length ?? 0;
  const proximo = proximoPasoExpediente({
    rol,
    estado: exp.estado,
    legajos: lista,
    registrosErroneos: cantidadRegistros,
  });
  const bloqueos = bloqueosDeEnvio(lista, cantidadRegistros);
  const legajoAbierto = lista.find((l) => l.id === legajoAbiertoId) ?? null;

  const abrirLegajo = (legajo: Legajo) => {
    setLegajoAbiertoId(legajo.id);
    // El panel aparece debajo de la tabla: se lo lleva a la vista.
    requestAnimationFrame(() => panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  };

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Expedientes", href: "/expedientes" }, { label: `Expediente ${exp.id}` }]}
        title={
          <Stack direction="row" spacing={1.5} component="span" sx={{ alignItems: "center", flexWrap: "wrap" }} useFlexGap>
            <span>Expediente {exp.id}</span>
            <StateChip label={visual.label} color={visual.color} />
          </Stack>
        }
      />

      <Stack spacing={3}>
        {proximo ? <NextStepAlert {...proximo} /> : null}

        <BarraExpediente expediente={exp} rol={rol} bloqueos={bloqueos} onProcesado={setProcesado} />

        <BloqueCupo rol={rol} provincia={exp.provincia} />

        <Card>
          <CardContent>
            <Typography variant="h6" component="h2" sx={{ mb: 2 }}>
              Datos generales
            </Typography>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 6 }}>
                <DataFieldGroup>
                  <DataField label="ID del expediente" value={exp.id} />
                  <DataField label="Número de expediente" value={exp.numero_expediente} />
                  <DataField label="Fecha de creación" value={formatearFecha(exp.fecha_creacion)} />
                </DataFieldGroup>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <DataFieldGroup>
                  <DataField label="Provincia" value={exp.provincia} />
                  <DataField label="Legajos" value={exp.legajos_total ?? 0} />
                  <DataField label="Observaciones" value={exp.observaciones} />
                </DataFieldGroup>
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        {procesado?.excluidos_detalle?.length ? (
          <ExclusionesImportacion exclusiones={procesado.excluidos_detalle} />
        ) : null}

        <LegajosTable
          legajos={lista}
          cargando={legajos.isPending}
          rol={rol}
          estado={exp.estado}
          abiertoId={legajoAbiertoId}
          onVer={abrirLegajo}
          onEliminar={setLegajoAEliminar}
        />

        <div ref={panelRef}>
          {legajoAbierto ? (
            <DetalleLegajo
              legajo={legajoAbierto}
              estadoExpediente={exp.estado}
              rol={rol}
              revisando={revisar.isPending}
              onCerrar={() => setLegajoAbiertoId(null)}
              onRevisar={(pedido) => revisar.mutate(pedido)}
            />
          ) : null}
        </div>

        {/* Who reviews: shown once someone is assigned, or to whoever can assign (Coordinación). */}
        {asignaciones.data &&
        (asignaciones.data.some((a) => a.activa) || puedeAsignarTecnico(rol, exp.estado)) ? (
          <AsignacionTecnico expedienteId={expedienteId} asignaciones={asignaciones.data} />
        ) : null}

        {registros.data ? <RegistrosErroneos registros={registros.data} expedienteId={expedienteId} /> : null}
      </Stack>

      <ConfirmDialog
        open={legajoAEliminar !== null}
        title={`¿Eliminar el legajo ${legajoAEliminar?.id ?? ""}?`}
        body={`${legajoAEliminar?.ciudadano ?? ""}. El legajo se quita del expediente. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar legajo"
        destructive
        loading={revisar.isPending}
        onClose={() => setLegajoAEliminar(null)}
        onConfirm={() => legajoAEliminar && revisar.mutate({ legajoId: legajoAEliminar.id, accion: "ELIMINAR" })}
      />
    </>
  );
}
