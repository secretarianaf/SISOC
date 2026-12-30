import { useState } from "react";
import type { ReactNode } from "react";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import FileCopyOutlinedIcon from "@mui/icons-material/FileCopyOutlined";
import { Accordion, AccordionDetails, AccordionSummary, Box, Button, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import type { TextFieldProps } from "@mui/material";
import TextField from "@mui/material/TextField";
import { FileField } from "@sisoc/ui/ds";
import { cursosApi, mensajeDeError } from "@sisoc/api";
import type { ArchivoCurso, ClaseAdjunto } from "@sisoc/api";

export function Texto({ max = 200, ...props }: TextFieldProps & { max?: number }) {
  return <TextField fullWidth {...props} slotProps={{ htmlInput: { maxLength: max } }} />;
}

export function Archivo({
  cursoId, clase, value, label, disabled, onChange, onLoading, helperText,
}: {
  cursoId: number;
  clase: ClaseAdjunto;
  value: ArchivoCurso | null;
  label: string;
  disabled: boolean;
  helperText?: string;
  onChange: (ref: ArchivoCurso | null) => void;
  onLoading: (cargando: boolean) => void;
}) {
  const [error, setError] = useState<string>();
  const imagen = clase === "portada";
  async function actualizar(archivo: File | null) {
    setError(undefined);
    if (!archivo) {
      onChange(null);
      return;
    }
    onLoading(true);
    try {
      onChange(await cursosApi.subir(cursoId, clase, archivo));
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      onLoading(false);
    }
  }
  return <FileField
    label={label}
    value={null} savedName={value?.nombre} disabled={disabled}
    onChange={(archivo) => void actualizar(archivo)}
    accept={imagen ? "image/jpeg,image/png,.jpg,.jpeg,.png" : "application/pdf,.pdf"}
    maxSizeBytes={5 * 1024 * 1024} error={error}
    helperText={helperText ?? (imagen ? "JPG o PNG, hasta 5 MB." : "PDF de hasta 5 MB.")}
  />;
}

type Fila = { id: string };

export function ListaOrdenable<T extends Fila>({
  filas, onChange, nombre, agregar, etiqueta, render, resumir, duplicar, editar,
  limite, abierta, setAbierta, observados = [], observacion,
}: {
  filas: T[];
  onChange: (items: T[]) => void;
  nombre: string;
  agregar: () => T;
  etiqueta: (fila: T, indice: number) => string;
  render: (fila: T, indice: number, actualizar: (fila: T) => void) => ReactNode;
  resumir?: (fila: T, indice: number) => ReactNode;
  duplicar?: boolean;
  editar?: boolean;
  limite: number;
  abierta?: string | false;
  setAbierta?: (id: string | false) => void;
  observados?: string[];
  observacion?: (fila: T) => ReactNode;
}) {
  const [expandida, setExpandida] = useState<string | false>(false);
  const [arrastrada, setArrastrada] = useState<string>();
  const [anuncio, setAnuncio] = useState("");
  const actual = abierta ?? expandida;
  const expandir = setAbierta ?? setExpandida;
  const mover = (id: string, posicion: number) => {
    const anterior = filas.findIndex((fila) => fila.id === id);
    if (anterior < 0 || posicion < 0 || posicion >= filas.length || anterior === posicion) return;
    const orden = [...filas];
    const [fila] = orden.splice(anterior, 1);
    orden.splice(posicion, 0, fila);
    onChange(orden);
    setAnuncio(`${etiqueta(fila, anterior)} movido a la posición ${posicion + 1}.`);
  };
  return (
    <Stack spacing={1.5}>
      <Box role="status" sx={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>{anuncio}</Box>
      {filas.map((fila, indice) => {
        const titulo = etiqueta(fila, indice);
        const controles = (
          <Stack direction="row" sx={{ alignItems: "center", flexShrink: 0 }}>
            {editar && <Tooltip title="Editar"><IconButton size="small" aria-label={`Editar ${titulo}`}
              onClick={() => expandir(fila.id)}><EditOutlinedIcon fontSize="small" /></IconButton></Tooltip>}
            {duplicar && <Tooltip title="Duplicar"><span><IconButton size="small" disabled={filas.length >= limite}
              aria-label={`Duplicar ${titulo}`} onClick={() => {
                const copia = { ...fila, id: crypto.randomUUID() };
                onChange([...filas.slice(0, indice + 1), copia, ...filas.slice(indice + 1)]);
                expandir(copia.id);
              }}><FileCopyOutlinedIcon fontSize="small" /></IconButton></span></Tooltip>}
            <Tooltip title="Eliminar"><IconButton size="small" aria-label={`Eliminar ${titulo}`}
              onClick={() => onChange(filas.filter((item) => item.id !== fila.id))}>
              <DeleteOutlinedIcon fontSize="small" />
            </IconButton></Tooltip>
          </Stack>
        );
        const contenido = render(fila, indice, (nueva) => onChange(filas.map((item) => item.id === fila.id ? nueva : item)));
        return (
          <Stack key={fila.id} direction="row" spacing={0.5} sx={{ alignItems: "flex-start" }}
            onDragOver={(e) => { if (arrastrada) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); if (arrastrada) mover(arrastrada, indice); setArrastrada(undefined); }}
          >
            <Tooltip title="Arrastrá o usá las flechas para reordenar">
              <IconButton
                size="small" aria-label={`Reordenar ${titulo}`} draggable
                sx={{ mt: 1, cursor: "grab" }}
                onDragStart={(e) => { e.dataTransfer.setData("text/plain", fila.id); setArrastrada(fila.id); }}
                onDragEnd={() => setArrastrada(undefined)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  mover(fila.id, indice + (e.key === "ArrowUp" ? -1 : 1));
                }}
              >
                <DragIndicatorIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            {resumir ? (
              <Paper variant="outlined" sx={{ flex: 1, minWidth: 0, borderColor: observados.includes(fila.id) ? "error.main" : actual === fila.id ? "primary.main" : "divider" }}>
                <Stack direction="row" sx={{ px: 1, alignItems: "center" }}>
                  <Accordion disableGutters elevation={0} expanded={actual === fila.id}
                    onChange={(_, expand) => expandir(expand ? fila.id : false)}
                    sx={{ flex: 1, minWidth: 0, "&::before": { display: "none" } }}>
                    <AccordionSummary expandIcon={<ExpandMoreIcon />}>{resumir(fila, indice)}</AccordionSummary>
                  </Accordion>
                  {controles}
                </Stack>
                {actual === fila.id && <AccordionDetails sx={{ p: 2 }}>{contenido}</AccordionDetails>}
                {observacion && <Box sx={{ px: 2, pb: observados.includes(fila.id) ? 2 : 0 }}>{observacion(fila)}</Box>}
              </Paper>
            ) : <Box sx={{ flex: 1, minWidth: 0 }}>{contenido}</Box>}
            {!resumir && controles}
          </Stack>
        );
      })}
      <Box>
        <Button startIcon={<AddIcon />} variant={resumir ? "outlined" : "text"} disabled={filas.length >= limite}
          onClick={() => {
            const fila = agregar();
            onChange([...filas, fila]);
            expandir(fila.id);
          }}>Agregar {nombre}</Button>
      </Box>
    </Stack>
  );
}

export function Subtitulo({ titulo, ayuda }: { titulo: string; ayuda?: string }) {
  return <Box><Typography variant="subtitle1Medium" component="h3">{titulo}</Typography>
    {ayuda && <Typography variant="body2" color="text.secondary">{ayuda}</Typography>}</Box>;
}
