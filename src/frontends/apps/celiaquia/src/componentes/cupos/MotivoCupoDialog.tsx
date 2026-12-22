import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import TextField from "@mui/material/TextField";
import { mensajeDeError } from "@sisoc/api";
import type { Legajo } from "@sisoc/api";
import { formatearFecha } from "@sisoc/ui";
import { ConfirmDialog } from "@sisoc/ui/ds";
import { api } from "../../api";

export type AccionCupo = "suspender" | "baja" | "reactivar";

const TEXTOS: Record<
  AccionCupo,
  {
    titulo: (nombre: string) => string;
    /** Segunda frase del cuerpo; recibe la fecha desde la que está en este estado, si se conoce. */
    detalle: (desde: string | undefined) => string;
    confirmar: string;
    mensaje: (nombre: string) => string;
  }
> = {
  suspender: {
    titulo: (n) => `¿Suspender a ${n}?`,
    detalle: (d) =>
      `${d ? ` · en el cupo desde el ${d}` : ""}. Mientras esté en suspensión no cobra, pero conserva su lugar.`,
    confirmar: "Suspender",
    mensaje: (n) => `${n} quedó en suspensión: conserva su lugar en el cupo`,
  },
  baja: {
    titulo: (n) => `¿Dar de baja a ${n}?`,
    detalle: (d) => `${d ? ` · en el cupo desde el ${d}` : ""}.`,
    confirmar: "Dar de baja",
    mensaje: (n) => `Baja de ${n} realizada: se liberó un lugar en el cupo`,
  },
  reactivar: {
    titulo: (n) => `¿Reactivar a ${n}?`,
    detalle: (d) =>
      `${d ? ` · en suspensión desde el ${d}` : ""}. Vuelve a cobrar desde el próximo expediente de pago.`,
    confirmar: "Reactivar",
    mensaje: (n) => `${n} se reactivó: vuelve a cobrar desde el próximo pago`,
  },
};

/**
 * Suspender, dar de baja o reactivar a una persona del cupo
 * (modulo-celiaquia.md, "Diálogos"). El motivo es obligatorio.
 */
export function MotivoCupoDialog({
  accion,
  legajo,
  desde,
  onClose,
  onHecho,
}: {
  accion: AccionCupo;
  legajo: Legajo;
  /** Fecha ISO desde la que está en el cupo (o en suspensión), si se conoce. */
  desde?: string;
  onClose: () => void;
  /** Recibe el texto del Snackbar. */
  onHecho: (mensaje: string) => void;
}) {
  const queryClient = useQueryClient();
  const [motivo, setMotivo] = useState("");
  const [intentado, setIntentado] = useState(false);
  const textos = TEXTOS[accion];
  const vacio = motivo.trim() === "";

  const mover = useMutation({
    mutationFn: () => {
      const texto = motivo.trim();
      if (accion === "baja") return api.cupos.baja(legajo.id, texto);
      if (accion === "suspender") return api.cupos.suspender(legajo.id, texto);
      return api.cupos.reactivar(legajo.id, texto);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cupo"] });
      queryClient.invalidateQueries({ queryKey: ["cupos-dashboard"] });
      onHecho(textos.mensaje(legajo.ciudadano));
    },
  });

  const confirmar = () => {
    setIntentado(true);
    if (!vacio) mover.mutate();
  };

  return (
    <ConfirmDialog
      open
      title={textos.titulo(legajo.ciudadano)}
      body={`Legajo ${legajo.id}${textos.detalle(desde ? formatearFecha(desde) : undefined)}`}
      confirmLabel={textos.confirmar}
      destructive={accion === "baja"}
      loading={mover.isPending}
      onConfirm={confirmar}
      onClose={onClose}
    >
      {accion === "baja" ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          <AlertTitle>La baja libera el lugar en el cupo</AlertTitle>
          El legajo queda Rechazado. Para volver a entrar, la provincia tiene que presentarlo en un
          expediente nuevo.
        </Alert>
      ) : null}
      {mover.isError ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {mensajeDeError(mover.error)}
        </Alert>
      ) : null}
      <TextField
        autoFocus
        required
        fullWidth
        multiline
        minRows={3}
        label="Motivo"
        placeholder="Por qué se hace este cambio"
        slotProps={{ inputLabel: { shrink: true } }}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        error={intentado && vacio}
        helperText={intentado && vacio ? "Escribí el motivo." : undefined}
        sx={{ mt: 2 }}
      />
    </ConfirmDialog>
  );
}
