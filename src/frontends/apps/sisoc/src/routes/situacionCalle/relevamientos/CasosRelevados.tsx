import { useMemo, useState } from "react";
import VisibilityIcon from "@mui/icons-material/Visibility";
import SearchIcon from "@mui/icons-material/Search";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { DataTable, EMPTY_VALUE, StateChip, type DataTableColumn } from "@sisoc/ui/ds";

/** Cases card of the Relevamiento detail (`Sisoc/Caso row`, #3060). Filters run client side over the loaded cases. */
export type CasoRelevado = {
  id: string; codigo: string; persona_texto: string; estado: string; estado_display: string;
  es_formulario_menores: boolean; sin_entrevista_por_franja: boolean; relevador: string | null; cargado_completo: string; url: string;
};

const PAGE_SIZE = 15;
const ALL_PEOPLE = "Todas las personas";
const ESTADOS = [{ value: "", label: "Todos" }, { value: "completa", label: "Completa" }, { value: "rechazada", label: "Rechazada" }];

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function formulario(caso: CasoRelevado): string {
  if (caso.sin_entrevista_por_franja) return "Sin entrevista por edad";
  if (caso.estado === "rechazada") return "No aceptó responder";
  return caso.es_formulario_menores ? "Formulario de 14 a 17 años" : "Formulario de 18 años o más";
}

export function CasosRelevados({ casos }: { casos: CasoRelevado[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [estado, setEstado] = useState("");
  const [relevador, setRelevador] = useState("");
  const [page, setPage] = useState(0);

  const completos = casos.filter((c) => c.estado === "completa").length;
  const rechazados = casos.filter((c) => c.estado === "rechazada").length;
  const relevadores = useMemo(() => [...new Set(casos.flatMap((c) => (c.relevador ? [c.relevador] : [])))].sort(), [casos]);

  const needle = busqueda.trim().toLowerCase();
  const filtered = casos.filter((c) =>
    (!needle || c.codigo.toLowerCase().includes(needle)) && (!estado || c.estado === estado) && (!relevador || c.relevador === relevador));
  const filtering = Boolean(needle || estado || relevador);
  const visible = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const reset = (apply: () => void) => { apply(); setPage(0); };

  const columns: DataTableColumn<CasoRelevado>[] = [
    { id: "codigo", header: "Código", width: 130, render: (c) => c.codigo || EMPTY_VALUE },
    { id: "persona", header: "Persona", render: (c) => c.persona_texto || EMPTY_VALUE },
    {
      id: "formulario", header: "Formulario", width: 200, secondary: formulario,
      render: (c) => <StateChip color={c.estado === "completa" ? "success" : "neutral"} label={c.estado_display} />,
    },
    { id: "cargado", header: "Cargado", width: 140, render: (c) => c.cargado_completo || EMPTY_VALUE, secondary: (c) => c.relevador },
  ];

  return (
    <Paper variant="outlined" component="section" aria-labelledby="casos-relevados-titulo" sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Box>
          <Typography id="casos-relevados-titulo" variant="h6" component="h2">Casos relevados</Typography>
          <Typography variant="body2" color="text.secondary">
            {`${count(casos.length, "caso", "casos")}: ${count(completos, "completo", "completos")} y ${count(rechazados, "rechazado", "rechazados")}. Llegan a medida que el equipo sincroniza SISOC Mobile`}
          </Typography>
        </Box>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <TextField
            size="small" sx={{ flex: 1 }} placeholder="Buscá por código" value={busqueda}
            onChange={(e) => reset(() => setBusqueda(e.target.value))}
            slotProps={{
              htmlInput: { "aria-label": "Buscar caso por código" },
              input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> },
            }}
          />
          <TextField select size="small" label="Estado" sx={{ minWidth: 180 }} value={estado} onChange={(e) => reset(() => setEstado(e.target.value))}
            slotProps={{ select: { displayEmpty: true, renderValue: (v) => ESTADOS.find((o) => o.value === v)?.label ?? "Todos" }, inputLabel: { shrink: true } }}>
            {ESTADOS.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Relevador" sx={{ minWidth: 220 }} value={relevador} onChange={(e) => reset(() => setRelevador(e.target.value))}
            slotProps={{ select: { displayEmpty: true, renderValue: (v) => (v ? String(v) : ALL_PEOPLE) }, inputLabel: { shrink: true } }}>
            <MenuItem value="">{ALL_PEOPLE}</MenuItem>
            {relevadores.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
          </TextField>
        </Stack>
        <DataTable
          aria-label="Casos relevados" surface="none" columns={columns} rows={visible} getRowId={(c) => c.id}
          minWidth={882} actionsWidth={76}
          emptyMessage={filtering ? "Sin resultados" : "Todavía no llegaron casos: aparecen acá a medida que el equipo sincroniza SISOC Mobile."}
          actions={(c) => {
            const label = `Ver caso ${c.codigo || c.persona_texto}`;
            return (
              <Tooltip title={label}>
                <IconButton size="small" color="primary" component="a" href={c.url} aria-label={label}><VisibilityIcon fontSize="small" /></IconButton>
              </Tooltip>
            );
          }}
          pagination={{ page, rowsPerPage: PAGE_SIZE, count: filtered.length, onPageChange: setPage, rowsPerPageOptions: [PAGE_SIZE] }}
        />
      </Stack>
    </Paper>
  );
}
