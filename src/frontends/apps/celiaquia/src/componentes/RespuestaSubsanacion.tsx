import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import { FileField, NoticeItem, useNotify } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import { mensajeDeError } from "@sisoc/api";
import { api } from "../api";
import { FORMATOS_DOCUMENTO, MAX_ARCHIVO_BYTES } from "./detalle/formato";

const MAX_DESCRIPCION = 255;

type Respuesta = { key: number; archivo: File | null; observacionId: string; descripcion: string };

const respuestaVacia = (key: number): Respuesta => ({ key, archivo: null, observacionId: "", descripcion: "" });

/**
 * Respuesta de la provincia a una subsanación (N14).
 *
 * Un solo camino para todas las observaciones, también las de identidad:
 * archivos apilables, cada uno con "Responde a" y una descripción de hasta 255
 * caracteres. Confirmar la subsanación exige al menos un archivo: sube cada
 * respuesta y después pasa el legajo a revisión técnica.
 *
 * Solo aparece cuando el legajo está en SUBSANAR (lo exige el back).
 */
export function RespuestaSubsanacion({
  legajoId,
  expedienteId,
  motivo,
  solicitadaEn,
  deshabilitado = false,
}: {
  legajoId: number;
  expedienteId: number;
  motivo?: string | null;
  solicitadaEn?: string | null;
  deshabilitado?: boolean;
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [respuestas, setRespuestas] = useState<Respuesta[]>([respuestaVacia(0)]);
  const [siguiente, setSiguiente] = useState(1);
  const [error, setError] = useState("");

  // Las observaciones abiertas para "Responde a". Si el servidor no las
  // entrega, la respuesta vale para todas.
  const observaciones = useQuery({
    queryKey: ["legajo", legajoId, "motivo-preview"],
    queryFn: () => api.legajos.motivoPreview(legajoId),
    retry: false,
  });

  const actualizar = (key: number, cambios: Partial<Respuesta>) =>
    setRespuestas((previas) => previas.map((r) => (r.key === key ? { ...r, ...cambios } : r)));

  const conArchivo = respuestas.filter((r) => r.archivo);

  const confirmar = useMutation({
    mutationFn: async () => {
      for (const r of conArchivo) {
        await api.legajos.responderSubsanacion(legajoId, [r.archivo as File], {
          descripcion: r.descripcion.trim() || undefined,
          observacion_id: r.observacionId ? Number(r.observacionId) : undefined,
        });
      }
      await api.legajos.confirmarSubsanacion(legajoId);
    },
    onSuccess: () => {
      setError("");
      notify(`Subsanación del legajo ${legajoId} confirmada`);
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  const bloqueado = deshabilitado || confirmar.isPending;

  return (
    <Stack spacing={2}>
      <Stack>
        <Typography variant="overline" color="text.primary">
          Observaciones publicadas
        </Typography>
        <NoticeItem
          title="Subsanación pedida"
          description={motivo || "Sin motivo registrado."}
          chip={{ label: "Publicado", color: "info" }}
          meta={solicitadaEn ? formatearFecha(solicitadaEn) : undefined}
        />
      </Stack>

      <Typography variant="overline" color="text.primary">
        Tu respuesta
      </Typography>
      {error ? (
        <Alert severity="error" onClose={() => setError("")}>
          {error}
        </Alert>
      ) : null}

      {respuestas.map((r, i) => (
        <Paper key={r.key} variant="outlined" sx={{ p: 2 }}>
          <Stack spacing={2}>
            <FileField
              label={`Archivo ${i + 1}`}
              value={r.archivo}
              onChange={(archivo) => actualizar(r.key, { archivo })}
              accept={FORMATOS_DOCUMENTO}
              maxSizeBytes={MAX_ARCHIVO_BYTES}
              helperText="PDF, JPG o PNG, hasta 10 MB"
              disabled={bloqueado}
            />
            <TextField
              select
              label="Responde a"
              value={r.observacionId}
              onChange={(e) => actualizar(r.key, { observacionId: e.target.value })}
              disabled={bloqueado}
            >
              <MenuItem value="">Todas las observaciones</MenuItem>
              {(observaciones.data?.opciones ?? []).map((o) => (
                <MenuItem key={o.id} value={String(o.id)}>
                  {o.etiqueta}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Descripción"
              multiline
              minRows={2}
              value={r.descripcion}
              onChange={(e) => actualizar(r.key, { descripcion: e.target.value })}
              disabled={bloqueado}
              slotProps={{ htmlInput: { maxLength: MAX_DESCRIPCION } }}
              helperText={`Hasta ${MAX_DESCRIPCION} caracteres · ${r.descripcion.length}/${MAX_DESCRIPCION}`}
            />
          </Stack>
        </Paper>
      ))}

      <Stack direction="row" useFlexGap spacing={1} sx={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <Button
          variant="text"
          startIcon={<AddIcon />}
          disabled={bloqueado}
          onClick={() => {
            setRespuestas((previas) => [...previas, respuestaVacia(siguiente)]);
            setSiguiente((n) => n + 1);
          }}
        >
          Agregar otro archivo
        </Button>
        <Button
          variant="contained"
          disabled={deshabilitado || conArchivo.length === 0}
          loading={confirmar.isPending}
          onClick={() => confirmar.mutate()}
        >
          Confirmar subsanación
        </Button>
      </Stack>
      {conArchivo.length === 0 ? (
        <Typography variant="caption" color="text.secondary">
          Adjuntá al menos un archivo para confirmar la subsanación.
        </Typography>
      ) : null}
    </Stack>
  );
}
