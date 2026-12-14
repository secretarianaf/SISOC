/* eslint-disable react-refresh/only-export-components -- the screen and its payload validator live together. */
import { useEffect } from "react";
import PersonIcon from "@mui/icons-material/Person";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { DataField, DataFieldGroup, EMPTY_VALUE, PageHeader, StateChip, SnackbarProvider, useNotify, type StateChipColor } from "@sisoc/ui/ds";
import { internal, messagesValid, nullableText, record, renderCdf, text, useCdfPage, type CdfMessage } from "../../cdfFrame";
import { breadcrumbValid, type Breadcrumbs } from "../../MainFrame";
import { SectionAccordion } from "../SectionAccordion";
import { takeFlash } from "./flash";

/**
 * Read-only ficha of one case (`Sisoc/Caso`, #3060). Data: `/api/web/dispositivos/datacalle/casos/<uuid>/`.
 * RN-15: it renders only `secciones`; `respuestas` and `persona_entrevistada_etiqueta` can carry group
 * information and are never shown.
 */
const API = "web/dispositivos/datacalle/casos/";

type Item = { etiqueta: string; valor: string; historico: boolean };
type Pagina = { titulo: string; items: Item[] };
type Seccion = { id: "inicio" | "persona" | "trayectoria"; titulo: string; items: Item[] };
export type CasoData = {
  id: string; titulo: string; estado: string; estado_display: string; origen_display: string; relevador: string | null;
  fecha_inicio: string; variante_etiqueta: string; es_formulario_menores: boolean; sin_entrevista_por_franja: boolean;
  persona_entrevistada_etiqueta: string; respuestas: Pagina[]; breadcrumb: Breadcrumbs; messages: CdfMessage[];
  relevamiento: { id: string; denominacion: string; url: string }; es_version_anterior: boolean; secciones: Seccion[];
};

const itemValid = (i: unknown): i is Item => record(i) && text(i.etiqueta) && text(i.valor) && typeof i.historico === "boolean";
const paginaValid = (p: unknown): p is Pagina => record(p) && text(p.titulo) && Array.isArray(p.items) && p.items.every(itemValid);
const seccionValid = (s: unknown): s is Seccion => record(s) && ["inicio", "persona", "trayectoria"].includes(s.id as string) &&
  text(s.titulo) && Array.isArray(s.items) && s.items.every(itemValid);

export function casoValid(v: unknown): v is CasoData {
  return record(v) && ["id", "titulo", "estado", "estado_display", "origen_display", "fecha_inicio", "variante_etiqueta", "persona_entrevistada_etiqueta"].every((k) => text(v[k])) &&
    nullableText(v.relevador) && typeof v.es_formulario_menores === "boolean" && typeof v.sin_entrevista_por_franja === "boolean" &&
    Array.isArray(v.respuestas) && v.respuestas.every(paginaValid) && breadcrumbValid(v.breadcrumb) && messagesValid(v.messages) &&
    record(v.relevamiento) && text(v.relevamiento.id) && text(v.relevamiento.denominacion) && internal(v.relevamiento.url) &&
    typeof v.es_version_anterior === "boolean" && Array.isArray(v.secciones) && v.secciones.every(seccionValid);
}

const ORIGEN: Record<string, string> = { App: "SISOC Mobile", Backoffice: "la web" };

function subtitle(data: CasoData): string {
  const origen = ORIGEN[data.origen_display] ?? data.origen_display;
  const por = data.relevador !== null ? ` relevado por ${data.relevador}` : " relevado";
  const cuando = data.fecha_inicio ? ` el ${data.fecha_inicio}` : "";
  return `${data.relevamiento.denominacion} ·${por}${cuando} desde ${origen}`;
}

function EstadoCaso({ data }: { data: CasoData }) {
  // Color for "Sin entrevista por edad" is pending design decision F-10: neutral until it is settled.
  if (data.sin_entrevista_por_franja) return <StateChip color="neutral" label="Sin entrevista por edad" />;
  const color: StateChipColor = data.estado === "completa" ? "success" : "neutral";
  return <StateChip color={color} label={data.estado_display} />;
}

function Variante({ data }: { data: CasoData }) {
  if (data.sin_entrevista_por_franja) {
    return <Typography variant="body2">Menor de 14 años: solo se muestran el inicio y lo observado.</Typography>;
  }
  if (data.estado === "rechazada") {
    return <Typography variant="body2">La persona no aceptó responder: solo se muestran el inicio y el consentimiento.</Typography>;
  }
  if (data.es_formulario_menores) {
    return (
      <Alert severity="info">
        <AlertTitle>Formulario de 14 a 17 años</AlertTitle>
        Se relevan el código de identificación y los vínculos, el documento, el nivel educativo, dónde duerme esta noche y desde cuándo
        está en situación de calle. Las demás preguntas no se hacen: no son datos faltantes.
      </Alert>
    );
  }
  if (data.estado === "completa") return <Typography variant="body2">Formulario de 18 años o más</Typography>;
  return null;
}

function CampoCaso({ item }: { item: Item }) {
  if (!item.historico) return <DataField label={item.etiqueta} value={item.valor} />;
  // Same markup as DataField (dt/dd) with the "Retirada" marker next to the label.
  return (
    <div>
      <Typography component="dt" variant="caption" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {item.etiqueta}
        <Chip size="small" variant="outlined" label="Retirada" />
      </Typography>
      <Typography component="dd" variant="subtitle2" color="text.primary" sx={{ m: 0 }}>
        {item.valor === "" ? EMPTY_VALUE : item.valor}
      </Typography>
    </div>
  );
}

function SeccionCaso({ seccion, hideEmpty }: { seccion: Seccion; hideEmpty: boolean }) {
  if (hideEmpty && seccion.items.length === 0) return null;
  return (
    <SectionAccordion id={`caso-${seccion.id}`} title={seccion.titulo}>
      {seccion.items.length === 0 ? (
        <Typography variant="body2" color="text.secondary">Sin datos en esta sección.</Typography>
      ) : (
        <DataFieldGroup>
          {seccion.items.map((item, i) => <CampoCaso key={i} item={item} />)}
        </DataFieldGroup>
      )}
    </SectionAccordion>
  );
}

function CasoView({ data }: { data: CasoData }) {
  const notify = useNotify();
  const reduced = data.sin_entrevista_por_franja || data.estado === "rechazada";
  useEffect(() => {
    const flash = takeFlash();
    if (flash) notify(flash.message, { severity: flash.severity });
    else data.messages.forEach((m) => notify(m.message, { severity: m.level === "warning" ? "info" : m.level }));
  }, [data.messages, notify]);
  return (
    <Stack spacing={2}>
      <PageHeader icon={<PersonIcon />} title={data.titulo} subtitle={subtitle(data)} status={<EstadoCaso data={data} />} />
      <Variante data={data} />
      {data.es_version_anterior && (
        <Alert severity="info">
          <AlertTitle>Versión anterior del cuestionario</AlertTitle>
          Las preguntas que ya no se hacen se muestran igual, marcadas como retiradas.
        </Alert>
      )}
      {data.secciones.map((s) => <SeccionCaso key={s.id} seccion={s} hideEmpty={reduced} />)}
    </Stack>
  );
}

export function CasoFicha({ id }: { id: string }) {
  const state = useCdfPage(`${API}${id}/`, casoValid);
  // Messages reach the user as snackbars (or the flash), so the legacy toast list gets none.
  const view = state.status === "ready" ? { ...state, data: { ...state.data, messages: [] } } : state;
  return renderCdf(view, () => ({
    title: state.status === "ready" ? state.data.titulo : "Caso",
    breadcrumb: null,
    backHref: state.status === "ready" ? state.data.relevamiento.url : undefined,
    content: state.status === "ready" ? <SnackbarProvider><CasoView data={state.data} /></SnackbarProvider> : null,
  }));
}
