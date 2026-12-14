import { useEffect, useRef, useState, type ReactNode } from "react";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import FlagIcon from "@mui/icons-material/Flag";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemAvatar from "@mui/material/ListItemAvatar";
import ListItemText from "@mui/material/ListItemText";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import {
  ConfirmDialog, DataField, DataFieldGroup, NextStepAlert, PageHeader, SnackbarProvider, StatCard, StateChip, useNotify,
  type StateChipColor,
} from "@sisoc/ui/ds";
import { client, csrfToken, integer, internal, messagesValid, navigation, nullableText, record, renderCdf, text, useCdfPage, type CdfMessage } from "../../cdfFrame";
import { CasosRelevados, type CasoRelevado } from "./CasosRelevados";
import { setFlash, takeFlash } from "./flash";
import { SectionAccordion } from "../SectionAccordion";

/** Relevamiento detail on the Nuevo DS (#3060, S6). Data: `/api/web/dispositivos/datacalle/relevamientos/<id>/`. */
const API = "web/dispositivos/datacalle/relevamientos/";

type Integrante = { iniciales: string; nombre: string; dni: string };
type Cierre = {
  fecha: string; fecha_dia: string; origen: "web" | "app"; por: string | null; gps: string | null;
  observacion_asentamiento: string[]; otra_observacion: string;
};
type ResumenCasos = { casos: number; grupos: number; personas_observadas: number; entrevistas: number; sin_entrevista: number; sin_entrevista_por_franja: number };
export type RelevamientoDetalleData = {
  id: string; denominacion: string; estado: string; estado_display: string; provincia: string; municipio: string | null;
  fase: string; fase_display: string; area_operativa: string; dispositivo: string | null; localidades: string[];
  fecha_inicio: string; fecha_fin: string; dias: number; modalidad_papel: boolean; creado_por: string | null;
  resumen_casos: ResumenCasos; sincronizado: string | null; equipo: Integrante[]; observaciones: string; cierre: Cierre | null;
  casos: CasoRelevado[]; can_change: boolean; can_close: boolean; can_delete: boolean;
  urls: { list: string; edit: string; close: string; delete: string }; messages: CdfMessage[];
};

const casoValid = (c: unknown): c is CasoRelevado => record(c) &&
  ["id", "codigo", "persona_texto", "estado", "estado_display", "cargado_completo"].every((k) => text(c[k])) && nullableText(c.relevador) &&
  typeof c.es_formulario_menores === "boolean" && typeof c.sin_entrevista_por_franja === "boolean" && internal(c.url);
const cierreValid = (c: unknown): c is Cierre | null => c === null || (record(c) && text(c.fecha) && text(c.fecha_dia) &&
  (c.origen === "web" || c.origen === "app") && nullableText(c.por) && nullableText(c.gps) &&
  Array.isArray(c.observacion_asentamiento) && c.observacion_asentamiento.every(text) && text(c.otra_observacion));

function detalleValid(v: unknown): v is RelevamientoDetalleData {
  if (!record(v) || !record(v.urls) || !record(v.resumen_casos)) return false;
  const r = v.resumen_casos;
  const u = v.urls;
  return ["id", "denominacion", "estado", "estado_display", "provincia", "fase", "fase_display", "area_operativa", "fecha_inicio", "fecha_fin", "observaciones"].every((k) => text(v[k])) &&
    nullableText(v.municipio) && nullableText(v.dispositivo) && nullableText(v.creado_por) && nullableText(v.sincronizado) &&
    integer(v.dias) && typeof v.modalidad_papel === "boolean" && Array.isArray(v.localidades) && v.localidades.every(text) &&
    ["casos", "grupos", "personas_observadas", "entrevistas", "sin_entrevista", "sin_entrevista_por_franja"].every((k) => integer(r[k])) &&
    Array.isArray(v.equipo) && v.equipo.every((i) => record(i) && text(i.iniciales) && text(i.nombre) && text(i.dni)) &&
    cierreValid(v.cierre) && Array.isArray(v.casos) && v.casos.every(casoValid) &&
    ["can_change", "can_close", "can_delete"].every((k) => typeof v[k] === "boolean") &&
    ["list", "edit", "delete"].every((k) => internal(u[k])) && text(u.close) && messagesValid(v.messages);
}

const ESTADO_COLOR: Record<string, StateChipColor> = { planificado: "warning", en_curso: "info", finalizado: "success" };
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const dni = (value: string) => {
  const digits = value.replace(/\D/g, "");
  return digits ? `DNI ${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}` : "DNI —";
};
const orDash = (v: string | null | undefined) => v || "";

function Card({ title, subtitle, children }: { title: string; subtitle?: string | null; children: ReactNode }) {
  return (
    <Paper variant="outlined" component="section" aria-label={title} sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Box>
          <Typography variant="h6" component="h2">{title}</Typography>
          {subtitle ? <Typography variant="body2" color="text.secondary">{subtitle}</Typography> : null}
        </Box>
        {children}
      </Stack>
    </Paper>
  );
}

function ProximoPaso({ data, onClose }: { data: RelevamientoDetalleData; onClose: () => void }) {
  if (data.estado === "finalizado") {
    return <NextStepAlert kind="done" title={`Nada pendiente: operativo cerrado el ${data.cierre?.fecha_dia ?? ""}`.trim()} />;
  }
  if (data.estado === "en_curso") {
    return (
      <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
        <NextStepAlert
          kind="advance" title="Próximo paso: cerrá el operativo cuando termine el trabajo en campo"
          description={`Los casos llegan a medida que el equipo sincroniza SISOC Mobile. Al cerrarlo, la app deja de aceptar casos y no se puede reabrir. El período planificado termina el ${data.fecha_fin}, pero esa fecha no lo cierra.`}
        />
        {data.can_change ? <Button variant="outlined" size="large" color="primary" startIcon={<FlagIcon />} onClick={onClose}>Cerrar relevamiento</Button> : null}
      </Stack>
    );
  }
  return <NextStepAlert kind="advance" title={`Próximo paso: el equipo empieza a relevar el ${data.fecha_inicio}`} />;
}

function Resumen({ data }: { data: RelevamientoDetalleData }) {
  const r = data.resumen_casos;
  return (
    <Card title="Resumen" subtitle={data.sincronizado ? `Sincronizado desde SISOC Mobile · ${data.sincronizado}` : null}>
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(5, 1fr)" } }}>
        <StatCard volanta="Casos" value={r.casos} reference={plural(r.casos, "caso cargado", "casos cargados")} color="primary" />
        <StatCard volanta="Personas observadas" value={r.personas_observadas} reference={`en ${r.grupos} ${plural(r.grupos, "grupo", "grupos")}`} color="info" />
        <StatCard volanta="Entrevistas" value={r.entrevistas} reference={`de ${r.personas_observadas} ${plural(r.personas_observadas, "persona", "personas")}`} color="success" />
        <StatCard volanta="Sin entrevista" value={r.sin_entrevista} reference="no aceptó responder" color="warning" />
        <StatCard volanta="Sin entrevista por edad" value={r.sin_entrevista_por_franja} reference="menores de 14 años" color="warning" />
      </Box>
      <Typography variant="caption" color="text.secondary">
        Personas observadas suma lo registrado en el primer caso de cada grupo. Sin entrevista y Sin entrevista por edad no se superponen: a menores de 14 años no se les hace la entrevista.
      </Typography>
    </Card>
  );
}

function DatosOperativo({ data }: { data: RelevamientoDetalleData }) {
  const { cierre } = data;
  const alojamiento = data.fase === "dispositivo_alojamiento";
  return (
    <SectionAccordion title="Datos del operativo" id="datos-operativo">
      <DataFieldGroup>
        <DataField label="Denominación" value={data.denominacion} />
        <DataField label="Fase" value={data.fase_display} />
        <DataField label={alojamiento ? "Dispositivo de alojamiento" : "Área operativa"} value={alojamiento ? data.dispositivo ?? data.area_operativa : data.area_operativa} />
        <DataField label="Provincia" value={data.provincia} />
        <DataField label="Municipio" value={data.municipio} />
        <DataField label="Localidades" value={data.localidades.join(", ")} />
        <DataField label="Fecha de inicio" value={data.fecha_inicio} />
        <DataField label="Fecha de fin" value={data.fecha_fin} />
        <DataField label="Duración" value={`${data.dias} ${plural(data.dias, "día", "días")}`} />
        <DataField label="Formato en papel" value={data.modalidad_papel ? "Sí" : "No"} />
        <DataField label="Planificado por" value={data.creado_por} />
        <DataField label="Observaciones" value={data.observaciones ? <Box component="span" sx={{ whiteSpace: "pre-line" }}>{data.observaciones}</Box> : ""} />
        {cierre ? <DataField label="Cerrado el" value={cierre.fecha} /> : null}
        {cierre ? <DataField label="Cerrado por" value={cierre.por} /> : null}
        {cierre?.origen === "app" ? <DataField label="Ubicación del asentamiento" value={cierre.gps} /> : null}
        {cierre?.origen === "app" ? (
          <DataField label="Observación del asentamiento" value={[...cierre.observacion_asentamiento, orDash(cierre.otra_observacion)].filter(Boolean).join(", ")} />
        ) : null}
      </DataFieldGroup>
    </SectionAccordion>
  );
}

function Equipo({ equipo }: { equipo: Integrante[] }) {
  return (
    <SectionAccordion title="Equipo asignado" id="equipo-asignado">
      {equipo.length ? (
        <List disablePadding aria-label="Equipo asignado">
          {equipo.map((p, i) => (
            <ListItem key={i} disableGutters>
              <ListItemAvatar><Avatar sx={{ width: 40, height: 40 }}>{p.iniciales}</Avatar></ListItemAvatar>
              <ListItemText primary={p.nombre} secondary={dni(p.dni)} />
            </ListItem>
          ))}
        </List>
      ) : <Typography variant="body2" color="text.secondary">Sin equipo asignado: nadie va a ver este operativo en la app.</Typography>}
    </SectionAccordion>
  );
}

function Contenido({ data, openDelete }: { data: RelevamientoDetalleData; openDelete: boolean }) {
  const notify = useNotify();
  const [closing, setClosing] = useState(false);
  const [deleting, setDeleting] = useState(openDelete);
  const [sending, setSending] = useState(false);
  const welcomed = useRef(false);
  const ficha = `${data.urls.list}${data.id}/`;
  const casos = data.resumen_casos.casos;

  useEffect(() => {
    if (welcomed.current) return;
    welcomed.current = true;
    const flash = takeFlash();
    if (flash) notify(flash.message, { severity: flash.severity });
    else data.messages.forEach((m) => notify(m.message, { severity: m.level === "warning" ? "info" : m.level }));
  }, [data.messages, notify]);

  const form = () => {
    const body = new FormData();
    body.append("csrfmiddlewaretoken", csrfToken());
    return body;
  };

  async function cerrar() {
    if (sending) return;
    setSending(true);
    // The POST is never retried: any outcome reloads the ficha so its real state decides.
    try {
      const { data: body } = await client.post(`${API}${data.id}/cerrar/`, form());
      if (record(body) && body.cerrado_ahora === true) setFlash({ message: `Relevamiento ${data.denominacion} cerrado`, severity: "success" });
      else if (record(body) && text(body.message)) setFlash({ message: body.message, severity: "info" });
    } catch {
      // Reload below.
    }
    navigation.assign(ficha);
  }

  async function eliminar() {
    if (sending) return;
    setSending(true);
    try {
      const { data: body } = await client.post(`${API}${data.id}/eliminar/`, form());
      const con = casos === 0 ? "" : ` con ${casos === 1 ? "su caso" : `sus ${casos} casos`}`;
      setFlash({ message: `Relevamiento ${data.denominacion} eliminado${con}. Está en la papelera`, severity: "success" });
      navigation.assign(record(body) && internal(body.url) ? body.url : data.urls.list);
    } catch {
      navigation.assign(ficha);
    }
  }

  const subtitle = [data.fase === "dispositivo_alojamiento" ? data.dispositivo || data.area_operativa : data.area_operativa, data.provincia, data.municipio, data.localidades.join(", ")]
    .reduce<string[]>((parts, p) => (p ? [...parts, p] : parts), [data.fase_display]).join(" · ");
  const editable = data.can_change && data.estado !== "finalizado";
  const periodo = [data.estado_display, data.provincia, data.municipio].filter(Boolean).join(" · ");
  const sentence = casos === 0 ? "Deja de verse en SISOC Mobile." : `${casos === 1 ? "Se elimina también su caso" : `Se eliminan también sus ${casos} casos`} y deja de verse en SISOC Mobile.`;

  return (
    <>
      <PageHeader
        title={data.denominacion} subtitle={subtitle} icon={<LocationOnIcon />}
        status={<StateChip color={ESTADO_COLOR[data.estado] ?? "neutral"} label={data.estado_display} />}
        actions={<>
          {editable ? <Button variant="text" startIcon={<EditIcon />} href={data.urls.edit}>Editar</Button> : null}
          {data.can_delete ? <Button variant="text" color="error" startIcon={<DeleteIcon />} onClick={() => setDeleting(true)}>Eliminar</Button> : null}
        </>}
      />
      <Stack spacing={3}>
        <ProximoPaso data={data} onClose={() => setClosing(true)} />
        <Resumen data={data} />
        <DatosOperativo data={data} />
        <Equipo equipo={data.equipo} />
        <CasosRelevados casos={data.casos} />
      </Stack>
      <ConfirmDialog
        open={closing && data.estado === "en_curso"} title={`¿Cerrar el relevamiento ${data.denominacion}?`} confirmLabel="Cerrar relevamiento"
        loading={sending} onClose={() => setClosing(false)} onConfirm={() => void cerrar()}
        body={`${data.estado_display} · ${casos} ${plural(casos, "caso", "casos")} · período planificado hasta el ${data.fecha_fin}. Al cerrarlo, SISOC Mobile deja de aceptar casos y el operativo ya no se puede editar. No se puede reabrir: si el equipo tiene casos sin sincronizar, esperá a que los envíe.`}
      />
      <ConfirmDialog
        open={deleting} title={`¿Eliminar el relevamiento ${data.denominacion}?`} confirmLabel="Eliminar relevamiento y casos" destructive
        loading={sending} onClose={() => setDeleting(false)} onConfirm={() => void eliminar()}
        body={`${periodo} · del ${data.fecha_inicio} al ${data.fecha_fin}. ${sentence} Usalo solo si el operativo se cargó por error: el operativo y sus casos se pueden recuperar desde la papelera.`}
      />
    </>
  );
}

function Detalle({ id, openDelete }: { id: string; openDelete: boolean }) {
  const state = useCdfPage(`${API}${id}/`, detalleValid);
  // Server messages are shown as snackbars by `Contenido`, so the legacy toast list gets none.
  const quiet = state.status === "ready" ? { ...state, data: { ...state.data, messages: [] } } : state;
  return renderCdf(quiet, () => {
    const data = state.status === "ready" ? state.data : null;
    return {
      title: data?.denominacion ?? "Relevamiento", breadcrumb: null, backHref: data?.urls.list,
      content: data ? <Contenido data={data} openDelete={openDelete} /> : null,
    };
  });
}

export function RelevamientoDetalle({ id, openDelete = false }: { id: string; openDelete?: boolean }) {
  return <SnackbarProvider><Detalle id={id} openDelete={openDelete} /></SnackbarProvider>;
}
