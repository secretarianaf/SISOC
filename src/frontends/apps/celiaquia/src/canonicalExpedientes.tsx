import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Alert, Box, Button, Chip, Link, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TableSortLabel, TextField, Typography } from "@mui/material";
import { leerCookie } from "@sisoc/api";

export const CANONICAL_EXPEDIENTES_PATH = "/celiaquia/expedientes/";
type Choice = { value: string; label: string };
type FilterField = { name: string; label: string; type: string; choices?: Choice[] };
type FilterItem = { field: string; op: string; value: string };
type Person = { id: number; name: string };
type Action = { label: string; url: string; method: "GET" | "POST" | "DELETE" };
type Row = {
  tiene_novedad?: boolean;
  id: number; numero: string; fecha: string; provincia: string; estado: string;
  subsanar: number; subsanado: number; tecnicos: Person[]; can_assign: boolean;
  excel: { url: string; cargado_por: string | null; procesado_por: string | null } | null;
  actions: Action[]; urls: { detail: string; assign: string };
};
type Data = {
  version: number; title: string; create_url: string | null; show_tecnicos: boolean;
  show_excel: boolean; show_audit: boolean; tecnicos: Person[]; rows: Row[];
  filters: { fields: FilterField[]; operators: Record<string, string[]>; defaultOperators: Record<string, string> };
};

function internal(url: string) {
  if (!url.startsWith("/") || url.startsWith("//") || url.includes("\\")) throw new Error("URL de navegación inválida.");
  return url;
}

function initialFilters(): { logic: string; items: FilterItem[] } {
  try {
    const value = JSON.parse(new URLSearchParams(window.location.search).get("filters") ?? "{}");
    return { logic: value.logic === "OR" ? "OR" : "AND", items: Array.isArray(value.items) ? value.items : [] };
  } catch {
    return { logic: "AND", items: [] };
  }
}

const OP_LABELS: Record<string, string> = {
  contains: "Contiene", ncontains: "No contiene", eq: "Igual a", ne: "Distinto de", gt: "Mayor que", lt: "Menor que", empty: "Vacío",
};

function Filters({ data }: { data: Data }) {
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");
  const [filters, setFilters] = useState(initialFilters);
  const fields = data.filters.fields;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const params = new URLSearchParams(window.location.search);
    params.delete("q"); params.delete("filters"); params.delete("page");
    if (query) params.set("q", query);
    if (filters.items.length) params.set("filters", JSON.stringify(filters));
    window.location.assign(CANONICAL_EXPEDIENTES_PATH + (params.size ? `?${params}` : ""));
  };
  const update = (index: number, item: FilterItem) => setFilters((previous) => ({ ...previous, items: previous.items.map((old, i) => i === index ? item : old) }));
  const nativeSelect = { select: { native: true }, inputLabel: { shrink: true } };
  const removeAt = (index: number) => setFilters({ ...filters, items: filters.items.filter((_, i) => i !== index) });
  return <Box component="form" onSubmit={submit} aria-label="Buscar y filtrar expedientes" sx={{ display: "flex", gap: 1.5, alignItems: "flex-end", flexWrap: "wrap", my: 2 }}>
    <TextField label="Buscar" type="search" size="small" value={query} onChange={(e) => setQuery(e.target.value)} />
    <TextField select label="Combinar filtros" size="small" value={filters.logic} onChange={(e) => setFilters({ ...filters, logic: e.target.value })} slotProps={nativeSelect}>
      <option value="AND">Todas las condiciones</option><option value="OR">Cualquier condición</option>
    </TextField>
    {filters.items.map((item, index) => {
      const field = fields.find((candidate) => candidate.name === item.field);
      if (!field) return <Alert key={index} severity="warning" role="alert" action={<Button type="button" color="inherit" size="small" onClick={() => removeAt(index)}>Quitar</Button>}>Filtro no disponible: {item.field}.</Alert>;
      return <Paper key={index} component="fieldset" variant="outlined" sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "flex-end", p: 1.5, m: 0 }}>
        <Typography component="legend" variant="subtitle2" sx={{ px: 0.5 }}>Condición {index + 1}</Typography>
        <TextField select label="Campo" size="small" value={item.field} slotProps={nativeSelect} onChange={(e) => {
          const next = fields.find((candidate) => candidate.name === e.target.value)!;
          update(index, { field: next.name, op: data.filters.defaultOperators[next.type], value: "" });
        }}>{fields.map((candidate) => <option key={candidate.name} value={candidate.name}>{candidate.label}</option>)}</TextField>
        <TextField select label="Operador" size="small" value={item.op} slotProps={nativeSelect} onChange={(e) => update(index, { ...item, op: e.target.value })}>{data.filters.operators[field.type].map((op) => <option key={op} value={op}>{OP_LABELS[op] ?? op}</option>)}</TextField>
        {item.op !== "empty" && (field.choices
          ? <TextField select label="Valor" size="small" value={item.value} slotProps={nativeSelect} onChange={(e) => update(index, { ...item, value: e.target.value })}>
            <option value="">Seleccionar</option>{field.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </TextField>
          : <TextField label="Valor" size="small" type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} value={item.value}
            slotProps={field.type === "date" ? { inputLabel: { shrink: true } } : undefined} onChange={(e) => update(index, { ...item, value: e.target.value })} />)}
        <Button type="button" variant="outlined" color="inherit" size="small" onClick={() => removeAt(index)}>Quitar condición {index + 1}</Button>
      </Paper>;
    })}
    {fields.length > 0 && <Button type="button" variant="outlined" onClick={() => setFilters({ ...filters, items: [...filters.items, { field: fields[0].name, op: data.filters.defaultOperators[fields[0].type], value: "" }] })}>Agregar filtro</Button>}
    <Button type="submit" variant="contained">Buscar</Button>
    <Link href={CANONICAL_EXPEDIENTES_PATH} sx={{ alignSelf: "center" }}>Limpiar filtros</Link>
  </Box>;
}

export function CanonicalExpedientesList() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [sort, setSort] = useState<{ field: "id" | "numero" | "fecha" | "provincia" | "estado"; ascending: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(window.location.pathname + window.location.search, { credentials: "same-origin", headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`No se pudo cargar el listado (${response.status}).`);
        const body = await response.json() as Data;
        if (body.version !== 1 || !Array.isArray(body.rows) || !body.filters) throw new Error("El listado no es compatible con esta versión.");
        setData(body);
      }).catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudo cargar el listado."); });
    return () => controller.abort();
  }, []);
  const rows = useMemo(() => {
    if (!data) return [];
    if (!sort) return data.rows;
    return [...data.rows].sort((left, right) => {
      const a = left[sort.field], b = right[sort.field];
      const result = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "es", { numeric: true });
      return sort.ascending ? result : -result;
    });
  }, [data, sort]);

  const mutate = async (url: string, method: "POST" | "DELETE", body?: URLSearchParams) => {
    if (pending || uncertain) return;
    setPending(true); setError("");
    const request = async (target: string) => {
      const response = await fetch(internal(target), { method, credentials: "same-origin", headers: {
        "X-CSRFToken": leerCookie("csrftoken") ?? "", "X-Requested-With": "XMLHttpRequest", ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      }, body });
      const result = await response.json();
      if (!response.ok || result.success === false) throw new Error(result.error ?? `La acción fue rechazada (${response.status}).`);
      return result;
    };
    try {
      if (method === "DELETE") {
        const preview = await request(url + (url.includes("?") ? "&" : "?") + "preview=1");
        const summary = preview.preview;
        if (!summary) throw new Error("No se pudo obtener la vista previa. No se eliminó ningún registro.");
        const detail = (summary.desglose_por_modelo ?? []).map((item: { modelo: string; cantidad: number; modo: string }) => `${item.modelo}: ${item.cantidad} (${item.modo})`).join("\n");
        if (!window.confirm(`¿Confirmar eliminación? Registros afectados: ${summary.total_afectados}\n${detail}`)) return;
      }
      await request(url);
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo confirmar el resultado. Recargue antes de reintentar.");
      // A transport failure after dispatch can have committed: never auto-retry.
      if (cause instanceof TypeError) setUncertain(true);
    } finally { setPending(false); }
  };
  if (!data) return <Box><Typography component="h1" variant="h5" gutterBottom>Expedientes de Celiaquía</Typography>{error ? <Alert severity="error">{error}</Alert> : <Typography role="status">Cargando…</Typography>}</Box>;
  const disabled = pending || uncertain;
  return <Box>
    <Typography component="h1" variant="h5" gutterBottom>{data.title}</Typography>
    <Stack component="nav" aria-label="Navegación de Celiaquía" direction="row" spacing={2} sx={{ mb: 1 }}>
      <Link href="/">Inicio</Link> <Link href="/reporter-provincias/">Reporte</Link>
    </Stack>
    {data.create_url && <Button variant="contained" href={internal(data.create_url)}>Nuevo expediente</Button>}
    <Filters data={data} />
    {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
    {uncertain && <Alert severity="warning" sx={{ mb: 1 }}>Resultado incierto. Recargue la página antes de volver a operar.</Alert>}
    <Typography sx={{ mb: 1 }}>{rows.length} expedientes</Typography>
    <TableContainer component={Paper} variant="outlined" tabIndex={0} role="region" aria-label="Listado de expedientes">
      <Table size="small" sx={{ minWidth: 800 }}><TableHead><TableRow>{([['id', 'ID'], ['numero', 'Número de expediente'], ['fecha', 'Fecha creación'], ['provincia', 'Provincia'], ['estado', 'Estado']] as const).map(([field, label]) => <TableCell component="th" key={field} scope="col" aria-sort={sort?.field === field ? sort.ascending ? "ascending" : "descending" : "none"}><TableSortLabel component="button" type="button" active={sort?.field === field} direction={sort?.field === field && !sort.ascending ? "desc" : "asc"} hideSortIcon onClick={() => setSort({ field, ascending: sort?.field === field ? !sort.ascending : true })} sx={{ font: "inherit", fontWeight: "inherit" }}>{label}</TableSortLabel></TableCell>)}
        {data.show_tecnicos && <TableCell component="th" scope="col">Técnico</TableCell>}{data.show_excel && <TableCell component="th" scope="col">Excel original</TableCell>}<TableCell component="th" scope="col">Acciones</TableCell>
      </TableRow></TableHead><TableBody>{rows.map((row) => <TableRow key={row.id}>
        <TableCell>{row.id}</TableCell><TableCell>{row.numero}{row.tiene_novedad && <> <Chip size="small" color="info" label="Novedad" /></>}</TableCell><TableCell>{new Date(row.fecha).toLocaleString("es-AR")}</TableCell><TableCell>{row.provincia}</TableCell>
        <TableCell>{row.estado}{row.subsanar > 0 && <div>{row.subsanar} a subsanar</div>}{row.subsanado > 0 && <div>{row.subsanado} subsanados</div>}</TableCell>
        {data.show_tecnicos && <TableCell>{row.can_assign && <Box component="form" sx={{ display: "flex", gap: 1, alignItems: "center", mb: 1 }} onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = new FormData(event.currentTarget); void mutate(row.urls.assign, "POST", new URLSearchParams({ tecnico_id: String(form.get("tecnico_id")) })); }}>
          <TextField select name="tecnico_id" size="small" disabled={disabled} defaultValue="" sx={{ minWidth: 180 }} slotProps={{ select: { native: true }, htmlInput: { required: true, "aria-label": `Técnico para expediente ${row.id}` } }}><option value="">Agregar técnico</option>{data.tecnicos.filter((person) => !row.tecnicos.some((activo) => activo.id === person.id)).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</TextField><Button type="submit" variant="outlined" disabled={disabled}>Asignar</Button>
        </Box>}{row.tecnicos.map((person) => <div key={person.id}>{person.name}{row.can_assign && row.tecnicos.length > 1 && <Button type="button" size="small" disabled={disabled} onClick={() => void mutate(`${row.urls.assign}?tecnico_id=${person.id}`, "DELETE")} aria-label={`Quitar ${person.name} del expediente ${row.id}`}>Quitar</Button>}</div>)}</TableCell>}
        {data.show_excel && <TableCell>{row.excel ? <><Link href={internal(row.excel.url)}>Excel original</Link>{data.show_audit && <><div>Cargado por {row.excel.cargado_por ?? "Carga sin usuario"}</div><div>{row.excel.procesado_por ? `Procesado por ${row.excel.procesado_por}` : "Sin procesamiento"}</div></>}</> : "-"}</TableCell>}
        <TableCell><Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", alignItems: "center" }}><Link href={internal(row.urls.detail)}>Ver</Link>{row.actions.map((action) => action.method === "GET" ? <Link key={action.label} href={internal(action.url)}>{action.label}</Link> : <Button type="button" size="small" variant="outlined" key={action.label} disabled={disabled} onClick={() => void mutate(action.url, action.method as "POST" | "DELETE")}>{action.label}</Button>)}</Stack></TableCell>
      </TableRow>)}</TableBody></Table>
      {rows.length === 0 && <Typography sx={{ p: 2 }}>No hay expedientes que coincidan con el filtro.</Typography>}
    </TableContainer>
  </Box>;
}
