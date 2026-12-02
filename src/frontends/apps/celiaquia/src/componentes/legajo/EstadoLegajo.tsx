import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { StateChip } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import type { Legajo } from "@sisoc/api";
import { estadoCruce, estadoCupo, estadoDocumentacion, estadoIdentidad, estadoRevision } from "../../dominio/estados";
import type { EstadoVisual } from "../../dominio/estados";
import { SeccionLegajo } from "./SeccionLegajo";

/** Sisoc/Legajo dimension: overline + chip + caption. */
function DimensionLegajo({ label, visual, detalle }: { label: string; visual: EstadoVisual; detalle?: string }) {
  return (
    <Stack spacing={0.5} sx={{ alignItems: "flex-start" }}>
      <Typography variant="overline" color="text.secondary">
        {label}
      </Typography>
      <StateChip label={visual.label} color={visual.color} />
      {detalle ? (
        <Typography variant="caption" color="text.secondary">
          {detalle}
        </Typography>
      ) : null}
    </Stack>
  );
}

/** Las cinco dimensiones del legajo: avanzan por separado, la tabla muestra solo la revisión. */
export function EstadoLegajo({ legajo }: { legajo: Legajo }) {
  const revision = legajo.revision_tecnico ?? "PENDIENTE";
  const archivos = legajo.archivos ?? [];
  const cargados = archivos.filter((a) => a.cargado).length;
  const documentacionCompleta = archivos.length > 0 ? cargados === archivos.length : legajo.archivos_ok;
  const sinValidar = (legajo.estado_validacion_renaper ?? 0) === 0;
  const sinCruce = (legajo.resultado_sintys ?? "SIN_CRUCE") === "SIN_CRUCE";
  const sinCupo = (legajo.estado_cupo ?? "NO_EVAL") === "NO_EVAL";

  const detalleRevision =
    revision === "SUBSANADO" && legajo.subsanacion_enviada_en
      ? `Respuesta del ${formatearFecha(legajo.subsanacion_enviada_en)}`
      : revision === "SUBSANAR" && legajo.subsanacion_solicitada_en
        ? `Pedida el ${formatearFecha(legajo.subsanacion_solicitada_en)}`
        : undefined;

  return (
    <SeccionLegajo
      titulo="Estado del legajo"
      subtitulo="Cinco dimensiones que avanzan por separado. La tabla del expediente muestra solo la revisión técnica."
    >
      <Grid container spacing={3}>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <DimensionLegajo
            label="Revisión técnica"
            visual={estadoRevision(legajo.revision_tecnico)}
            detalle={detalleRevision}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <DimensionLegajo
            label="Documentación"
            visual={estadoDocumentacion(documentacionCompleta)}
            detalle={archivos.length > 0 ? `${cargados} de ${archivos.length} archivos` : undefined}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <DimensionLegajo
            label="Identidad (RENAPER)"
            visual={estadoIdentidad(legajo.estado_validacion_renaper)}
            detalle={sinValidar ? "Validada antes de aprobar" : undefined}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <DimensionLegajo
            label="Cruce SINTyS"
            visual={estadoCruce(legajo.resultado_sintys)}
            detalle={sinCruce ? "Se cruza al subir el Excel de cruce" : legajo.observacion_cruce || undefined}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <DimensionLegajo
            label="Cupo"
            visual={estadoCupo(legajo.estado_cupo)}
            detalle={sinCupo ? "Se asigna en el cruce" : undefined}
          />
        </Grid>
      </Grid>
    </SeccionLegajo>
  );
}
