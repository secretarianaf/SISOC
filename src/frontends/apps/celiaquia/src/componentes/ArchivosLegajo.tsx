import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Grid from "@mui/material/Grid";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { FileField } from "@sisoc/ui/ds";
import { mensajeDeError } from "@sisoc/api";
import type { ArchivoLegajo } from "@sisoc/api";
import { api } from "../api";
import { FORMATOS_DOCUMENTO, MAX_ARCHIVO_BYTES } from "./detalle/formato";

/** Nombre del archivo: el último tramo de la URL, o la etiqueta si no se puede leer. */
function nombreDeArchivo(url: string, alternativa: string): string {
  const ultimo = url.split("?")[0]?.split("/").filter(Boolean).pop();
  if (!ultimo) return alternativa;
  try {
    return decodeURIComponent(ultimo);
  } catch {
    return ultimo;
  }
}

/**
 * Documentación de un legajo (el contenido de la tarjeta: el título lo pone la página).
 *
 * Qué archivos pide cada legajo depende del rol (beneficiaria, responsable o
 * ambos) y lo decide el back en `legajo.archivos`: acá no se asume nada. Con
 * `soloLectura` (después del envío) los originales solo se ven.
 *
 * El expediente no se puede enviar hasta que todos los legajos tengan sus
 * archivos, así que el estado de cada slot se muestra explícito.
 */
export function ArchivosLegajo({
  legajoId,
  expedienteId,
  archivos,
  deshabilitado = false,
  soloLectura = false,
}: {
  legajoId: number;
  expedienteId: number;
  archivos: ArchivoLegajo[];
  deshabilitado?: boolean;
  soloLectura?: boolean;
}) {
  const queryClient = useQueryClient();
  const [errorSlot, setErrorSlot] = useState<{ slot: number; mensaje: string } | null>(null);

  const subir = useMutation({
    mutationFn: ({ archivo, slot }: { archivo: File; slot: number }) =>
      api.legajos.subirArchivo(legajoId, archivo, slot),
    onSuccess: () => {
      setErrorSlot(null);
      // Refresca la lista (`archivos_ok` habilita el envío) y el detalle del legajo.
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
    },
    onError: (e, { slot }) => setErrorSlot({ slot, mensaje: mensajeDeError(e) }),
  });

  if (archivos.length === 0) return null;

  return (
    <Grid container spacing={3}>
      {archivos.map((a) => (
        <Grid key={a.campo} size={{ xs: 12, md: soloLectura ? 4 : 6 }}>
          {soloLectura ? (
            <Stack>
              <Typography variant="caption" color="text.secondary">
                {a.etiqueta}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
                {a.cargado ? nombreDeArchivo(a.url, a.etiqueta) : "Sin cargar"}
              </Typography>
              {a.cargado && a.url ? (
                <Link href={a.url} target="_blank" rel="noopener" variant="caption">
                  Ver archivo
                </Link>
              ) : null}
            </Stack>
          ) : (
            <Stack spacing={0.5}>
              <FileField
                label={a.etiqueta}
                helperText="PDF, JPG o PNG."
                accept={FORMATOS_DOCUMENTO}
                maxSizeBytes={MAX_ARCHIVO_BYTES}
                value={null}
                disabled={deshabilitado || subir.isPending}
                error={errorSlot?.slot === a.slot ? errorSlot.mensaje : undefined}
                onChange={(archivo) => {
                  if (archivo) subir.mutate({ archivo, slot: a.slot });
                }}
              />
              {a.cargado && a.url ? (
                <Link href={a.url} target="_blank" rel="noopener" variant="body2">
                  Ver archivo
                </Link>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Sin cargar
                </Typography>
              )}
            </Stack>
          )}
        </Grid>
      ))}
    </Grid>
  );
}
