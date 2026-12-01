import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import PersonIcon from "@mui/icons-material/Person";
import { PageHeader, StateChip, useNotify } from "@sisoc/ui/ds";
import { mensajeDeError, SinPermiso } from "@sisoc/api";
import type { Legajo } from "@sisoc/api";
import { api } from "../api";
import { DetalleLegajo } from "../componentes/detalle/DetalleLegajo";
import { formatearCuil } from "../componentes/detalle/formato";
import { useDecisionesLegajo } from "../componentes/legajo/DecisionesLegajo";
import type { RevisionPedida } from "../componentes/LegajosTable";
import { estadoRevision } from "../dominio/estados";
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

const MAX_PAGINAS = 100;

/** El API no tiene "un legajo": se lo busca en la lista paginada del expediente. */
async function buscarLegajo(expedienteId: number, legajoId: number): Promise<Legajo | null> {
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const resultado = await api.expedientes.legajos(expedienteId, { page: pagina });
    const encontrado = resultado.results.find((l) => l.id === legajoId);
    if (encontrado) return encontrado;
    if (!resultado.next) return null;
  }
  return null;
}

function Estado({ children }: { children: React.ReactNode }) {
  return <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>{children}</Box>;
}

/** Página de un legajo: `/expedientes/:id/legajos/:legajoId`. */
export function LegajoPage() {
  const { id, legajoId } = useParams();
  const expedienteId = Number(id);
  const legajoNumero = Number(legajoId);
  const volver = `/expedientes/${expedienteId}`;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const rol = useRol();
  const habilitado = Number.isFinite(expedienteId) && Number.isFinite(legajoNumero);

  const expediente = useQuery({
    queryKey: ["expediente", expedienteId],
    queryFn: () => api.expedientes.obtener(expedienteId),
    enabled: habilitado,
  });

  const legajo = useQuery({
    queryKey: ["expediente", expedienteId, "legajo", legajoNumero],
    queryFn: () => buscarLegajo(expedienteId, legajoNumero),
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
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
      // Cada decisión vuelve al expediente.
      navigate(volver);
    },
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const estadoExpediente = expediente.data?.estado ?? "";
  // Los hooks van antes de cualquier retorno: sin legajo se arman con uno vacío y no se usan.
  const { acciones, dialogos } = useDecisionesLegajo({
    legajo: legajo.data ?? ({ id: legajoNumero, expediente_id: expedienteId, ciudadano: "", documento: "" } as Legajo),
    estadoExpediente,
    rol,
    revisando: revisar.isPending,
    onRevisar: (pedido) => revisar.mutate(pedido),
  });

  if (expediente.isPending || legajo.isPending) {
    return (
      <Estado>
        <CircularProgress aria-label="Cargando el legajo" />
      </Estado>
    );
  }
  const error = expediente.error ?? legajo.error;
  if (error || !expediente.data || !legajo.data) {
    const sinPermiso = error instanceof SinPermiso;
    return (
      <>
        <PageHeader title="Legajo" backTo={volver} />
        <Alert severity={sinPermiso ? "warning" : "error"}>
          <AlertTitle>{sinPermiso ? "Sin permiso" : error ? "No se pudieron cargar los datos" : "Legajo no encontrado"}</AlertTitle>
          {error ? (sinPermiso ? error.message : mensajeDeError(error)) : `El expediente ${expedienteId} no tiene el legajo ${legajoNumero}.`}
        </Alert>
      </>
    );
  }

  const l = legajo.data;
  const visual = estadoRevision(l.revision_tecnico);

  return (
    <>
      <PageHeader
        backTo={volver}
        icon={<PersonIcon />}
        title={l.ciudadano}
        status={<StateChip label={visual.label} color={visual.color} />}
        subtitle={`Legajo ${l.id} · Expediente ${l.expediente_id} · CUIL ${formatearCuil(l.documento)}`}
        actions={acciones}
      />
      <DetalleLegajo
        legajo={l}
        estadoExpediente={expediente.data.estado}
        rol={rol}
        revisando={revisar.isPending}
        onCancelar={() => navigate(volver)}
        onSubsanacionConfirmada={() => navigate(volver)}
      />
      {dialogos}
    </>
  );
}
