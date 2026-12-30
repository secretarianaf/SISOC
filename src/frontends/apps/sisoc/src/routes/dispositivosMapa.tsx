/* eslint-disable react-refresh/only-export-components -- the unit surface is this route module; its screen and validator live here with the route. */
import { useEffect, useMemo, useRef, useState } from "react";
import LocationOnIcon from "@mui/icons-material/LocationOn";
import VisibilityIcon from "@mui/icons-material/Visibility";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import {
  DataTable, EMPTY_VALUE, FilterBar, PageHeader, RowAction, RowActions, SnackbarProvider, StateChip, useNotify,
  type AppliedFilterValue, type DataTableColumn,
} from "@sisoc/ui/ds";
import { filtersConfigValid, type Favorites, type FiltersConfig } from "./cdfFilters";
import { integer, internal, messagesValid, nullableText, record, renderCdf, text, useCdfPage, type CdfMessage } from "./cdfFrame";
import { favoritesValid } from "./dispositivosShared";
import { EstadoDispositivoChip } from "./situacionCalle/dispositivos/estado";

/**
 * DS01.01 (contract DS01-DS02, #2785): `dispositivos_map.html` with the
 * behaviour of `dispositivosMap.js`. Leaflet 1.9.4 from the same CDN and SRI;
 * devices without a saved location are looked up one by one through
 * `/api/web/dispositivos/<pk>/ubicacion/`, stopping after the first
 * `unavailable`. Location-state filters stay client-side.
 */
const API = "web/dispositivos/mapa/";
const LEAFLET_CSS = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_CSS_SRI = "sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H";
const LEAFLET_JS = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js";
const LEAFLET_JS_SRI = "sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH";
const PAGE_SIZE = 15;
const TIMEOUT_MS = 20000;
const SUBTITLE = "Dónde están los dispositivos ubicados. Los que no tienen ubicación no aparecen en el mapa.";
const SEARCH_FIELDS = [{ id: "busqueda", label: "Institución", placeholder: "Escribí el nombre de la institución" }];
type ChipColor = "success" | "warning" | "error" | "neutral";
const LOCATION_CHIPS: Record<string, { label: string; color: ChipColor }> = {
  located: { label: "Ubicado", color: "success" },
  ambiguous: { label: "Dirección ambigua", color: "warning" },
  not_found: { label: "Sin coincidencia", color: "warning" },
  unavailable: { label: "Servicio no disponible", color: "error" },
};
const PENDING_CHIP: { label: string; color: ChipColor } = { label: "Pendiente", color: "neutral" };

type Location = { status: string; lat?: number; lon?: number };
type Device = {
  id: number; name: string; type: string; province_id: number | null; province: string; representative: string; phone: string;
  address: string; detail_url: string; location_url: string; location: Location | null; municipio: string; street: string;
  plazas?: string | null; estado?: string; estado_display?: string;
};
type StateFilter = { field: string; op: "eq" | "ne"; value: string };
export type MapaData = {
  titulo: string; devices: Device[]; provinces: { id: number; nombre: string }[]; filters_config: FiltersConfig; favorites: Favorites;
  location_filters: StateFilter[]; initial_device: number | ""; urls: { list: string; reset: string }; messages: CdfMessage[];
};

const locationValid = (v: unknown): v is Location | null => v === null || (record(v) && text(v.status));
const deviceValid = (d: unknown): d is Device => record(d) && integer(d.id) &&
  ["name", "type", "province", "representative", "phone", "address", "municipio", "street"].every((k) => text(d[k])) &&
  (d.province_id === null || integer(d.province_id)) && internal(d.detail_url) && internal(d.location_url) && locationValid(d.location) &&
  (d.plazas === undefined || nullableText(d.plazas)) && (d.estado === undefined || text(d.estado)) &&
  (d.estado_display === undefined || text(d.estado_display));

export function mapaValid(v: unknown): v is MapaData {
  return record(v) && text(v.titulo) && Array.isArray(v.devices) && v.devices.every(deviceValid) &&
    Array.isArray(v.provinces) && filtersConfigValid(v.filters_config) && favoritesValid(v.favorites) &&
    Array.isArray(v.location_filters) && v.location_filters.every((f) => record(f) && text(f.value) && (f.op === "eq" || f.op === "ne")) &&
    (v.initial_device === "" || integer(v.initial_device)) && record(v.urls) && internal(v.urls.list) && internal(v.urls.reset) &&
    messagesValid(v.messages);
}

// --- Leaflet (CDN, global `L`) ------------------------------------------------

/* Minimal surface of the Leaflet global used here. */
type LatLng = unknown;
type LMarker = { getLatLng(): LatLng; openPopup(): void; bindPopup(e: HTMLElement): LMarker; addTo(g: unknown): LMarker; on(ev: string, fn: () => void): void };
type LGroup = { addTo(m: unknown): LGroup; getLayers(): unknown[]; getBounds(): unknown; hasLayer(l: unknown): boolean; addLayer(l: unknown): void; removeLayer(l: unknown): void };
type LMap = { setView(c: unknown, z: number): LMap; fitBounds(b: unknown, o: unknown): void; on(ev: string, fn: () => void): void; closePopup(): void; remove(): void };
type Leaflet = {
  map(e: HTMLElement): LMap; tileLayer(u: string, o: unknown): { addTo(m: LMap): void }; featureGroup(): LGroup;
  divIcon(o: unknown): unknown; marker(c: [number, number], o: unknown): LMarker;
};
const leafletGlobal = () => (window as unknown as { L?: Leaflet }).L;

let leafletLoad: Promise<Leaflet | null> | null = null;
/** Same tags as the native template: the stylesheet in the content, the script with SRI. */
export function loadLeaflet(): Promise<Leaflet | null> {
  const present = leafletGlobal();
  if (present) return Promise.resolve(present);
  if (!leafletLoad) leafletLoad = new Promise((resolve) => {
    const element = document.createElement("script");
    element.src = LEAFLET_JS;
    element.integrity = LEAFLET_JS_SRI;
    element.crossOrigin = "anonymous";
    element.onload = () => resolve(leafletGlobal() ?? null);
    element.onerror = () => { leafletLoad = null; element.remove(); resolve(null); };
    document.body.appendChild(element);
  });
  return leafletLoad;
}
export const resetLeafletForTests = () => { leafletLoad = null; };

async function lookup(url: string): Promise<Location> {
  try {
    const response = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) return (await response.json()) as Location;
  } catch { /* The list keeps the address even when the service fails. */ }
  return { status: "unavailable" };
}

type MapaContentProps = { data: MapaData; busqueda?: string; onBusqueda?: (value: string) => void };

/** Local icon link: `RowAction` only renders buttons. */
function LinkAction({ label, href }: { label: string; href: string }) {
  return (
    <Tooltip title={label}>
      <IconButton size="small" color="primary" component="a" href={href} aria-label={label}><VisibilityIcon fontSize="small" /></IconButton>
    </Tooltip>
  );
}

/** The screen: snackbar queue (payload messages) plus the map and the table. */
export function MapaContent(props: MapaContentProps) {
  return <SnackbarProvider><MapaScreen {...props} /></SnackbarProvider>;
}

function MapaScreen({ data, busqueda = "", onBusqueda }: MapaContentProps) {
  const { devices } = data;
  const notify = useNotify();
  const [markerColor] = useState(useTheme().palette.primary.main);
  const container = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"loading" | "failed" | "ready">("loading");
  const [statusText, setStatusText] = useState(`${devices.length} dispositivos para cargar.`);
  const [locations, setLocations] = useState<Record<string, string>>(() => Object.fromEntries(devices.map((d) => [String(d.id), "pending"])));
  const [focusable, setFocusable] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);
  useEffect(() => {
    data.messages.forEach((m) => notify(m.message, { severity: m.level === "warning" ? "info" : m.level }));
  }, [data.messages, notify]);
  const [selected, setSelected] = useState<string | null>(null);
  const leaflet = useRef<{ L: Leaflet; map: LMap; group: LGroup; markers: Map<string, LMarker>; userSelected: boolean } | null>(null);
  const focusRef = useRef<(id: string) => void>(() => undefined);

  const filtered = useMemo(() => devices.filter((d) => data.location_filters.every((f) => (f.op === "ne"
    ? locations[String(d.id)] !== f.value : locations[String(d.id)] === f.value))), [devices, data.location_filters, locations]);
  const ready = mode === "ready";
  // Before Leaflet is ready the whole list is shown, so the addresses stay readable when it fails.
  const source = ready ? filtered : devices;
  const pageCount = Math.max(1, Math.ceil(source.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const offset = (current - 1) * PAGE_SIZE;
  const pageRows = source.slice(offset, offset + PAGE_SIZE);
  const matchedKey = filtered.map((d) => d.id).join(",");
  const fitAll = useRef<() => void>(() => undefined);
  // Latest location states, written by the lookup loop before React renders them.
  const statusRef = useRef<Record<string, string>>(locations);
  /** `selectRow()`: the selected row's page becomes the current one. */
  const selectRow = (id: string) => {
    const now = statusRef.current;
    const visible = devices.filter((d) => data.location_filters.every((f) => (f.op === "ne"
      ? now[String(d.id)] !== f.value : now[String(d.id)] === f.value)));
    const index = visible.findIndex((d) => String(d.id) === id);
    if (index >= 0) setPage(Math.floor(index / PAGE_SIZE) + 1);
    setSelected(id);
  };
  const matchedIds = new Set(matchedKey.split(","));
  const activeRow = selected && matchedIds.has(selected) ? selected : null;
  const markerCount = Object.keys(focusable).filter((id) => matchedIds.has(id)).length;

  // Marker visibility follows the client filters, as `applyFilters()` does.
  useEffect(() => {
    const state = leaflet.current;
    if (!state) return;
    const matched = new Set(matchedKey.split(","));
    for (const [id, marker] of state.markers) {
      if (matched.has(id) && !state.group.hasLayer(marker)) state.group.addLayer(marker);
      if (!matched.has(id) && state.group.hasLayer(marker)) state.group.removeLayer(marker);
    }
  }, [matchedKey, focusable]);
  const hadSelection = useRef<string | null>(null);
  useEffect(() => {
    if (hadSelection.current && !activeRow) leaflet.current?.map.closePopup();
    hadSelection.current = activeRow;
  }, [activeRow]);

  useEffect(() => {
    let active = true;
    const element = container.current;
    loadLeaflet().then(async (L) => {
      if (!active || !element) return;
      if (!L) { setMode("failed"); setStatusText("No se pudo cargar el mapa. Consultá las direcciones en la tabla."); return; }
      const map = L.map(element).setView([-38.4, -63.6], 4);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      const group = L.featureGroup().addTo(map);
      const state = { L, map, group, markers: new Map<string, LMarker>(), userSelected: false };
      leaflet.current = state;
      setMode("ready");
      map.on("dragstart", () => { state.userSelected = true; });
      const icon = L.divIcon({
        className: "dispositivo-map-marker", iconSize: [20, 20], iconAnchor: [10, 10],
        html: `<span style="display:block;width:20px;height:20px;box-sizing:border-box;border-radius:50%;background:${markerColor};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></span>`,
      });
      const fit = () => { if (group.getLayers().length) map.fitBounds(group.getBounds(), { padding: [30, 30], maxZoom: 14 }); };
      const autoFit = () => { if (!state.userSelected) fit(); };
      focusRef.current = (id: string) => {
        const marker = state.markers.get(id);
        if (!marker || !group.hasLayer(marker)) return;
        state.userSelected = true;
        selectRow(id);
        map.setView(marker.getLatLng(), 16);
        marker.openPopup();
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      };
      fitAll.current = () => { state.userSelected = true; fit(); };
      let located = 0, processed = 0, reused = 0, unavailable = false;
      const ordered = [...devices.filter((d) => d.location), ...devices.filter((d) => !d.location)];
      for (const device of ordered) {
        const id = String(device.id);
        let result: Location = device.location || { status: "unavailable" };
        if (device.location) reused += 1;
        if (!device.location && !unavailable) result = await lookup(device.location_url);
        if (!active) return;
        if (result.status === "unavailable") unavailable = true;
        statusRef.current = { ...statusRef.current, [id]: result.status };
        setLocations(statusRef.current);
        if (result.status === "located") {
          const popup = document.createElement("div");
          const title = document.createElement("strong"); title.textContent = device.name;
          const type = document.createElement("p"); type.textContent = device.type;
          const parts: HTMLElement[] = [title, type];
          if (device.plazas) { const plazas = document.createElement("p"); plazas.textContent = `Plazas: ${device.plazas}`; parts.push(plazas); }
          const address = document.createElement("p"); address.textContent = device.address;
          const link = document.createElement("a"); link.href = device.detail_url; link.textContent = "Ver dispositivo";
          popup.append(...parts, address, link);
          const marker = L.marker([result.lat as number, result.lon as number], { title: device.name, icon }).bindPopup(popup).addTo(group);
          state.markers.set(id, marker);
          marker.on("popupopen", () => { state.userSelected = true; selectRow(id); });
          setFocusable((prev) => ({ ...prev, [id]: true }));
          located += 1;
        }
        if (located === 1 && result.status === "located") autoFit();
        if (id === String(data.initial_device) && result.status === "located") window.setTimeout(() => focusRef.current(id), 0);
        processed += 1;
        setStatusText(`${located} ubicados · ${reused} guardados · ${processed - located} sin ubicar · ${processed}/${devices.length} revisados`);
        if (processed % 20 === 0) autoFit();
      }
      autoFit();
      let final = "";
      if (!devices.length) final = "No hay dispositivos para mostrar con los filtros seleccionados.";
      if (unavailable) setStatusText((prev) => `${final || prev}. No se pudo consultar el servicio de ubicación. Volvé a intentar recargando la página.`);
      else if (final) setStatusText(final);
    });
    return () => { active = false; leaflet.current?.map.remove(); leaflet.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per loaded page, like the native script.
  }, []);
  const emptyMessage = devices.length
    ? "No hay dispositivos que coincidan con la provincia y el estado seleccionados."
    : "No hay dispositivos que coincidan con los criterios de búsqueda.";
  const applied: AppliedFilterValue[] = busqueda ? [{ field: "busqueda", value: busqueda }] : [];
  const columns: DataTableColumn<Device>[] = [
    {
      id: "institucion", header: "Institución", secondary: (d) => d.representative || EMPTY_VALUE,
      render: (d) => <span data-device-row={d.id} data-selected={activeRow === String(d.id)}>{d.name}</span>,
    },
    { id: "tipo", header: "Tipo", width: 200, render: (d) => d.type },
    {
      id: "jurisdiccion", header: "Jurisdicción", width: 180, secondary: (d) => d.street.trim() || null,
      render: (d) => [d.province, d.municipio].filter(Boolean).join(" · ") || EMPTY_VALUE,
    },
    { id: "estado", header: "Estado", width: 100, render: (d) => <EstadoDispositivoChip estado={d.estado ?? "activo"} label={d.estado_display ?? "Activo"} /> },
    {
      id: "ubicacion", header: "Ubicación", width: 150,
      render: (d) => { const chip = LOCATION_CHIPS[locations[String(d.id)]] ?? PENDING_CHIP; return <StateChip label={chip.label} color={chip.color} />; },
    },
  ];
  const actions = (d: Device) => (
    <RowActions>
      <RowAction label={`Ver en mapa ${d.name}`} icon={<LocationOnIcon fontSize="small" />} disabled={!focusable[String(d.id)]}
        onClick={() => focusRef.current(String(d.id))} />
      <LinkAction label={`Ver dispositivo ${d.name}`} href={d.detail_url} />
    </RowActions>
  );
  return (
    <>
      <link rel="stylesheet" href={LEAFLET_CSS} integrity={LEAFLET_CSS_SRI} crossOrigin="anonymous" />
      <Stack spacing={2}>
        <PageHeader title="Mapa de dispositivos" subtitle={SUBTITLE} />
        <FilterBar
          fields={SEARCH_FIELDS}
          value={applied}
          onChange={(v) => onBusqueda?.(v.find((a) => a.field === "busqueda")?.value ?? "")}
          resultCount={`${ready ? filtered.length : devices.length} ${(ready ? filtered.length : devices.length) === 1 ? "dispositivo" : "dispositivos"}`}
        />
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between", mb: 2 }}>
            <Typography id="map-status" variant="body2" color="text.secondary" role="status" aria-live="polite">{statusText}</Typography>
            <Button id="map-fit" variant="outlined" disabled={!ready || markerCount === 0} onClick={() => fitAll.current()}>Ver todos</Button>
          </Stack>
          <Box id="dispositivos-map" ref={container} title="Mapa de dispositivos" aria-label="Mapa de dispositivos"
            data-focus-device={String(data.initial_device)}
            sx={{ height: 420, borderRadius: 1, overflow: "hidden", position: "relative", zIndex: 0, isolation: "isolate" }} />
        </Paper>
        <Box sx={{ "& tbody tr:has([data-selected='true']) td": { bgcolor: "action.selected" } }}>
          <DataTable
            aria-label="Dispositivos en el mapa"
            columns={columns}
            rows={pageRows}
            getRowId={(d) => d.id}
            actions={actions}
            actionsWidth={124}
            minWidth={1102}
            emptyMessage={emptyMessage}
            pagination={{
              page: current - 1, rowsPerPage: PAGE_SIZE, count: source.length, rowsPerPageOptions: [PAGE_SIZE],
              onPageChange: (next) => setPage(next + 1),
            }}
          />
        </Box>
      </Stack>
    </>
  );
}

const versions = new WeakMap<object, number>();
let versionCount = 0;
const versionOf = (data: object) => { if (!versions.has(data)) versions.set(data, versionCount += 1); return String(versions.get(data)); };

export function Mapa() {
  const [search, setSearch] = useState(window.location.search);
  const state = useCdfPage(`${API}${search}`, mapaValid);
  const busqueda = new URLSearchParams(search).get("busqueda") ?? "";
  const onBusqueda = (value: string) => {
    const next = new URLSearchParams(search);
    if (value) next.set("busqueda", value); else next.delete("busqueda");
    next.delete("dispositivo");
    const qs = next.toString();
    window.history.pushState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    setSearch(qs ? `?${qs}` : "");
  };
  // Payload messages go out as snackbars inside the screen, so the frame gets none (no legacy toast list).
  const original = state.status === "ready" ? state.data : null;
  const frameState = state.status === "ready" ? { ...state, data: { ...state.data, messages: [] } } : state;
  return renderCdf(frameState, () => ({
    title: "Mapa de dispositivos", breadcrumb: null,
    content: original && <MapaContent key={versionOf(original)} data={original} busqueda={busqueda} onBusqueda={onBusqueda} />,
  }));
}
