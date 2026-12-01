import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { ConfirmDialog, FileField } from "@sisoc/ui/ds";
import { mensajeDeError } from "@sisoc/api";
import { api } from "../api";
import { FORMATOS_DOCUMENTO, MAX_ARCHIVO_BYTES } from "./detalle/formato";

export type MotivoElegido = {
  texto_libre: string;
  observaciones_ids: number[];
  documentacion_complementaria: File[];
};

const MAX_ADJUNTOS = 5;

/**
 * Pedir subsanación o rechazar un legajo (modulo-celiaquia.md, "Diálogos").
 *
 * Lleva solo las observaciones que se eligen acá, más el detalle: el back arma
 * el motivo con eso y no con todo el historial. Las que todavía no se le
 * comunicaron a la provincia vienen marcadas. Hasta 5 adjuntos de 10 MB.
 *
 * El padre lo monta con una `key` por apertura, así cada vez arranca de cero.
 */
export function MotivoRevision({
  legajoId,
  accion,
  onCancelar,
  onConfirmar,
  cargando = false,
}: {
  legajoId: number;
  accion: "SUBSANAR" | "RECHAZAR" | null;
  onCancelar: () => void;
  onConfirmar: (motivo: MotivoElegido) => void;
  cargando?: boolean;
}) {
  const abierto = accion !== null;
  const rechazo = accion === "RECHAZAR";
  const [textoLibre, setTextoLibre] = useState("");
  // `null` hasta que se toca algo: mientras tanto valen las pendientes.
  const [tocadas, setTocadas] = useState<number[] | null>(null);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [detalleTocado, setDetalleTocado] = useState(false);

  const opciones = useQuery({
    queryKey: ["legajo", legajoId, "motivo-preview"],
    queryFn: () => api.legajos.motivoPreview(legajoId),
    enabled: abierto,
  });

  const elegidas = tocadas ?? (opciones.data?.opciones ?? []).filter((o) => o.pendiente).map((o) => o.id);

  const alternar = (id: number) =>
    setTocadas(elegidas.includes(id) ? elegidas.filter((x) => x !== id) : [...elegidas, id]);

  // Sin observaciones ni detalle no hay nada que comunicar: el back lo rechaza.
  const vacio = elegidas.length === 0 && !textoLibre.trim();
  // The rule shows as help from the start; it turns into an error only once the
  // person interacted (nucleo-componentes: FormHelperText).
  const mostrarError = vacio && !opciones.isLoading && (detalleTocado || tocadas !== null);

  return (
    <ConfirmDialog
      open={abierto}
      title={rechazo ? `Rechazar el legajo ${legajoId}` : `Pedir subsanación del legajo ${legajoId}`}
      body={
        rechazo
          ? "Elegí las observaciones que explican el rechazo. La provincia las va a ver."
          : "Elegí qué observaciones ve la provincia: las nuevas vienen marcadas y las ya comunicadas, no. El legajo sale del cupo hasta que se apruebe."
      }
      confirmLabel={rechazo ? "Rechazar legajo" : "Pedir subsanación"}
      destructive={rechazo}
      loading={cargando}
      confirmDisabled={vacio || opciones.isLoading}
      onClose={onCancelar}
      onConfirm={() =>
        onConfirmar({
          texto_libre: textoLibre,
          observaciones_ids: elegidas,
          documentacion_complementaria: archivos,
        })
      }
    >
      <Stack spacing={2} sx={{ mt: 2 }}>
        {opciones.isError ? <Alert severity="error">{mensajeDeError(opciones.error)}</Alert> : null}
        {opciones.data && opciones.data.opciones.length > 0 ? (
          <Stack component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
            <Typography component="legend" variant="overline" color="text.primary">
              Observaciones
            </Typography>
            {opciones.data.opciones.map((o) => (
              <FormControlLabel
                key={o.id}
                control={<Checkbox checked={elegidas.includes(o.id)} onChange={() => alternar(o.id)} />}
                label={o.etiqueta}
              />
            ))}
          </Stack>
        ) : null}
        <TextField
          label="Detalle"
          multiline
          minRows={3}
          fullWidth
          value={textoLibre}
          onChange={(e) => setTextoLibre(e.target.value)}
          onBlur={() => setDetalleTocado(true)}
          error={mostrarError}
          helperText="Obligatorio si no marcaste ninguna observación"
        />
        <Stack spacing={1.5}>
          <Typography variant="overline" color="text.primary">
            Adjuntos
          </Typography>
          {archivos.map((archivo, i) => (
            <FileField
              key={`${archivo.name}-${i}`}
              label={`Adjunto ${i + 1}`}
              value={archivo}
              onChange={(nuevo) =>
                setArchivos((previos) =>
                  nuevo ? previos.map((x, j) => (j === i ? nuevo : x)) : previos.filter((_, j) => j !== i),
                )
              }
              accept={FORMATOS_DOCUMENTO}
              maxSizeBytes={MAX_ARCHIVO_BYTES}
            />
          ))}
          {archivos.length < MAX_ADJUNTOS ? (
            <FileField
              // Cambiar la key limpia el campo después de cada archivo agregado.
              key={`nuevo-${archivos.length}`}
              label="Agregar adjunto"
              value={null}
              onChange={(nuevo) => {
                if (nuevo) setArchivos((previos) => [...previos, nuevo]);
              }}
              accept={FORMATOS_DOCUMENTO}
              maxSizeBytes={MAX_ARCHIVO_BYTES}
              helperText="Opcional. Hasta 5 archivos de 10 MB"
            />
          ) : null}
        </Stack>
      </Stack>
    </ConfirmDialog>
  );
}
