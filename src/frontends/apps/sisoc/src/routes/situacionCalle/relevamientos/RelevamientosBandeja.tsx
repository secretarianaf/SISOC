/* eslint-disable react-refresh/only-export-components -- the screen and its list validator live together. */
import { useEffect, type ReactNode } from "react";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import {
  DataTable, EMPTY_VALUE, FilterBar, FilterChipGroup, PageHeader, RowActions, SnackbarProvider, StateChip, useNotify,
  type AppliedFilterValue, type DataTableColumn, type StateChipColor,
} from "@sisoc/ui/ds";
import { CdfHeaderActions, integer, internal, messagesValid, navigation, nullableText, record, renderCdf, text, useCdfPage, type CdfMessage } from "../../cdfFrame";
import { takeFlash } from "./flash";

/** Bandeja de relevamientos on the Nuevo DS (`Sisoc/Relevamiento row`, #3060). Data: `/api/web/dispositivos/datacalle/relevamientos/`. */
const LIST_ENDPOINT = "web/dispositivos/datacalle/relevamientos/";
const PAGE_SIZE = 15;

type Fila = {
  id: string; denominacion: string; fase_display: string; area_operativa: string; provincia: string; municipio: string | null;
  localidades: string[]; periodo: { inicio: string; fin: string }; dias: number; equipo: number; estado: string; estado_display: string;
  urls: { detail: string; edit: string };
};
type Opcion = { value: string; label: string };
type Resumen = { total: number; por_estado: { valor: string; etiqueta: string; total: number }[] };
export type RelevamientosBandejaData = {
  count: number; page: number; filters: { busqueda: string; estado: string; fase: string }; results: Fila[]; resumen: Resumen;
  fases: Opcion[]; add_url: string | null; can_change: boolean; sin_provincia: boolean; messages: CdfMessage[];
};

const opcionesValid = (v: unknown): v is Opcion[] => Array.isArray(v) && v.every((o) => record(o) && text(o.value) && text(o.label));
const filaValid = (f: unknown): f is Fila => record(f) && record(f.urls) && record(f.periodo) &&
  ["id", "denominacion", "fase_display", "area_operativa", "provincia", "estado", "estado_display"].every((k) => text(f[k])) &&
  nullableText(f.municipio) && Array.isArray(f.localidades) && f.localidades.every(text) &&
  text(f.periodo.inicio) && text(f.periodo.fin) && integer(f.dias) && integer(f.equipo) && internal(f.urls.detail) && internal(f.urls.edit);
const resumenValid = (r: unknown): r is Resumen => record(r) && integer(r.total) && Array.isArray(r.por_estado) &&
  r.por_estado.every((e) => record(e) && text(e.valor) && text(e.etiqueta) && integer(e.total));

export function listValid(v: unknown): v is RelevamientosBandejaData {
  if (!record(v) || !record(v.filters)) return false;
  return integer(v.count) && integer(v.page) && ["busqueda", "estado", "fase"].every((k) => text((v.filters as Record<string, unknown>)[k])) &&
    Array.isArray(v.results) && v.results.every(filaValid) && resumenValid(v.resumen) && opcionesValid(v.fases) &&
    (v.add_url === null || internal(v.add_url)) && typeof v.can_change === "boolean" && typeof v.sin_provincia === "boolean" &&
    messagesValid(v.messages);
}

const SUBTITLE = "Operativos de relevamiento de personas en situación de calle. Cada operativo le llega como tarea al equipo asignado en SISOC Mobile.";
const ESTADO_COLOR: Record<string, StateChipColor> = { planificado: "warning", en_curso: "info", finalizado: "success" };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Navigates to the same page with the given query: filters are server side, so any change is a full load. */
function go(params: URLSearchParams) {
  const qs = params.toString();
  navigation.assign(`${window.location.pathname}${qs ? `?${qs}` : ""}`);
}

function LinkAction({ label, icon, href }: { label: string; icon: ReactNode; href: string }) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" color="primary" component="a" href={href} aria-label={label}>{icon}</IconButton>
    </Tooltip>
  );
}

function EmptyPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: 4, textAlign: "center" }} role="status">
      <Stack spacing={1} sx={{ alignItems: "center" }}>
        <Typography variant="h6" component="h2">{title}</Typography>
        <Typography variant="body2" color="text.secondary">{children}</Typography>
      </Stack>
    </Paper>
  );
}

function Contenido({ data }: { data: RelevamientosBandejaData }) {
  const notify = useNotify();
  useEffect(() => {
    const flash = takeFlash();
    if (flash) notify(flash.message, { severity: flash.severity });
    else data.messages.forEach((m) => notify(m.message, { severity: m.level === "warning" ? "info" : m.level }));
  }, [data.messages, notify]);

  const header = (actions?: ReactNode) => (
    <>
      {actions ? <CdfHeaderActions>{actions}</CdfHeaderActions> : null}
      <PageHeader title="Relevamientos DataCalle" subtitle={SUBTITLE} />
    </>
  );
  if (data.sin_provincia) {
    return (
      <Stack spacing={2}>
        {header()}
        <EmptyPanel title="Sin provincia asignada">
          Tu usuario todavía no tiene una provincia asignada, por eso no hay relevamientos para mostrar. Pedí a administración que la asignen en Usuarios.
        </EmptyPanel>
      </Stack>
    );
  }

  const { busqueda, estado, fase } = data.filters;
  const params = () => new URLSearchParams(window.location.search);
  const applied: AppliedFilterValue[] = [
    ...(busqueda ? [{ field: "busqueda", value: busqueda }] : []),
    ...(fase ? [{ field: "fase", value: fase }] : []),
  ];
  const counts: Record<string, number> = { "": data.resumen.total };
  data.resumen.por_estado.forEach((e) => { counts[e.valor] = e.total; });
  const hasFilters = Boolean(busqueda || estado || fase);

  const columns: DataTableColumn<Fila>[] = [
    { id: "operativo", header: "Operativo", render: (f) => f.denominacion, secondary: (f) => [f.fase_display, f.area_operativa].filter(Boolean).join(" · ") },
    {
      id: "jurisdiccion", header: "Jurisdicción", width: 160, render: (f) => f.provincia || EMPTY_VALUE,
      secondary: (f) => [f.municipio, ...f.localidades].filter(Boolean).join(" · ") || EMPTY_VALUE,
    },
    { id: "fechas", header: "Fechas", width: 180, render: (f) => `${f.periodo.inicio} → ${f.periodo.fin}`, secondary: (f) => plural(f.dias, "día", "días") },
    { id: "equipo", header: "Equipo", width: 120, render: (f) => plural(f.equipo, "persona", "personas") },
    { id: "estado", header: "Estado", width: 120, render: (f) => <StateChip label={f.estado_display} color={ESTADO_COLOR[f.estado] ?? "neutral"} /> },
  ];
  const actions = (f: Fila): ReactNode => (
    <RowActions>
      <LinkAction label={`Ver relevamiento ${f.denominacion}`} icon={<VisibilityIcon fontSize="small" />} href={f.urls.detail} />
      {data.can_change && f.estado !== "finalizado" && (
        <LinkAction label={`Editar relevamiento ${f.denominacion}`} icon={<EditIcon fontSize="small" />} href={f.urls.edit} />
      )}
    </RowActions>
  );

  return (
    <Stack spacing={2}>
      {header(data.add_url && <Button variant="contained" startIcon={<AddIcon />} href={data.add_url}>Planificar relevamiento</Button>)}
      <FilterBar
        fields={[
          { id: "busqueda", label: "Denominación", placeholder: "Escribí el nombre del operativo" },
          { id: "fase", label: "Fase", type: "select", options: data.fases },
        ]}
        value={applied}
        onChange={(next) => {
          const p = params();
          p.delete("page");
          for (const id of ["busqueda", "fase"]) {
            const value = next.find((a) => a.field === id)?.value;
            if (value) p.set(id, value); else p.delete(id);
          }
          go(p);
        }}
        quickFilters={
          <FilterChipGroup
            aria-label="Estado"
            options={[{ value: "", label: "Todos", count: counts[""] }, ...data.resumen.por_estado.map((e) => ({ value: e.valor, label: e.etiqueta, count: e.total }))]}
            value={estado}
            onChange={(value: string) => {
              const p = params();
              p.delete("page");
              if (value) p.set("estado", value); else p.delete("estado");
              go(p);
            }}
          />
        }
        resultCount={plural(data.count, "relevamiento", "relevamientos")}
      />
      {data.count === 0 ? (
        <EmptyPanel title="Sin resultados">
          No hay relevamientos que coincidan con los filtros. Probá cambiarlos para ver más operativos.
          {hasFilters && <><br /><Button variant="text" sx={{ mt: 1 }} onClick={() => go(new URLSearchParams())}>Limpiar filtros</Button></>}
        </EmptyPanel>
      ) : (
        <DataTable
          aria-label="Relevamientos"
          columns={columns}
          rows={data.results}
          getRowId={(f) => f.id}
          actions={actions}
          actionsWidth={92}
          minWidth={1004}
          pagination={{
            page: Math.max(data.page - 1, 0), rowsPerPage: PAGE_SIZE, count: data.count, rowsPerPageOptions: [PAGE_SIZE],
            onPageChange: (page) => { const p = params(); p.set("page", String(page + 1)); go(p); },
          }}
        />
      )}
    </Stack>
  );
}

function Screen() {
  const state = useCdfPage(`${LIST_ENDPOINT}${window.location.search}`, listValid);
  const loaded = state.status === "ready" ? state.data : null;
  // Server messages become snackbars in `Contenido`: the frame's own toast list gets none, so they never show twice.
  const framed = state.status === "ready" ? { ...state, data: { ...state.data, messages: [] } } : state;
  return renderCdf(framed, () => ({
    title: "Relevamientos DataCalle", breadcrumb: null, backHref: "/inicio/", content: loaded && <Contenido data={loaded} />,
  }));
}

/** The screen: snackbar queue plus the bandeja loaded for the current query string. */
export function RelevamientosBandeja() {
  return <SnackbarProvider><Screen /></SnackbarProvider>;
}
