import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Grid from "@mui/material/Grid";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import DashboardIcon from "@mui/icons-material/Dashboard";
import { mensajeDeError } from "@sisoc/api";
import { PageHeader, SectionHeader, StatCard } from "@sisoc/ui/ds";
import { api } from "../api";
import { GrupoBarras } from "../componentes/reporte/GrupoBarras";
import { itemsBarra } from "../componentes/reporte/itemsBarra";
import type { ItemBarra } from "../componentes/reporte/itemsBarra";
import { ReporteCanonicoPage } from "./ReporteCanonicoPage";

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];
const ABREVIATURAS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Revisiones que el Figma agrupa en "En revisión". */
const EN_REVISION = ["PENDIENTE", "SUBSANAR", "SUBSANADO"];

/** Rótulos de "Aprobados por rol", por código del back (`clasificacion_aprobados`). */
const ROLES: Record<string, string> = {
  beneficiario: "Recibe la prestación",
  doble_rol: "Recibe y es responsable",
  responsable: "Solo responsable",
};

const ANIOS = 5;
const TOP_PROVINCIAS = 6;

/** "oct 2026" -> "Octubre"; si el rótulo no tiene esa forma, se deja tal cual. */
const nombreDeMes = (label: string) => {
  const indice = ABREVIATURAS.indexOf(label.trim().slice(0, 3).toLowerCase());
  return indice >= 0 ? MESES[indice] : label;
};

const sinPorcentaje = (items: ItemBarra[]): ItemBarra[] => items.map(({ label, count }) => ({ label, count }));

/**
 * Reporte por provincias (/v2). Resumen de Figma: selects de Provincia y Período,
 * cuatro stat cards y tres grupos de barras. Los números los calcula
 * `reporte_service` en el back, el mismo que usa la pantalla Django: acá solo se
 * escala cada grupo a su máximo (y se suman las tres revisiones de "En revisión").
 *
 * Con `canonical` delega en la pantalla canónica (tema anterior), que no cambia.
 */
export function ReportePage({ canonical = false }: { canonical?: boolean } = {}) {
  return canonical ? <ReporteCanonicoPage canonical /> : <ReporteDs />;
}

function ReporteDs() {
  const anioActual = new Date().getFullYear();
  const [provincia, setProvincia] = useState("");
  // Entrada histórica de /v2 (fijada en canonicalReport.test): sin período, todo el histórico.
  const [anio, setAnio] = useState("");

  const consulta = useQuery({
    queryKey: ["reporte", provincia, anio],
    queryFn: () =>
      api.reporte.obtener({
        provincia: provincia ? Number(provincia) : undefined,
        fecha_desde: anio ? `${anio}-01-01` : undefined,
        fecha_hasta: anio ? `${anio}-12-31` : undefined,
        page: 1,
      }),
    // Al cambiar un select, se sigue mostrando el resumen anterior hasta que llega el nuevo.
    placeholderData: (previo) => previo,
  });

  const r = consulta.data;

  const filtros = (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      {r && !r.es_usuario_provincial ? (
        <TextField
          select
          size="small"
          label="Provincia"
          value={provincia}
          onChange={(e) => setProvincia(e.target.value)}
          sx={{ minWidth: 200 }}
          slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
        >
          <MenuItem value="">Todas</MenuItem>
          {r.provincias.map((p) => (
            <MenuItem key={String(p.id)} value={String(p.id)}>
              {String(p.nombre)}
            </MenuItem>
          ))}
        </TextField>
      ) : null}
      <TextField
        select
        size="small"
        label="Período"
        value={anio}
        onChange={(e) => setAnio(e.target.value)}
        sx={{ minWidth: 140 }}
        slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
      >
        <MenuItem value="">Todos</MenuItem>
        {Array.from({ length: ANIOS }, (_, i) => String(anioActual - i)).map((a) => (
          <MenuItem key={a} value={a}>
            {a}
          </MenuItem>
        ))}
      </TextField>
    </Stack>
  );

  const encabezado = (
    <PageHeader
      title="Reporte por provincias"
      subtitle="Celiaquía · legajos de todas las provincias"
      icon={<DashboardIcon />}
      backTo="/expedientes"
      status={filtros}
    />
  );

  if (consulta.isPending) {
    return (
      <Box role="status" sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress aria-label="Cargando" />
      </Box>
    );
  }
  if (consulta.isError || !r) {
    return <Alert severity="error">{mensajeDeError(consulta.error)}</Alert>;
  }

  const numero = (n: number) => n.toLocaleString("es-AR");
  const validacion = itemsBarra(r.resumen_validacion, ["label"]);
  const codigos = r.resumen_validacion as { code?: unknown }[];
  const aprobados = r.resumen_validacion.findIndex((f) => f.code === "APROBADO");
  const enRevision = codigos.reduce(
    (suma, f, i) => (EN_REVISION.includes(String(f.code)) ? suma + validacion[i].count : suma),
    0,
  );
  const porProvincia = sinPorcentaje(
    itemsBarra(r.expedientes_por_provincia, ["nombre", "label", "provincia"]),
  )
    .sort((a, b) => b.count - a.count)
    .slice(0, TOP_PROVINCIAS);
  const clasif = r.clasificacion_aprobados as { items?: Record<string, unknown>[] };
  const porRol = sinPorcentaje(
    (clasif.items ?? []).map((fila) => {
      const [item] = itemsBarra([fila], ["label"]);
      return { ...item, label: ROLES[String(fila.code)] ?? item.label };
    }),
  );
  const porMes = sinPorcentaje(itemsBarra(r.tendencia_mensual, ["label", "mes"])).map((i) => ({
    ...i,
    label: nombreDeMes(i.label),
  }));
  const porcentajeAprobados = aprobados >= 0 ? validacion[aprobados].percentage : undefined;

  return (
    <>
      {encabezado}

      <SectionHeader title="Resumen" subtitle={anio ? `Legajos de todas las provincias en ${anio}.` : "Legajos de todas las provincias."} />

      <Stack spacing={3}>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard
              volanta="Legajos"
              value={numero(r.total_casos)}
              reference={`en ${cantidadProvincias(r.expedientes_por_provincia.length)}`}
              color="primary"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard
              volanta="Aprobados"
              value={aprobados >= 0 ? numero(validacion[aprobados].count) : "—"}
              reference={porcentajeAprobados === undefined ? undefined : `${porcentajeAprobados} % del total`}
              color="success"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard
              volanta="En revisión"
              value={numero(enRevision)}
              reference="pendientes y en subsanación"
              color="warning"
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard
              volanta="Documentación completa"
              value={`${r.porcentaje_documentos_ok} %`}
              reference="de los legajos"
              color="warning"
            />
          </Grid>
        </Grid>

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 6 }}>
            <GrupoBarras
              titulo="Legajos por provincia"
              subtitulo="Las 6 provincias con más legajos."
              items={porProvincia}
              vacio="Sin datos."
            />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <GrupoBarras
              titulo="Aprobados por rol"
              subtitulo="Las personas solo responsables no ocupan cupo."
              items={porRol}
              vacio="Sin personas aprobadas."
            />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <GrupoBarras titulo="Actividad mensual" subtitulo="Legajos creados por mes." items={porMes} />
          </Grid>
        </Grid>
      </Stack>
    </>
  );
}

const cantidadProvincias = (n: number) => `${n} ${n === 1 ? "provincia" : "provincias"}`;
