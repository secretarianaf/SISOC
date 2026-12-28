import { useEffect, useState } from "react";
import { Box, Button, Link, Stack, Typography } from "@mui/material";
import { internal } from "../transport";
import { formatDate, getNative } from "./native";
import { AutoGrid, Callout, ToneChip } from "./ui";
import type { Archivo, Legajo, Subsanacion } from "./types";

export type LegajoDialog = "rechazar" | "subsanar" | "corregir" | "archivo" | "respuesta" | "renaper-respuesta" | "renaper" | "editar" | "comentario";
export type LegajoHandlers = {
  open: (kind: LegajoDialog, legajo: Legajo, campo?: string) => void;
  aprobar: (legajo: Legajo) => void;
  confirmarSubsanacion: (legajo: Legajo) => void;
  disabled: boolean;
};

type Comentario = {
  usuario?: string; fecha?: string; texto?: string; archivo_url?: string; tiene_archivo?: boolean;
  es_provincia?: boolean; es_interno?: boolean; publicado_en?: string;
  es_comentario_tecnico?: boolean; tipo_documento_display?: string; tiene_observaciones?: boolean;
};

/** Stored-file URLs: same-origin paths, or http(s) when media lives in remote storage. */
export function safeHref(url: string | null) {
  if (url && /^https?:\/\//i.test(url)) return url;
  try { return url ? internal(url) : undefined; } catch { return undefined; }
}

function FileLink({ archivo }: { archivo: Archivo }) {
  return <li><Link href={safeHref(archivo.url)} target="_blank" rel="noopener noreferrer">{archivo.nombre}</Link>
    {" "}<ToneChip label={archivo.origen} />{archivo.observacion && <ToneChip label={archivo.observacion} />}
    {archivo.descripcion && ` — ${archivo.descripcion}`} <Typography variant="caption" color="text.secondary">({formatDate(archivo.creado_en, true)}{archivo.usuario && ` · ${archivo.usuario}`})</Typography></li>;
}

function SubsanacionItem({ sub }: { sub: Subsanacion }) {
  return <Box component="li" sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1, my: 0.5 }}>
    <strong>#{sub.id}</strong> <ToneChip label={sub.estado_display} />
    <Typography variant="caption" color="text.secondary" component="div">Solicitada{sub.solicitada_por && ` por ${sub.solicitada_por}`}{sub.solicitada_en && ` el ${formatDate(sub.solicitada_en, true)}`}</Typography>
    {sub.respondida_en && <Typography variant="caption" color="text.secondary" component="div">Respondida{sub.respondida_por && ` por ${sub.respondida_por}`} el {formatDate(sub.respondida_en, true)}</Typography>}
    <ul>{sub.observaciones.map((obs) => <li key={obs.id}><strong>{obs.tipo}</strong>{obs.detalle && `: ${obs.detalle}`}</li>)}</ul>
    {sub.archivos.length > 0 && <ul>{sub.archivos.map((archivo) => <FileLink key={archivo.id} archivo={archivo} />)}</ul>}
  </Box>;
}

function Comentarios({ legajo, onAdd, disabled }: { legajo: Legajo; onAdd?: () => void; disabled: boolean }) {
  const [items, setItems] = useState<Comentario[] | null>(null);
  const [error, setError] = useState("");
  // `legajo` is a new object after each projection reload, so a saved comment
  // refreshes the list even though its URL does not change (#2814).
  useEffect(() => {
    let vigente = true;
    getNative(legajo.actions.comentarios)
      .then((data) => { if (vigente) { setItems((data.comentarios as Comentario[]) ?? []); setError(""); } })
      .catch(() => { if (vigente) setError("No se pudieron cargar los comentarios."); });
    return () => { vigente = false; };
  }, [legajo]);
  return <section aria-label={`Comentarios técnicos de ${legajo.nombre} ${legajo.apellido}`}>
    <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, alignItems: "center", justifyContent: "space-between" }}>
      <Typography variant="subtitle1" component="h4">Comentarios Técnicos</Typography>
      {onAdd && <Button type="button" variant="outlined" size="small" onClick={onAdd} disabled={disabled}>Agregar</Button>}
    </Stack>
    {error ? <Typography role="alert" color="error">{error}</Typography> : items === null ? <p role="status">Cargando comentarios...</p> : items.length === 0 ? <p>Sin comentarios técnicos</p>
      : <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>{items.map((c, index) => <Box component="li" key={index}
        sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1, my: 0.5, ...(c.es_interno ? { bgcolor: "action.selected" } : {}) }}>
        <Typography variant="caption" color="text.secondary">{c.usuario} <ToneChip label={c.es_provincia ? "Provincia" : "Técnico"} />
          {c.es_interno ? <ToneChip label="Interno" /> : c.publicado_en ? <ToneChip label="Publicado" title={`Publicado a la provincia el ${c.publicado_en}`} /> : null}
          {c.es_comentario_tecnico && <> <ToneChip label={c.tipo_documento_display} /> <ToneChip label={c.tiene_observaciones ? "Con observaciones" : "Sin observaciones"} /></>}
          {" "}· {c.fecha}</Typography>
        {!(c.es_comentario_tecnico && c.tiene_observaciones === false) && <p>{c.texto}</p>}
        {c.tiene_archivo && <Link href={safeHref(c.archivo_url ?? null)} target="_blank" rel="noopener noreferrer">Ver archivo</Link>}
      </Box>)}</Box>}
  </section>;
}

/** Expanded legajo detail: same three columns and actions as the native collapse row. */
export function LegajoDetalle({ legajo, isProvincial, handlers }: { legajo: Legajo; isProvincial: boolean; handlers: LegajoHandlers }) {
  const { actions } = legajo;
  const activa = legajo.subsanacion_activa;
  const { open, disabled } = handlers;
  const hasRenaperResponse = Boolean(legajo.renaper.respuesta_label);
  return <Box sx={{ bgcolor: "action.hover", p: 1.5, borderRadius: 1 }}>
    <AutoGrid min={260}>
      <section>
        <Typography variant="subtitle1" component="h4">{legajo.nombre} {legajo.apellido}</Typography>
        <Typography variant="caption" component="p" color="text.secondary">CUIL: {legajo.documento}</Typography>
        <p>Estado: <ToneChip label={legajo.estado} estado={legajo.estado} /></p>
      </section>
      <section>
        {legajo.observacion.texto ? <><Typography variant="caption" component="p" color="text.secondary">{legajo.observacion.titulo || "Observación técnica"}:</Typography><Callout><Box component="ul" sx={{ m: 0, pl: 2.5 }}>{legajo.observacion.items.map((item, i) => <li key={i}>{item}</li>)}</Box></Callout></>
          : <><Typography variant="caption" component="p" color="text.secondary">{isProvincial ? "Observación (subsanación):" : "Comentario enviado a provincia:"}</Typography><p>-</p></>}
      </section>
      <section>
        <p><ToneChip label={legajo.es_doble_rol ? "Beneficiario y Responsable" : legajo.tipo_legajo} /> <Typography variant="caption" color="text.secondary">Archivos requeridos</Typography></p>
        {legajo.archivos.map((archivo) => <Box key={archivo.campo} sx={{ mb: 1.5 }}>
          <strong>{archivo.label}</strong>
          {archivo.url ? <Typography color="success.main">Archivo cargado <Link href={safeHref(archivo.url)} target="_blank" rel="noopener noreferrer">Ver</Link></Typography> : <Typography color="warning.main">Pendiente de carga</Typography>}
          {actions.subir_archivo && <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => open("archivo", legajo, archivo.campo)} aria-label={`${archivo.url ? "Editar" : "Subir"} ${archivo.label} de ${legajo.nombre} ${legajo.apellido}`}>{archivo.url ? "Editar" : "Subir"}</Button>}
        </Box>)}
        {activa && <Callout tone="warning" label={`Subsanación técnica #${activa.id}`}>
          <strong>Subsanación técnica #{activa.id}</strong>
          <Typography variant="caption" component="p" color="text.secondary">{activa.solicitada_por && `Por ${activa.solicitada_por}`}{activa.solicitada_en && ` el ${formatDate(activa.solicitada_en, true)}`}</Typography>
          <ul>{activa.observaciones.map((obs) => <li key={obs.id}><strong>{obs.tipo}</strong>{obs.detalle && `: ${obs.detalle}`}</li>)}</ul>
          {activa.archivos_de_nacion.length > 0 && <><strong>Documentación complementaria</strong><Typography variant="caption" component="p" color="text.secondary">Adjuntada por Nación junto con la solicitud, como complemento de las observaciones.</Typography><ul>{activa.archivos_de_nacion.map((a) => <FileLink key={a.id} archivo={a} />)}</ul></>}
          <strong>Archivos corregidos (evidencia nueva)</strong>
          <Typography variant="caption" component="p" color="text.secondary">Los documentos originales se conservan; los corregidos se agregan sin reemplazarlos.</Typography>
          {activa.archivos_de_provincia.length ? <ul>{activa.archivos_de_provincia.map((a) => <FileLink key={a.id} archivo={a} />)}</ul> : <Typography variant="caption" component="p" color="text.secondary">Sin archivos de respuesta todavía.</Typography>}
          <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
            {actions.responder_subsanacion && <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => open("respuesta", legajo)}>Adjuntar archivos de subsanación</Button>}
            {actions.confirmar_subsanacion && <Button type="button" variant="contained" size="small" disabled={disabled} onClick={() => handlers.confirmarSubsanacion(legajo)}>Confirmar subsanación</Button>}
          </Stack>
        </Callout>}
        {legajo.subsanaciones_historial.length > 0 && <details><summary>Historial de subsanaciones</summary><Box component="ul" sx={{ listStyle: "none", p: 0 }}>{legajo.subsanaciones_historial.map((sub) => <SubsanacionItem key={sub.id} sub={sub} />)}</Box></details>}
        {legajo.es_responsable && <div><Typography variant="caption" color="text.secondary">Hijos a cargo en este expediente</Typography><p>{legajo.hijos_a_cargo.length ? legajo.hijos_a_cargo.map((h) => <ToneChip key={h.id} label={`${h.apellido}, ${h.nombre} (${h.documento})`} />) : <Typography variant="caption" color="text.secondary">No se registraron hijos en este expediente.</Typography>}</p></div>}
        {legajo.comentarios_visibles && <Comentarios legajo={legajo} disabled={disabled} onAdd={actions.agregar_comentario ? () => open("comentario", legajo) : undefined} />}
        {(hasRenaperResponse || legajo.renaper.pendiente) && <Callout tone="warning" label="Subsanación RENAPER">
          <strong>Subsanación RENAPER</strong>
          {legajo.renaper.motivo && <p>{legajo.renaper.motivo}</p>}
          {hasRenaperResponse && <Typography variant="caption" component="p" color="text.secondary">{legajo.renaper.respuesta_label}</Typography>}
          {legajo.renaper.pendiente && <Typography variant="caption" component="p" color="text.secondary">Pendiente de respuesta</Typography>}
          {legajo.renaper.comentario && <p><strong>Comentario:</strong> {legajo.renaper.comentario}</p>}
          {legajo.renaper.archivo_url && <Link href={safeHref(legajo.renaper.archivo_url)} target="_blank" rel="noopener noreferrer">Ver archivo</Link>}
          {actions.responder_renaper && <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => open("renaper-respuesta", legajo)}>{hasRenaperResponse ? "Editar respuesta RENAPER" : "Responder RENAPER"}</Button>}
        </Callout>}
      </section>
    </AutoGrid>
    {(actions.revisar || actions.corregir_evaluacion) && <Stack direction="row" useFlexGap role="toolbar" aria-label={`Acciones del legajo ${legajo.nombre} ${legajo.apellido}`} sx={{ flexWrap: "wrap", gap: 1, justifyContent: "flex-end", mt: 1 }}>
      {actions.validar_renaper && <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => open("renaper", legajo)}>Validar Renaper</Button>}
      {actions.revisar && <>
        <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => handlers.aprobar(legajo)}>Aprobar</Button>
        <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => open("subsanar", legajo)}>Subsanar</Button>
        <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => open("rechazar", legajo)}>Rechazar</Button>
      </>}
      {actions.corregir_evaluacion && <Button type="button" variant="outlined" size="small" disabled={disabled} onClick={() => open("corregir", legajo)} title="Corregir resultado de la evaluación final">Corregir evaluación</Button>}
    </Stack>}
  </Box>;
}
