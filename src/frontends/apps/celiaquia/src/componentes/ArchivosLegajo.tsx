import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { FileField, StateChip } from "@sisoc/ui/ds";
import { mensajeDeError } from "@sisoc/api";
import type { ArchivoLegajo } from "@sisoc/api";
import { api } from "../api";
import { estadoDocumentacion } from "../dominio/estados";
import { FORMATOS_DOCUMENTO, MAX_ARCHIVO_BYTES } from "./detalle/formato";

/**
 * Documentación de un legajo.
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
      // El legajo cambia `archivos_ok`, que es lo que habilita el envío.
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId, "legajos"] });
    },
    onError: (e, { slot }) => setErrorSlot({ slot, mensaje: mensajeDeError(e) }),
  });

  if (archivos.length === 0) return null;

  const faltantes = archivos.filter((a) => !a.cargado).length;
  const estado = estadoDocumentacion(faltantes === 0);

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Typography variant="overline" color="text.primary">
          Documentación
        </Typography>
        <StateChip label={faltantes === 0 ? estado.label : `Faltan ${faltantes}`} color={estado.color} />
      </Stack>

      {archivos.map((a) => (
        <Stack
          key={a.campo}
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{ alignItems: { sm: "flex-start" } }}
        >
          {soloLectura ? (
            <Typography variant="body2" sx={{ flex: 1, minWidth: 180 }}>
              {a.etiqueta}
            </Typography>
          ) : (
            <Stack sx={{ flex: 1, minWidth: 0 }}>
              <FileField
                label={a.etiqueta}
                helperText="PDF, JPG o PNG, hasta 10 MB"
                accept={FORMATOS_DOCUMENTO}
                maxSizeBytes={MAX_ARCHIVO_BYTES}
                value={null}
                disabled={deshabilitado || subir.isPending}
                error={errorSlot?.slot === a.slot ? errorSlot.mensaje : undefined}
                onChange={(archivo) => {
                  if (archivo) subir.mutate({ archivo, slot: a.slot });
                }}
              />
            </Stack>
          )}
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: "center", minHeight: { sm: 56 }, flexShrink: 0 }}
          >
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
        </Stack>
      ))}
    </Stack>
  );
}
