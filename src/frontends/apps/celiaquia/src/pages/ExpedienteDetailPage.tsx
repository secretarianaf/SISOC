import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import RestaurantIcon from "@mui/icons-material/Restaurant";
import { ConfirmDialog, NextStepAlert, PageHeader, StateChip, useNotify } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import { mensajeDeError, SinPermiso } from "@sisoc/api";
import type { Legajo, ProcesamientoResultado } from "@sisoc/api";
import { api } from "../api";
import { LegajosTable } from "../componentes/LegajosTable";
import type { RevisionPedida } from "../componentes/LegajosTable";
import { RegistrosErroneos } from "../componentes/RegistrosErroneos";
import { ExclusionesImportacion } from "../componentes/ExclusionesImportacion";
import { BarraExpediente } from "../componentes/detalle/BarraExpediente";
import { BloqueCupo } from "../componentes/detalle/BloqueCupo";
import { DatosGenerales } from "../componentes/detalle/DatosGenerales";
import { estadoExpediente } from "../dominio/estados";
import { bloqueosDeEnvio, proximoPasoExpediente } from "../dominio/proximoPaso";
import { useRol } from "../dominio/sesion";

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
  const navigate = useNavigate();

  const [legajoAEliminar, setLegajoAEliminar] = useState<Legajo | null>(null);
  const [procesado, setProcesado] = useState<ProcesamientoResultado | null>(null);

  const habilitado = Number.isFinite(expedienteId);

  const expediente = useQuery({
    queryKey: ["expediente", expedienteId],
    queryFn: () => api.expedientes.obtener(expedienteId),
    enabled: habilitado,
  });

  const novedades = expediente.data?.novedades_pendientes;
  useEffect(() => {
    if (!novedades?.length) return;
    void api.expedientes.leerNovedades(expedienteId, novedades)
      .then(() => queryClient.invalidateQueries({ queryKey: ["expedientes"] }))
      .catch(() => {});
  }, [expedienteId, novedades, queryClient]);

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
  const subtitulo = [exp.numero_expediente || "Sin número de expediente", exp.provincia, formatearFecha(exp.fecha_creacion)]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <PageHeader
        backTo="/expedientes"
        actions={<BarraExpediente expediente={exp} rol={rol} bloqueos={bloqueos} onProcesado={setProcesado} />}
        icon={<RestaurantIcon />}
        title={`Expediente ${exp.id}`}
        status={<StateChip label={visual.label} color={visual.color} />}
        subtitle={subtitulo}
      />

      <Stack spacing={3}>
        {proximo ? <NextStepAlert {...proximo} /> : null}

        {procesado?.excluidos_detalle?.length ? (
          <ExclusionesImportacion exclusiones={procesado.excluidos_detalle} />
        ) : null}

        {registros.data ? <RegistrosErroneos registros={registros.data} expedienteId={expedienteId} /> : null}

        <BloqueCupo rol={rol} provincia={exp.provincia} />

        <DatosGenerales
          expediente={exp}
          rol={rol}
          legajos={lista}
          asignaciones={asignaciones.data ?? []}
          registrosErroneos={cantidadRegistros}
        />

        <LegajosTable
          legajos={lista}
          cargando={legajos.isPending}
          rol={rol}
          estado={exp.estado}
          onVer={(legajo) => navigate(`/expedientes/${expedienteId}/legajos/${legajo.id}`)}
          onEliminar={setLegajoAEliminar}
        />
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
