import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FileField, useNotify } from "@sisoc/ui/ds";
import { mensajeDeError } from "@sisoc/api";
import { api } from "../../api";
import { FORMATOS_DOCUMENTO, MAX_ARCHIVO_BYTES } from "./formato";
import { SeccionLegajo } from "../legajo/SeccionLegajo";

export function SubsanacionRenaper({
  legajoId,
  expedienteId,
  estado,
  motivo,
  comentario,
  archivo,
  puedeResponder,
}: {
  legajoId: number;
  expedienteId: number;
  estado: number;
  motivo: string | null;
  comentario: string | null;
  archivo: string | null;
  puedeResponder: boolean;
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [texto, setTexto] = useState(comentario ?? "");
  const [archivoNuevo, setArchivoNuevo] = useState<File | null>(null);
  const [error, setError] = useState("");
  const pendiente = estado === 3;
  const tieneRespuesta = Boolean(comentario || archivo);

  const enviar = useMutation({
    mutationFn: () => api.legajos.responderSubsanacionRenaper(legajoId, {
      comentario: texto.trim(),
      archivo: archivoNuevo ?? undefined,
    }),
    onSuccess: () => {
      setError("");
      notify("Respuesta a RENAPER enviada");
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId, "legajo", legajoId] });
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
    },
    onError: (cause) => setError(mensajeDeError(cause)),
  });

  if (!pendiente && !tieneRespuesta) return null;

  return (
    <SeccionLegajo titulo="Subsanación RENAPER" subtitulo="El pedido y su respuesta son independientes de las subsanaciones técnicas.">
      <Stack spacing={2}>
        {pendiente ? (
          <>
            <Typography variant="subtitle1">Pedido de identidad</Typography>
            {motivo ? <p>{motivo}</p> : <p>RENAPER solicitó corregir los datos de identidad.</p>}
          </>
        ) : null}
        {pendiente || tieneRespuesta ? (
          <>
            <Typography variant="subtitle1">Respuesta de la provincia</Typography>
            {comentario ? <p>{comentario}</p> : null}
            {archivo ? <Link href={archivo} target="_blank" rel="noreferrer">Ver archivo de respuesta</Link> : null}
            {pendiente && !tieneRespuesta && !puedeResponder ? <p>La provincia todavía no respondió.</p> : null}
            {puedeResponder ? (
              <form onSubmit={(event) => {
                event.preventDefault();
                if (!texto.trim() || enviar.isPending) return;
                enviar.mutate();
              }}>
                <Stack spacing={2}>
                  {error ? <Alert severity="error">{error}</Alert> : null}
                  <TextField
                    label="Comentario de respuesta"
                    value={texto}
                    onChange={(event) => setTexto(event.target.value)}
                    required
                    multiline
                    minRows={3}
                    disabled={enviar.isPending}
                  />
                  <FileField
                    label="Archivo de respuesta (opcional)"
                    value={archivoNuevo}
                    onChange={setArchivoNuevo}
                    accept={FORMATOS_DOCUMENTO}
                    maxSizeBytes={MAX_ARCHIVO_BYTES}
                    helperText="PDF, JPG o PNG, hasta 10 MB"
                    disabled={enviar.isPending}
                  />
                  <Stack direction="row" sx={{ justifyContent: "flex-end" }}>
                    <Button type="submit" variant="contained" disabled={enviar.isPending || !texto.trim()}>
                      Enviar respuesta
                    </Button>
                  </Stack>
                </Stack>
              </form>
            ) : null}
          </>
        ) : null}
      </Stack>
    </SeccionLegajo>
  );
}
