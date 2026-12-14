import { useState } from "react";
import type { ReactNode } from "react";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import CheckIcon from "@mui/icons-material/Check";
import DeleteIcon from "@mui/icons-material/Delete";
import { ConfirmDialog } from "@sisoc/ui/ds";
import type { Legajo } from "@sisoc/api";
import { puedeDecidirLegajo, puedeEliminarLegajo, puedeValidarRenaper } from "../../dominio/permisos";
import type { Rol } from "../../dominio/permisos";
import { MotivoRevision } from "../MotivoRevision";
import type { MotivoElegido } from "../MotivoRevision";
import { ValidacionRenaper } from "../ValidacionRenaper";
import type { RevisionPedida } from "../LegajosTable";
import { etiquetaRolLegajo, formatearCuil } from "../detalle/formato";

/**
 * Acciones del encabezado del legajo y los diálogos que abren, en el orden de Figma:
 * Validar RENAPER, Rechazar, Pedir subsanación, Aprobar. Qué se dibuja sale de
 * `dominio/permisos.ts`. Corregir evaluación y Editar datos no se dibujan: no hay endpoint.
 */
export function useDecisionesLegajo({
  legajo,
  estadoExpediente,
  rol,
  revisando,
  onRevisar,
}: {
  legajo: Legajo;
  estadoExpediente: string;
  rol: Rol;
  revisando: boolean;
  onRevisar: (pedido: RevisionPedida) => void;
}): { acciones: ReactNode; dialogos: ReactNode } {
  const [aprobando, setAprobando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [justificacion, setJustificacion] = useState("");
  const [motivoDe, setMotivoDe] = useState<"SUBSANAR" | "RECHAZAR" | null>(null);
  // Una por apertura del diálogo: remontarlo lo deja sin selección previa.
  const [apertura, setApertura] = useState(0);

  const revision = legajo.revision_tecnico ?? "PENDIENTE";
  const decide = puedeDecidirLegajo(rol, estadoExpediente, revision);
  const justificacionObligatoria = legajo.estado_validacion_renaper !== 1;

  const pedirMotivo = (accion: "SUBSANAR" | "RECHAZAR") => {
    setApertura((n) => n + 1);
    setMotivoDe(accion);
  };

  const confirmarMotivo = (motivo: MotivoElegido) => {
    if (!motivoDe) return;
    onRevisar({ legajoId: legajo.id, accion: motivoDe, ...motivo });
    setMotivoDe(null);
  };

  const confirmarAprobacion = () => {
    onRevisar({
      legajoId: legajo.id,
      accion: "APROBAR",
      ...(justificacionObligatoria ? { texto_libre: justificacion.trim() } : {}),
    });
    setAprobando(false);
    setJustificacion("");
  };

  const acciones = (
    <>
      {puedeValidarRenaper(rol, estadoExpediente) ? (
        <ValidacionRenaper legajoId={legajo.id} expedienteId={legajo.expediente_id} deshabilitado={revisando} />
      ) : null}
      {decide ? (
        <>
          <Button variant="outlined" color="error" disabled={revisando} onClick={() => pedirMotivo("RECHAZAR")}>
            Rechazar
          </Button>
          <Button variant="outlined" disabled={revisando} onClick={() => pedirMotivo("SUBSANAR")}>
            Pedir subsanación
          </Button>
          <Button variant="contained" startIcon={<CheckIcon />} disabled={revisando} onClick={() => setAprobando(true)}>
            Aprobar
          </Button>
        </>
      ) : null}
      {!decide && puedeEliminarLegajo(rol, estadoExpediente) ? (
        <Button variant="text" color="error" startIcon={<DeleteIcon />} disabled={revisando} onClick={() => setEliminando(true)}>
          Eliminar legajo
        </Button>
      ) : null}
    </>
  );

  const dialogos = (
    <>
      <ConfirmDialog
        open={aprobando}
        title={`¿Aprobar el legajo ${legajo.id}?`}
        body={`${legajo.ciudadano} · CUIL ${formatearCuil(legajo.documento)} · ${etiquetaRolLegajo(legajo.rol).toLowerCase()}. Al aprobar, el legajo pasa a Aprobado y entra al próximo cruce. Aprobar no publica comentarios a la provincia.`}
        confirmLabel="Aprobar legajo"
        loading={revisando}
        confirmDisabled={justificacionObligatoria && !justificacion.trim()}
        onClose={() => setAprobando(false)}
        onConfirm={confirmarAprobacion}
      >
        {justificacionObligatoria ? (
          <Stack spacing={2} sx={{ mt: 2 }}>
            <Alert severity="warning">
              <AlertTitle>Antes de aprobar, revisá esto</AlertTitle>
              La identidad no está validada en RENAPER: si aprobás igual, queda aceptada. Para seguir, contá por qué.
            </Alert>
            <TextField
              label="Justificación"
              required
              multiline
              minRows={2}
              fullWidth
              placeholder="Por qué se aprueba sin validar la identidad"
              value={justificacion}
              onChange={(e) => setJustificacion(e.target.value)}
              helperText="Queda en el historial del legajo."
            />
          </Stack>
        ) : null}
      </ConfirmDialog>

      <MotivoRevision
        key={apertura}
        legajoId={legajo.id}
        accion={motivoDe}
        cargando={revisando}
        onCancelar={() => setMotivoDe(null)}
        onConfirmar={confirmarMotivo}
      />

      <ConfirmDialog
        open={eliminando}
        title={`¿Eliminar el legajo ${legajo.id}?`}
        body={`${legajo.ciudadano}. El legajo se quita del expediente. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar legajo"
        destructive
        loading={revisando}
        onClose={() => setEliminando(false)}
        onConfirm={() => {
          onRevisar({ legajoId: legajo.id, accion: "ELIMINAR" });
          setEliminando(false);
        }}
      />
    </>
  );

  return { acciones, dialogos };
}
