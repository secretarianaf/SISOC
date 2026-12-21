import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import AddIcon from "@mui/icons-material/Add";
import { FileField, SectionHeader, useNotify } from "@sisoc/ui/ds";
import { mensajeDeError, type SubsanacionObservacion } from "@sisoc/api";
import { api } from "../api";
import { FORMATOS_DOCUMENTO, MAX_ARCHIVO_BYTES } from "./detalle/formato";

const MAX_DESCRIPCION = 255;

type Respuesta = { key: number; archivo: File | null; observacionId: string; descripcion: string };

/** Fallo de una subida, con lo que ya había quedado guardado. */
class SubidaFallida extends Error {
  constructor(
    readonly subidos: string[],
    readonly fallido: string,
    readonly pendientes: string[],
    readonly causa: unknown,
  ) {
    super(mensajeDeError(causa));
  }
}

const nombreDe = (r: Respuesta) => r.archivo?.name ?? "archivo";

/** Plain-language account of what was stored and what was not. */
function textoDeFallo({ subidos, fallido, pendientes, message }: SubidaFallida) {
  const partes = [
    subidos.length > 0 ? `Ya se subió: ${subidos.join(", ")}.` : "",
    `No se pudo subir: ${fallido} (${message}).`,
    pendientes.length > 0 ? `Falta subir: ${pendientes.join(", ")}.` : "",
    "Tocá Confirmar subsanación para reintentar: solo se vuelve a subir lo que falta.",
  ];
  return partes.filter(Boolean).join(" ");
}

const MAX_ETIQUETA = 70;

/** "RENAPER: detalle…": el organismo y el comienzo del detalle, sin desbordar el desplegable. */
function etiquetaDe(o: SubsanacionObservacion) {
  const detalle = (o.detalle ?? "").trim();
  if (!detalle) return o.tipo_display;
  const corto = detalle.length > MAX_ETIQUETA ? `${detalle.slice(0, MAX_ETIQUETA - 1).trimEnd()}…` : detalle;
  return `${o.tipo_display}: ${corto}`;
}

const respuestaVacia = (key: number): Respuesta => ({ key, archivo: null, observacionId: "", descripcion: "" });

/**
 * Respuesta de la provincia a una subsanación (N14).
 *
 * Un solo camino para todas las observaciones, también las de identidad:
 * archivos apilables, cada uno con "Responde a" y una descripción de hasta 255
 * caracteres. Confirmar la subsanación exige al menos un archivo: sube cada
 * respuesta y después pasa el legajo a revisión técnica.
 *
 * Las respuestas se suben de a una. Las que ya quedaron guardadas se recuerdan
 * (por clave de fila) y un reintento no las vuelve a subir; el formulario no se
 * borra al fallar. La subsanación se confirma una sola vez, con todo subido.
 *
 * Solo aparece cuando el legajo está en SUBSANAR (lo exige el back).
 */
export function RespuestaSubsanacion({
  legajoId,
  expedienteId,
  observaciones = [],
  deshabilitado = false,
  onCancelar,
  onConfirmada,
}: {
  legajoId: number;
  expedienteId: number;
  /** Observaciones de la subsanación activa: las opciones de "Responde a". */
  observaciones?: SubsanacionObservacion[];
  deshabilitado?: boolean;
  /** "Cancelar" del pie de la página: vuelve sin confirmar. */
  onCancelar?: () => void;
  /** Se llama cuando la subsanación quedó confirmada. */
  onConfirmada?: () => void;
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [respuestas, setRespuestas] = useState<Respuesta[]>([respuestaVacia(0)]);
  const [siguiente, setSiguiente] = useState(1);
  const [error, setError] = useState("");
  // Filas ya subidas: se salta en el reintento. Ref para leerlo dentro del bucle sin esperar un render.
  const subidas = useRef(new Set<number>());

  const actualizar = (key: number, cambios: Partial<Respuesta>) => {
    // Otro archivo en una fila ya subida es una respuesta nueva: hay que subirla.
    if (cambios.archivo !== undefined) subidas.current.delete(key);
    setRespuestas((previas) => previas.map((r) => (r.key === key ? { ...r, ...cambios } : r)));
  };

  const conArchivo = respuestas.filter((r) => r.archivo);

  const confirmar = useMutation({
    mutationFn: async () => {
      for (const [i, r] of conArchivo.entries()) {
        if (subidas.current.has(r.key)) continue;
        try {
          await api.legajos.responderSubsanacion(legajoId, [r.archivo as File], {
            descripcion: r.descripcion.trim() || undefined,
            observacion_id: r.observacionId ? Number(r.observacionId) : undefined,
          });
        } catch (e) {
          throw new SubidaFallida(
            conArchivo.filter((x) => subidas.current.has(x.key)).map(nombreDe),
            nombreDe(r),
            conArchivo.slice(i + 1).filter((x) => !subidas.current.has(x.key)).map(nombreDe),
            e,
          );
        }
        subidas.current.add(r.key);
      }
      await api.legajos.confirmarSubsanacion(legajoId);
    },
    onSuccess: () => {
      setError("");
      notify(`Subsanación del legajo ${legajoId} confirmada`);
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
      onConfirmada?.();
    },
    onError: (e) => setError(e instanceof SubidaFallida ? textoDeFallo(e) : mensajeDeError(e)),
  });

  const bloqueado = deshabilitado || confirmar.isPending;

  return (
    <>
      <Card component="section" aria-label="Tu respuesta">
        <CardContent>
          <Stack spacing={2}>
            <SectionHeader
              title="Tu respuesta"
              subtitle="Sumá uno o más archivos e indicá a qué observación responde cada uno."
            />
            {error ? (
              <Alert severity="error" onClose={() => setError("")}>
                {error}
              </Alert>
            ) : null}

            {respuestas.map((r) => (
              <Paper key={r.key} variant="outlined" sx={{ p: 2 }}>
                <Stack spacing={2}>
                  <FileField
                    label="Archivo de respuesta"
                    value={r.archivo}
                    onChange={(archivo) => actualizar(r.key, { archivo })}
                    accept={FORMATOS_DOCUMENTO}
                    maxSizeBytes={MAX_ARCHIVO_BYTES}
                    helperText="PDF, JPG o PNG, hasta 10 MB"
                    disabled={bloqueado}
                  />
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                    <TextField
                      select
                      label="Responde a"
                      value={r.observacionId}
                      onChange={(e) => actualizar(r.key, { observacionId: e.target.value })}
                      disabled={bloqueado}
                      sx={{ minWidth: { md: 240 } }}
                      slotProps={{
                        select: {
                          // Same as ComentariosTecnicos: the menu keeps the field's
                          // width and long observations wrap instead of overflowing.
                          MenuProps: { slotProps: { paper: { sx: { width: 0 } } } },
                        },
                      }}
                    >
                      <MenuItem value="">Todas las observaciones</MenuItem>
                      {observaciones.map((o) => (
                        <MenuItem key={o.id} value={String(o.id)} sx={{ whiteSpace: "normal" }}>
                          {etiquetaDe(o)}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      label="Descripción"
                      value={r.descripcion}
                      onChange={(e) => actualizar(r.key, { descripcion: e.target.value })}
                      disabled={bloqueado}
                      fullWidth
                      slotProps={{ htmlInput: { maxLength: MAX_DESCRIPCION } }}
                      helperText={`Hasta ${MAX_DESCRIPCION} caracteres`}
                    />
                  </Stack>
                </Stack>
              </Paper>
            ))}

            <Stack direction="row" sx={{ justifyContent: "flex-start" }}>
              <Button
                variant="text"
                startIcon={<AddIcon />}
                disabled={bloqueado}
                onClick={() => {
                  setRespuestas((previas) => [...previas, respuestaVacia(siguiente)]);
                  setSiguiente((n) => n + 1);
                }}
              >
                Agregar archivo
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {/* Pie de la página, fuera de la tarjeta (Figma). */}
      <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
        {onCancelar ? (
          <Button variant="text" onClick={onCancelar} disabled={bloqueado}>
            Cancelar
          </Button>
        ) : null}
        <Button
          variant="contained"
          disabled={deshabilitado || conArchivo.length === 0}
          loading={confirmar.isPending}
          onClick={() => confirmar.mutate()}
        >
          Confirmar subsanación
        </Button>
      </Stack>
    </>
  );
}
