/* eslint-disable react-refresh/only-export-components -- the legajo screen and its payload validator live together. */
import { useCallback, useEffect, useRef, useState } from "react";
import BlockIcon from "@mui/icons-material/Block";
import EditIcon from "@mui/icons-material/Edit";
import HomeIcon from "@mui/icons-material/Home";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { DataField, EMPTY_VALUE, PageHeader, SnackbarProvider, StateChip, useNotify, type StateChipColor } from "@sisoc/ui/ds";
import { CdfHeaderActions, client, integer, internal, messagesValid, nullableText, record, text, type CdfMessage } from "../../cdfFrame";
import { SectionAccordion } from "../SectionAccordion";
import { DarDeBajaDialog, EstadoDispositivoChip, useCambiarEstadoDispositivo } from "./estado";

/** Legajo del dispositivo on the Nuevo DS (Figma 2246:11723, #3060). Data: `/api/web/dispositivos/<id>/`. */
type Archivo = { name: string; url: string };
type Item =
  | { label: string; kind: "text"; wide: boolean; value: string }
  | { label: string; kind: "list"; wide: boolean; value: string[] }
  | { label: string; kind: "file"; wide: boolean; value: Archivo | null };
type Seccion = { titulo: string; icono: string; items: Item[] };
export type DispositivoDetailData = {
  id: number; nombre_institucion: string;
  meta: { tipo: string | null; provincia: string | null; municipio: string | null; actualizado: string | null; plazas: string | null };
  domicilio: string | null;
  estado: string; estado_display: string; fecha_baja: string | null;
  puede_dar_de_baja: boolean; motivo_baja_bloqueada: string | null; can_dar_de_baja: boolean;
  ubicacion: { status: string; label: string | null };
  urls: { dar_de_baja: string; reactivar: string; ubicacion: string | null };
  can_change: boolean; edit_url: string; show_map: boolean; mapa_query: string | null;
  detalle_secciones: Seccion[]; messages: CdfMessage[];
};

const itemValid = (i: unknown): i is Item => record(i) && text(i.label) && typeof i.wide === "boolean" && (
  (i.kind === "text" && text(i.value)) ||
  (i.kind === "list" && Array.isArray(i.value) && i.value.every(text)) ||
  (i.kind === "file" && (i.value === null || (record(i.value) && text(i.value.name) && text(i.value.url)))));

export function detailValid(v: unknown): v is DispositivoDetailData {
  if (!record(v) || !record(v.meta) || !record(v.ubicacion) || !record(v.urls)) return false;
  const m = v.meta;
  const u = v.urls;
  return integer(v.id) && text(v.nombre_institucion) && ["tipo", "provincia", "municipio", "actualizado", "plazas"].every((k) => nullableText(m[k])) &&
    nullableText(v.domicilio) && text(v.estado) && text(v.estado_display) && nullableText(v.fecha_baja) &&
    typeof v.puede_dar_de_baja === "boolean" && nullableText(v.motivo_baja_bloqueada) && typeof v.can_dar_de_baja === "boolean" &&
    text(v.ubicacion.status) && nullableText(v.ubicacion.label) &&
    internal(u.dar_de_baja) && internal(u.reactivar) && (u.ubicacion === null || internal(u.ubicacion)) &&
    typeof v.can_change === "boolean" && internal(v.edit_url) && typeof v.show_map === "boolean" &&
    nullableText(v.mapa_query) && Array.isArray(v.detalle_secciones) &&
    v.detalle_secciones.every((s) => record(s) && text(s.titulo) && text(s.icono) && Array.isArray(s.items) && s.items.every(itemValid)) &&
    messagesValid(v.messages);
}

const TITULOS = [
  "1. Identificación", "2. Características", "3. Población destinataria", "4. Modalidad de ingreso", "5. Servicios",
  "6. Registro de personas", "7. Infraestructura", "8. Articulaciones", "9. Observaciones y documentación",
];
const UBICACION_CHIP: Record<string, { label: string; color: StateChipColor }> = {
  located: { label: "Ubicado", color: "success" },
  ambiguous: { label: "Dirección ambigua", color: "warning" },
  not_found: { label: "Sin coincidencia", color: "warning" },
  unavailable: { label: "Servicio no disponible", color: "error" },
};
const SIN_PUNTO: Record<string, string> = {
  ambiguous: "Sin punto en el mapa: la dirección es ambigua",
  not_found: "Sin punto en el mapa: la dirección no tiene coincidencia",
  unavailable: "Sin punto en el mapa: el servicio no está disponible",
};
const hidden = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" } as const;
const severity = (level: CdfMessage["level"]) => (level === "warning" ? "info" : level);

function ItemValue({ item }: { item: Item }) {
  if (item.kind === "list") {
    return item.value.length
      ? <Stack direction="row" useFlexGap spacing={0.5} sx={{ flexWrap: "wrap" }}>{item.value.map((chip) => <Chip key={chip} size="small" label={chip} />)}</Stack>
      : EMPTY_VALUE;
  }
  if (item.kind === "file") {
    return item.value
      ? <Link href={item.value.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.label}: ${item.value.name} (se abre en una nueva pestaña)`}>{item.value.name}</Link>
      : EMPTY_VALUE;
  }
  return item.value === "-" ? EMPTY_VALUE : item.value;
}

function Campos({ items }: { items: Item[] }) {
  return (
    <Box component="dl" sx={{ m: 0, display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" } }}>
      {items.map((item, index) => (
        <Box key={index} sx={{ gridColumn: item.wide ? "1 / -1" : "auto", minWidth: 0 }}>
          <DataField label={item.label} value={<ItemValue item={item} />} />
        </Box>
      ))}
    </Box>
  );
}

function UbicacionMapa({ data, status }: { data: DispositivoDetailData; status: string }) {
  const sinPunto = SIN_PUNTO[status];
  const direccion = [data.domicilio, data.meta.municipio, data.meta.provincia].filter(Boolean).join(", ");
  return (
    <Box component="section" aria-labelledby="legajo-mapa-titulo" sx={{ border: 1, borderColor: "divider", borderRadius: 4, bgcolor: "background.paper", p: 3 }}>
      <Typography id="legajo-mapa-titulo" variant="h6" component="h2">Ubicación en el mapa</Typography>
      {direccion ? <Typography variant="body2" color="text.secondary">{direccion}</Typography> : null}
      {sinPunto ? (
        <Stack spacing={1} sx={{ mt: 2, height: 320, alignItems: "center", justifyContent: "center", borderRadius: 2, bgcolor: "action.hover", color: "text.secondary" }}>
          <LocationOnIcon aria-hidden="true" />
          <Typography variant="body2">{sinPunto}</Typography>
        </Stack>
      ) : (
        <Box component="iframe" title="Ubicación del dispositivo" loading="lazy" allowFullScreen
          src={`https://www.google.com/maps?q=${data.mapa_query || "Argentina"}&output=embed`}
          sx={{ mt: 2, width: "100%", height: 320, border: 0, borderRadius: 2 }} />
      )}
    </Box>
  );
}

function UbicacionAlert({ status, domicilio }: { status: string; domicilio: string | null }) {
  const lugar = domicilio ?? "La dirección";
  if (status === "ambiguous" || status === "not_found") {
    const ambigua = status === "ambiguous";
    return (
      <Alert severity="warning">
        <AlertTitle>{ambigua ? "Revisá la ubicación: la dirección es ambigua" : "Revisá la ubicación: la dirección no tiene coincidencia"}</AlertTitle>
        {lugar} {ambigua ? "coincide con más de un lugar" : "no coincide con ningún lugar"}, así que el dispositivo no aparece en el mapa. Editá la dirección o cargá la latitud y la longitud.
      </Alert>
    );
  }
  if (status === "unavailable") {
    return <Alert severity="error">No se pudo consultar la ubicación: el servicio de Georef no está disponible. Probá de nuevo más tarde.</Alert>;
  }
  return null;
}

function Legajo({ initial, endpoint }: { initial: DispositivoDetailData; endpoint: string }) {
  const notify = useNotify();
  const [data, setData] = useState(initial);
  const [live, setLive] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const { cambiar, loading } = useCambiarEstadoDispositivo();
  const lookedUp = useRef(false);

  useEffect(() => {
    initial.messages.forEach((m) => notify(m.message, { severity: severity(m.level) }));
  }, [initial.messages, notify]);

  const lookupUrl = initial.ubicacion.status === "pending" ? initial.urls.ubicacion : null;
  useEffect(() => {
    if (!lookupUrl || lookedUp.current) return;
    lookedUp.current = true;
    const controller = new AbortController();
    client.get(lookupUrl, { signal: controller.signal, validateStatus: () => true })
      .then(({ data: body, status }: { data: unknown; status?: number }) => {
        if (controller.signal.aborted) return;
        const next = record(body) && text(body.status) ? body.status : null;
        setLive(next ?? (status === 503 ? "unavailable" : null));
      })
      .catch(() => { if (!controller.signal.aborted) setLive("unavailable"); });
    return () => { controller.abort(); lookedUp.current = false; };
  }, [lookupUrl]);

  const refetch = useCallback(async () => {
    try {
      const { data: body } = await client.get(endpoint);
      if (detailValid(body)) setData(body);
    } catch {
      notify("No se pudo actualizar el legajo.", { severity: "error" });
    }
  }, [endpoint, notify]);

  const cambiarEstado = async (url: string) => {
    const result = await cambiar(url);
    if (!result) return;
    setConfirmar(false);
    notify(result.message, { severity: severity(result.level) });
    if (result.ok) await refetch();
  };

  const status = live ?? data.ubicacion.status;
  const chip = UBICACION_CHIP[status];
  const activo = data.estado === "activo";
  const { meta } = data;
  const subtitulo = [meta.tipo, meta.provincia, meta.municipio, meta.actualizado ? `actualizado el ${meta.actualizado}` : null].filter(Boolean).join(" · ");
  const motivo = data.motivo_baja_bloqueada ?? "No se puede dar de baja este dispositivo.";

  return (
    <Stack spacing={2}>
      <CdfHeaderActions>
        {data.can_change && <Button startIcon={<EditIcon />} href={data.edit_url}>Editar</Button>}
        {data.can_dar_de_baja && activo && (data.puede_dar_de_baja
          ? <Button color="error" startIcon={<BlockIcon />} onClick={() => setConfirmar(true)}>Dar de baja</Button>
          : (
            <Tooltip title={motivo}>
              <span>
                <Button color="error" startIcon={<BlockIcon />} disabled aria-describedby="legajo-baja-bloqueada">Dar de baja</Button>
                <Box component="span" id="legajo-baja-bloqueada" sx={hidden}>{motivo}</Box>
              </span>
            </Tooltip>
          ))}
      </CdfHeaderActions>
      <PageHeader
        icon={<HomeIcon />}
        title={data.nombre_institucion}
        subtitle={subtitulo || undefined}
        status={(
          <Stack direction="row" spacing={1}>
            <EstadoDispositivoChip estado={data.estado} label={data.estado_display} />
            {chip ? <StateChip label={chip.label} color={chip.color} /> : null}
          </Stack>
        )}
      />
      {activo && data.motivo_baja_bloqueada && <Alert severity="info">{data.motivo_baja_bloqueada}</Alert>}
      {!activo && (
        <Alert severity="info" action={data.can_dar_de_baja
          ? <Button color="inherit" size="small" startIcon={<PlayArrowIcon />} disabled={loading} onClick={() => void cambiarEstado(data.urls.reactivar)}>Reactivar</Button>
          : undefined}>
          {data.fecha_baja ? `Dado de baja el ${data.fecha_baja}. ` : ""}Conserva todos sus datos, pero no se puede elegir para operativos nuevos.
        </Alert>
      )}
      <UbicacionAlert status={status} domicilio={data.domicilio} />
      {data.show_map && <UbicacionMapa data={data} status={status} />}
      <Box>
        <Typography variant="h5" component="h2">Secciones del legajo</Typography>
        <Typography variant="body2" color="text.secondary">Los datos del dispositivo en 9 secciones. Tocá una para abrirla.</Typography>
      </Box>
      <Stack spacing={1.5}>
        {data.detalle_secciones.map((seccion, index) => (
          <SectionAccordion key={index} id={`legajo-seccion-${index + 1}`} title={TITULOS[index] ?? seccion.titulo} headingComponent="h3">
            <Campos items={seccion.items} />
          </SectionAccordion>
        ))}
      </Stack>
      <DarDeBajaDialog open={confirmar} nombre={data.nombre_institucion} tipo={meta.tipo} provincia={meta.provincia} municipio={meta.municipio}
        loading={loading} onConfirm={() => void cambiarEstado(data.urls.dar_de_baja)} onClose={() => setConfirmar(false)} />
    </Stack>
  );
}

export function DispositivoLegajo({ data, endpoint }: { data: DispositivoDetailData; endpoint: string }) {
  return <SnackbarProvider><Legajo initial={data} endpoint={endpoint} /></SnackbarProvider>;
}
