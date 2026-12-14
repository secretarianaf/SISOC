/* eslint-disable react-refresh/only-export-components -- the screen and its list validator live together. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import AddIcon from "@mui/icons-material/Add";
import BlockIcon from "@mui/icons-material/Block";
import EditIcon from "@mui/icons-material/Edit";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import {
  DataTable, EMPTY_VALUE, FilterBar, FilterChipGroup, PageHeader, RowAction, RowActions, SnackbarProvider, useNotify,
  type AppliedFilterValue, type DataTableColumn,
} from "@sisoc/ui/ds";
import { filtersConfigValid, type Favorites, type FiltersConfig } from "../../cdfFilters";
import { CdfHeaderActions, client, integer, internal, messagesValid, nullableText, record, text, type CdfMessage } from "../../cdfFrame";
import { favoritesValid, mapLink } from "../../dispositivosShared";
import { DarDeBajaDialog, EstadoDispositivoChip, useCambiarEstadoDispositivo } from "./estado";

/** Bandeja de dispositivos on the Nuevo DS (`Sisoc/Dispositivo row`, #3060). Data: `/api/web/dispositivos/listado/`. */
const LIST_ENDPOINT = "web/dispositivos/listado/";
const PAGE_SIZE = 15;

type Fila = {
  id: number; nombre_institucion: string; tipo_dispositivo_display: string; provincia: string; municipio: string;
  tipo_gestion_display: string | null; modalidad_funcionamiento_display: string | null; domicilio: string | null; plazas: string | null;
  estado: string; estado_display: string; puede_dar_de_baja: boolean; motivo_baja_bloqueada: string | null;
  urls: { detail: string; edit: string; delete: string; dar_de_baja: string; reactivar: string };
};
type Resumen = { total: number; por_estado: { valor: string; etiqueta: string; total: number }[] };
export type DispositivosListData = {
  count: number; page: number; page_size: number; pages: number; filters: { busqueda: string; filters: string; estado: string };
  resumen: Resumen; results: Fila[]; is_paginated: boolean; has_next: boolean; has_previous: boolean; page_range: (number | "…" | "...")[]; query_prefix: string;
  titulo: string; filters_config: FiltersConfig; favorites: Favorites; add_url: string | null; map_url: string | null;
  urls: { list: string; reset: string }; can_change: boolean; can_delete: boolean; can_dar_de_baja: boolean; messages: CdfMessage[];
};

const filaValid = (f: unknown): f is Fila => record(f) && integer(f.id) &&
  ["nombre_institucion", "tipo_dispositivo_display", "provincia", "municipio", "estado", "estado_display"].every((k) => text(f[k])) &&
  ["tipo_gestion_display", "modalidad_funcionamiento_display", "domicilio", "plazas", "motivo_baja_bloqueada"].every((k) => nullableText(f[k])) &&
  typeof f.puede_dar_de_baja === "boolean" &&
  record(f.urls) && ["detail", "edit", "delete", "dar_de_baja", "reactivar"].every((k) => internal((f.urls as Record<string, unknown>)[k]));

const resumenValid = (r: unknown): r is Resumen => record(r) && integer(r.total) && Array.isArray(r.por_estado) &&
  r.por_estado.every((e) => record(e) && text(e.valor) && text(e.etiqueta) && integer(e.total));

export function listValid(v: unknown): v is DispositivosListData {
  if (!record(v) || !record(v.filters) || !record(v.urls)) return false;
  return ["count", "page", "page_size", "pages"].every((k) => integer(v[k])) &&
    text(v.filters.busqueda) && text(v.filters.filters) && text(v.filters.estado) && resumenValid(v.resumen) &&
    Array.isArray(v.results) && v.results.every(filaValid) && typeof v.is_paginated === "boolean" &&
    typeof v.has_next === "boolean" && typeof v.has_previous === "boolean" &&
    Array.isArray(v.page_range) && v.page_range.every((n) => n === "…" || n === "..." || integer(n)) && text(v.query_prefix) &&
    text(v.titulo) && filtersConfigValid(v.filters_config) && favoritesValid(v.favorites) &&
    (v.add_url === null || internal(v.add_url)) && (v.map_url === null || internal(v.map_url)) &&
    internal(v.urls.list) && internal(v.urls.reset) && typeof v.can_change === "boolean" && typeof v.can_delete === "boolean" &&
    typeof v.can_dar_de_baja === "boolean" && messagesValid(v.messages);
}

const SUBTITLE = "Lugares de alojamiento y atención para personas en situación de calle: paradores, hogares y centros de integración social.";
const SEARCH_FIELDS = [{ id: "busqueda", label: "Institución", placeholder: "Escribí el nombre de la institución" }];
const ESTADOS = [{ value: "", label: "Todos" }, { value: "activo", label: "Activos" }, { value: "baja", label: "Baja" }];
const hidden = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" } as const;

const orDash = (v: string | null | undefined) => (v ? v : EMPTY_VALUE);

/** Dar de baja is disabled with the reason as Tooltip and as hidden text linked by `aria-describedby`. */
function BajaBloqueada({ fila }: { fila: Fila }) {
  const reason = fila.motivo_baja_bloqueada ?? "No se puede dar de baja este dispositivo.";
  const id = `baja-bloqueada-${fila.id}`;
  return (
    <Tooltip title={reason}>
      <span>
        <IconButton size="small" color="error" disabled aria-label={`Dar de baja ${fila.nombre_institucion}`} aria-describedby={id}>
          <BlockIcon fontSize="small" />
        </IconButton>
        <Box component="span" id={id} sx={hidden}>{reason}</Box>
      </span>
    </Tooltip>
  );
}

/** Icon link of a row (same look as `RowAction`, which only renders buttons). */
function LinkAction({ label, icon, href }: { label: string; icon: ReactNode; href: string }) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" color="primary" component="a" href={href} aria-label={label}>{icon}</IconButton>
    </Tooltip>
  );
}

function Bandeja({ initial }: { initial: DispositivosListData }) {
  const notify = useNotify();
  const [data, setData] = useState(initial);
  const [params, setParams] = useState(() => new URLSearchParams(window.location.search));
  const [loading, setLoading] = useState(false);
  const [target, setTarget] = useState<Fila | null>(null);
  const { cambiar, loading: changing } = useCambiarEstadoDispositivo();
  const latest = useRef(0);

  useEffect(() => {
    initial.messages.forEach((m) => notify(m.message, { severity: m.level === "warning" ? "info" : m.level }));
  }, [initial.messages, notify]);

  const load = useCallback(async (next: URLSearchParams) => {
    const ticket = ++latest.current;
    setLoading(true);
    try {
      const qs = next.toString();
      const { data: body } = await client.get(`${LIST_ENDPOINT}${qs ? `?${qs}` : ""}`);
      if (ticket !== latest.current) return;
      if (listValid(body)) setData(body);
      else notify("No se pudo cargar el listado.", { severity: "error" });
    } catch {
      if (ticket === latest.current) notify("No se pudo cargar el listado.", { severity: "error" });
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }, [notify]);

  const navigate = (mutate: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next);
    const qs = next.toString();
    window.history.pushState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    void load(next);
  };

  const busqueda = params.get("busqueda") ?? "";
  const estado = params.get("estado") ?? "";
  const applied: AppliedFilterValue[] = busqueda ? [{ field: "busqueda", value: busqueda }] : [];
  const counts: Record<string, number> = { "": data.resumen.total };
  data.resumen.por_estado.forEach((e) => { counts[e.valor] = e.total; });

  const changeEstado = async (url: string) => {
    const result = await cambiar(url);
    if (!result) return;
    setTarget(null);
    notify(result.message, { severity: result.level === "warning" ? "info" : result.level });
    void load(params);
  };

  const columns: DataTableColumn<Fila>[] = [
    { id: "institucion", header: "Institución", render: (f) => f.nombre_institucion, secondary: (f) => f.tipo_gestion_display ? `Gestión ${f.tipo_gestion_display.charAt(0).toLowerCase()}${f.tipo_gestion_display.slice(1)}` : null },
    { id: "tipo", header: "Tipo", width: 200, render: (f) => f.tipo_dispositivo_display, secondary: (f) => f.modalidad_funcionamiento_display?.replace(/ \(.*\)$/, "") ?? null },
    { id: "jurisdiccion", header: "Jurisdicción", width: 180, render: (f) => [f.provincia, f.municipio].filter(Boolean).join(" · ") || EMPTY_VALUE, secondary: (f) => f.domicilio },
    { id: "plazas", header: "Plazas", width: 100, render: (f) => orDash(f.plazas) },
    { id: "estado", header: "Estado", width: 100, render: (f) => <EstadoDispositivoChip estado={f.estado} label={f.estado_display} /> },
  ];

  const actions = (f: Fila): ReactNode => (
    <RowActions>
      {data.map_url && <LinkAction label={`Ver en mapa ${f.nombre_institucion}`} icon={<LocationOnIcon fontSize="small" />} href={mapLink(data.map_url, f.id)} />}
      <LinkAction label={`Ver dispositivo ${f.nombre_institucion}`} icon={<VisibilityIcon fontSize="small" />} href={f.urls.detail} />
      {data.can_change && <LinkAction label={`Editar dispositivo ${f.nombre_institucion}`} icon={<EditIcon fontSize="small" />} href={f.urls.edit} />}
      {data.can_dar_de_baja && f.estado === "activo" && (f.puede_dar_de_baja
        ? <RowAction label={`Dar de baja ${f.nombre_institucion}`} color="error" icon={<BlockIcon fontSize="small" />} onClick={() => setTarget(f)} />
        : <BajaBloqueada fila={f} />)}
      {data.can_dar_de_baja && f.estado === "baja" && (
        <RowAction label={`Reactivar ${f.nombre_institucion}`} icon={<PlayArrowIcon fontSize="small" />} disabled={changing} onClick={() => void changeEstado(f.urls.reactivar)} />
      )}
    </RowActions>
  );

  return (
    <Stack spacing={2}>
      <CdfHeaderActions>
        {data.map_url && <Button variant="outlined" startIcon={<LocationOnIcon />} href={data.map_url}>Mapa de dispositivos</Button>}
        {data.add_url && <Button variant="contained" startIcon={<AddIcon />} href={data.add_url}>Agregar dispositivo</Button>}
      </CdfHeaderActions>
      <PageHeader title="Dispositivos" subtitle={SUBTITLE} />
      <FilterBar
        fields={SEARCH_FIELDS}
        value={applied}
        onChange={(v) => navigate((p) => {
          const value = v.find((a) => a.field === "busqueda")?.value;
          if (value) p.set("busqueda", value); else p.delete("busqueda");
          p.delete("page");
        })}
        quickFilters={
          <FilterChipGroup
            aria-label="Estado"
            options={ESTADOS.map((o) => ({ ...o, count: counts[o.value] ?? 0 }))}
            value={estado}
            onChange={(value: string) => navigate((p) => {
              if (value) p.set("estado", value); else p.delete("estado");
              p.delete("page");
            })}
          />
        }
        resultCount={`${data.count} ${data.count === 1 ? "dispositivo" : "dispositivos"}`}
      />
      <DataTable
        aria-label="Dispositivos"
        columns={columns}
        rows={data.results}
        getRowId={(f) => f.id}
        actions={actions}
        actionsWidth={124}
        minWidth={1036}
        loading={loading}
        emptyMessage="No hay dispositivos que coincidan con la búsqueda."
        pagination={{
          page: Math.max(data.page - 1, 0), rowsPerPage: PAGE_SIZE, count: data.count, rowsPerPageOptions: [PAGE_SIZE],
          onPageChange: (page) => navigate((p) => p.set("page", String(page + 1))),
        }}
      />
      <DarDeBajaDialog
        open={target !== null}
        nombre={target?.nombre_institucion ?? ""}
        tipo={target?.tipo_dispositivo_display}
        provincia={target?.provincia}
        municipio={target?.municipio}
        loading={changing}
        onConfirm={() => target && void changeEstado(target.urls.dar_de_baja)}
        onClose={() => setTarget(null)}
      />
    </Stack>
  );
}

/** The screen: snackbar queue plus the bandeja over the first page already loaded by the route. */
export function DispositivosBandeja({ data }: { data: DispositivosListData }) {
  return <SnackbarProvider><Bandeja initial={data} /></SnackbarProvider>;
}
