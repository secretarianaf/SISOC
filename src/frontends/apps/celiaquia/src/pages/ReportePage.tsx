import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { mensajeDeError } from "@sisoc/api";
import type { ReporteCaso } from "@sisoc/api";
import { formatearFecha } from "@sisoc/ui";
import { DataTable, FilterBar, PageHeader, StatCard, StateChip } from "@sisoc/ui/ds";
import type { AppliedFilterValue, DataTableColumn, FilterField } from "@sisoc/ui/ds";
import { api } from "../api";
import { GrupoBarras } from "../componentes/reporte/GrupoBarras";
import { itemsBarra } from "../componentes/reporte/itemsBarra";
import {
  estadoCruce,
  estadoCupo,
  estadoDocumentacion,
  estadoRevision,
} from "../dominio/estados";
import { ReporteCanonicoPage } from "./ReporteCanonicoPage";

type Filtros = Record<string, string>;

const REVISION = ["PENDIENTE", "APROBADO", "RECHAZADO", "SUBSANAR", "SUBSANADO"];
const SINTYS = ["SIN_CRUCE", "MATCH", "NO_MATCH"];
const CUPO = ["NO_EVAL", "DENTRO", "FUERA"];

const opciones = (codigos: string[], etiqueta: (c: string) => string) =>
  codigos.map((c) => ({ value: c, label: etiqueta(c) }));

/**
 * Reporte por provincias (/v2). Todos los números los calcula `reporte_service`
 * en el back, el mismo que usa la pantalla Django: acá no se suma ni se promedia
 * nada, solo se escala cada grupo de barras a su propio máximo.
 *
 * Con `canonical` delega en la pantalla canónica (tema anterior), que no cambia.
 */
export function ReportePage({ canonical = false }: { canonical?: boolean } = {}) {
  return canonical ? <ReporteCanonicoPage canonical /> : <ReporteDs />;
}

const columnas: DataTableColumn<ReporteCaso>[] = [
  {
    id: "persona",
    header: "Persona",
    render: (c) => (
      <Box>
        <Typography variant="body2">{c.ciudadano}</Typography>
        <Typography variant="caption" color="text.secondary">
          {c.documento}
        </Typography>
      </Box>
    ),
  },
  { id: "expediente", header: "Expediente", render: (c) => c.expediente_numero || `#${c.expediente_id}` },
  { id: "provincia", header: "Provincia", render: (c) => c.provincia },
  {
    id: "revision",
    header: "Revisión",
    render: (c) => {
      const e = estadoRevision(c.revision_tecnico);
      return <StateChip label={e.label} color={e.color} />;
    },
  },
  {
    id: "sintys",
    header: "Cruce SINTyS",
    render: (c) => {
      const e = estadoCruce(c.resultado_sintys);
      return <StateChip label={e.label} color={e.color} />;
    },
  },
  {
    id: "cupo",
    header: "Cupo",
    render: (c) => {
      const e = estadoCupo(c.estado_cupo);
      return <StateChip label={e.label} color={e.color} />;
    },
  },
  {
    id: "documentacion",
    header: "Documentación",
    render: (c) => {
      const e = estadoDocumentacion(c.archivos_ok);
      return <StateChip label={e.label} color={e.color} />;
    },
  },
  { id: "alta", header: "Alta", render: (c) => formatearFecha(c.creado_en) },
];

function ReporteDs() {
  const [aplicados, setAplicados] = useState<Filtros>({});
  const [page, setPage] = useState(1);

  const consulta = useQuery({
    queryKey: ["reporte", aplicados, page],
    queryFn: () =>
      api.reporte.obtener({
        ...Object.fromEntries(Object.entries(aplicados).filter(([, v]) => v !== "")),
        provincia: aplicados.provincia ? Number(aplicados.provincia) : undefined,
        page,
      }),
  });

  if (consulta.isPending) {
    return (
      <Box role="status" sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress aria-label="Cargando" />
      </Box>
    );
  }
  if (consulta.isError) {
    return <Alert severity="error">{mensajeDeError(consulta.error)}</Alert>;
  }

  const r = consulta.data;

  const campos: FilterField[] = [
    ...(r.es_usuario_provincial
      ? []
      : [
          {
            id: "provincia",
            label: "Provincia",
            type: "select" as const,
            options: r.provincias.map((p) => ({ value: String(p.id), label: String(p.nombre) })),
          },
        ]),
    { id: "fecha_desde", label: "Desde", placeholder: "aaaa-mm-dd" },
    { id: "fecha_hasta", label: "Hasta", placeholder: "aaaa-mm-dd" },
    { id: "expediente_numero", label: "Expediente" },
    { id: "documento_persona", label: "Documento" },
    {
      id: "revision_tecnico",
      label: "Revisión técnica",
      type: "select",
      options: opciones(REVISION, (c) => estadoRevision(c).label),
    },
    {
      id: "resultado_sintys",
      label: "Cruce SINTyS",
      type: "select",
      options: opciones(SINTYS, (c) => estadoCruce(c).label),
    },
    {
      id: "estado_cupo",
      label: "Cupo",
      type: "select",
      options: opciones(CUPO, (c) => estadoCupo(c).label),
    },
  ];

  const valorFiltros: AppliedFilterValue[] = Object.entries(aplicados)
    .filter(([, value]) => value !== "")
    .map(([field, value]) => ({ field, value }));

  const cambiarFiltros = (nuevos: AppliedFilterValue[]) => {
    setAplicados(Object.fromEntries(nuevos.map((f) => [f.field, f.value])));
    setPage(1);
  };

  const aprobados = r.clasificacion_aprobados as { total?: unknown; items?: Record<string, unknown>[] };

  return (
    <>
      <PageHeader
        title="Reporte por provincias"
        subtitle="Casos, cruces y cupo, con los filtros que elijas"
        breadcrumbs={[{ label: "Expedientes", href: "/expedientes" }, { label: "Reporte" }]}
      />

      <Stack spacing={3}>
        <FilterBar fields={campos} value={valorFiltros} onChange={cambiarFiltros} />

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard volanta="Casos" value={r.total_casos.toLocaleString("es-AR")} color="primary" />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard
              volanta="Documentación completa"
              value={r.casos_documentos_ok.toLocaleString("es-AR")}
              reference={`${r.porcentaje_documentos_ok}% de los casos`}
              color="success"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard
              volanta="Documentación incompleta"
              value={r.casos_documentos_incompletos.toLocaleString("es-AR")}
              reference={`${r.porcentaje_documentos_incompletos}% de los casos`}
              color="warning"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard
              volanta="Con comentarios"
              value={r.casos_con_comentarios.toLocaleString("es-AR")}
              color="info"
            />
          </Grid>
        </Grid>

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 4 }}>
            <GrupoBarras
              titulo="Por provincia"
              subtitulo="Casos de cada provincia"
              items={itemsBarra(r.expedientes_por_provincia, ["nombre", "label", "provincia"])}
              vacio="Sin datos."
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <GrupoBarras
              titulo="Por rol de las personas aprobadas"
              subtitulo={`Total: ${String(aprobados.total ?? 0)}`}
              items={itemsBarra(aprobados.items ?? [], ["label"])}
              vacio="Sin personas aprobadas."
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <GrupoBarras
              titulo="Por mes"
              subtitulo="Tendencia mensual"
              items={itemsBarra(r.tendencia_mensual, ["label", "mes"])}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <GrupoBarras titulo="Revisión técnica" items={itemsBarra(r.resumen_validacion, ["label"])} />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <GrupoBarras titulo="Cruce SINTyS" items={itemsBarra(r.resumen_sintys, ["label"])} />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <GrupoBarras titulo="Cupo" items={itemsBarra(r.resumen_cupo, ["label"])} />
          </Grid>
        </Grid>

        <Box>
          <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
            Detalle
          </Typography>
          <DataTable
            aria-label="Detalle de casos"
            columns={columnas}
            rows={r.casos}
            getRowId={(c) => c.id}
            minWidth={980}
            emptyMessage="No hay casos para los filtros aplicados."
            pagination={{
              page: Math.max(0, r.page - 1),
              rowsPerPage: r.page_size,
              rowsPerPageOptions: [r.page_size],
              count: r.total_casos,
              onPageChange: (p) => setPage(p + 1),
            }}
          />
        </Box>
      </Stack>
    </>
  );
}
