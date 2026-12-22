import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import { ConfirmDialog, NoticeItem, useNotify } from "@sisoc/ui/ds";
import { formatearFechaHora } from "@sisoc/ui";
import { mensajeDeError } from "@sisoc/api";
import { api } from "../../api";
import { SeccionLegajo } from "./SeccionLegajo";

// Respaldo si el catálogo del servidor no carga: permite al menos redactar con "Otros".
const TIPOS_DOCUMENTO = [
  { valor: "RENAPER", etiqueta: "RENAPER" },
  { valor: "ANSES", etiqueta: "ANSES" },
  { valor: "CONDICION_DIAGNOSTICA", etiqueta: "Condición diagnóstica" },
];

const CODIGO_OTROS = "OTROS";

/**
 * Alta de un comentario técnico. Nace interno (solo Nación lo ve): el back lo publica a la
 * provincia al pedir una subsanación o rechazar. Con observaciones se elige una respuesta
 * precargada del catálogo del tipo de documento; "Otros" habilita la redacción libre.
 */
function NuevoComentario({ legajoId, abierto, onCerrar }: { legajoId: number; abierto: boolean; onCerrar: () => void }) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [tipo, setTipo] = useState("");
  const [conObservaciones, setConObservaciones] = useState("NO");
  const [codigo, setCodigo] = useState("");
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");

  const catalogo = useQuery({
    queryKey: ["legajos", "comentarios-tecnicos", "catalogo"],
    queryFn: () => api.legajos.catalogoComentariosTecnicos(),
    staleTime: Infinity,
    retry: false,
    enabled: abierto,
  });
  const tipos = catalogo.data?.length
    ? catalogo.data.map((t) => ({ valor: t.tipo, etiqueta: t.etiqueta }))
    : TIPOS_DOCUMENTO;
  const observaciones = catalogo.data?.find((t) => t.tipo === tipo)?.observaciones ?? [];
  // Sin catálogo (falló la carga) solo se puede redactar: equivale a elegir "Otros".
  const esLibre = catalogo.data ? !!observaciones.find((o) => o.codigo === codigo)?.libre : true;
  const codigoEnviado = catalogo.data ? codigo : CODIGO_OTROS;
  const faltaRespuesta = conObservaciones === "SI" && (!codigoEnviado || (esLibre && !texto.trim()));

  const crear = useMutation({
    mutationFn: () =>
      api.legajos.crearComentarioTecnico(legajoId, {
        tipo_documento: tipo,
        tiene_observaciones: conObservaciones,
        ...(conObservaciones === "SI"
          ? { observacion_codigo: codigoEnviado, ...(esLibre ? { observacion_libre: texto.trim() } : {}) }
          : {}),
      }),
    onSuccess: () => {
      notify("Comentario agregado");
      queryClient.invalidateQueries({ queryKey: ["legajo", legajoId, "comentarios"] });
      cerrar();
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  const cerrar = () => {
    setTipo("");
    setConObservaciones("NO");
    setCodigo("");
    setTexto("");
    setError("");
    onCerrar();
  };

  return (
    <ConfirmDialog
      open={abierto}
      title="Agregar comentario técnico"
      body="El comentario queda interno: solo lo ve Nación. Se publica a la provincia al pedir una subsanación o rechazar."
      confirmLabel="Agregar comentario"
      loading={crear.isPending}
      confirmDisabled={!tipo || faltaRespuesta}
      onClose={cerrar}
      onConfirm={() => crear.mutate()}
    >
      <Stack spacing={2} sx={{ mt: 2 }}>
        <TextField
          select
          label="Tipo de documento"
          required
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value);
            setCodigo("");
          }}
        >
          {tipos.map((t) => (
            <MenuItem key={t.valor} value={t.valor}>
              {t.etiqueta}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="¿Tiene observaciones?"
          value={conObservaciones}
          onChange={(e) => setConObservaciones(e.target.value)}
        >
          <MenuItem value="NO">No</MenuItem>
          <MenuItem value="SI">Sí</MenuItem>
        </TextField>
        {conObservaciones === "SI" && catalogo.data ? (
          <TextField
            select
            label="Respuesta precargada"
            required
            value={codigo}
            disabled={!tipo}
            helperText={tipo ? undefined : "Elegí primero el tipo de documento."}
            onChange={(e) => setCodigo(e.target.value)}
            slotProps={{
              select: {
                // El menu ya tiene min-width = ancho del campo: con width 0 no
                // crece con el texto y las respuestas largas bajan de linea.
                MenuProps: { slotProps: { paper: { sx: { width: 0 } } } },
              },
            }}
          >
            {observaciones.map((o) => (
              <MenuItem key={o.codigo} value={o.codigo} sx={{ whiteSpace: "normal" }}>
                {o.libre ? "Otros" : o.texto}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
        {conObservaciones === "SI" && esLibre ? (
          <TextField
            label="Observación"
            required
            multiline
            minRows={2}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        ) : null}
        {error ? (
          <Typography variant="body2" color="error" role="alert">
            {error}
          </Typography>
        ) : null}
      </Stack>
    </ConfirmDialog>
  );
}

/** Comentarios técnicos del legajo: solo Nación los ve (el back responde 403 a la provincia). */
export function ComentariosTecnicos({ legajoId, puedeComentar }: { legajoId: number; puedeComentar: boolean }) {
  const [agregando, setAgregando] = useState(false);
  const comentarios = useQuery({
    queryKey: ["legajo", legajoId, "comentarios"],
    queryFn: () => api.legajos.comentarios(legajoId),
    retry: false,
  });
  const lista = comentarios.data ?? [];

  return (
    <SeccionLegajo
      titulo="Comentarios técnicos"
      subtitulo="Los internos solo los ve Nación. Se publican a la provincia al pedir una subsanación o rechazar."
    >
      {lista.length === 0 && !comentarios.isPending ? (
        <Typography variant="body2" color="text.secondary">
          Todavía no hay comentarios técnicos.
        </Typography>
      ) : null}
      {lista.map((c) => (
        <NoticeItem
          key={c.id}
          title={c.tipo_documento_display || "Comentario"}
          description={c.comentario}
          chip={c.es_interno ? { label: "Interno", color: "neutral" } : { label: "Publicado", color: "info" }}
          meta={`${c.usuario?.nombre ?? "—"} · ${formatearFechaHora(c.fecha_creacion)}`}
        />
      ))}
      {puedeComentar ? (
        <>
          <Button variant="text" startIcon={<AddIcon />} sx={{ mt: 1 }} onClick={() => setAgregando(true)}>
            Agregar comentario
          </Button>
          <NuevoComentario legajoId={legajoId} abierto={agregando} onCerrar={() => setAgregando(false)} />
        </>
      ) : null}
    </SeccionLegajo>
  );
}
