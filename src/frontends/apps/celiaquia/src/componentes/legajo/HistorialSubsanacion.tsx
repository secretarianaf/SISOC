import { Fragment, type ReactNode } from "react";
import Typography from "@mui/material/Typography";
import { NoticeItem } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import type { LegajoDetalle } from "@sisoc/api";
import { ObservacionesSubsanacion } from "./ObservacionesSubsanacion";
import { SeccionLegajo } from "./SeccionLegajo";

type Evento = { clave: string; fecha: string; titulo: string; descripcion?: string; contenido?: ReactNode };

/**
 * Pedidos del equipo técnico y respuestas de la provincia, del más reciente al más antiguo.
 *
 * Este resumen muestra el último pedido técnico y su respuesta. RENAPER tiene
 * otra tarjeta: el motivo histórico compartido no identifica el pedido técnico
 * cuando lo escribió la validación de identidad.
 */
export function HistorialSubsanacion({ legajo }: { legajo: LegajoDetalle }) {
  const eventos: Evento[] = [];
  if (legajo.subsanacion_enviada_en) {
    eventos.push({
      clave: "respuesta",
      fecha: legajo.subsanacion_enviada_en,
      titulo: `Respuesta de la provincia · ${formatearFecha(legajo.subsanacion_enviada_en)}`,
      descripcion: "La provincia respondió a la subsanación pedida y la envió a revisión técnica.",
    });
  }
  if (legajo.tiene_subsanacion_tecnica_activa || legajo.subsanacion_solicitada_en) {
    const fecha = legajo.subsanacion_solicitada_en;
    const motivo = legajo.subsanacion_tecnica_motivo
      ?? (legajo.subsanacion_tipo === "RENAPER" ? null : legajo.subsanacion_motivo);
    eventos.push({
      clave: "pedido",
      fecha: fecha ?? "",
      titulo: fecha ? `Subsanación pedida · ${formatearFecha(fecha)}` : "Subsanación pedida",
      contenido: (
        <ObservacionesSubsanacion
          observaciones={legajo.subsanacion_tecnica_observaciones}
          motivo={motivo}
        />
      ),
    });
  }
  eventos.sort((a, b) => b.fecha.localeCompare(a.fecha));

  return (
    <SeccionLegajo
      titulo="Historial de subsanación"
      subtitulo="Pedidos del equipo técnico y respuestas de la provincia, del más reciente al más antiguo."
    >
      {eventos.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Todavía no se pidió ninguna subsanación.
        </Typography>
      ) : (
        eventos.map((e) => (
          <Fragment key={e.clave}>
            <NoticeItem title={e.titulo} description={e.descripcion} />
            {e.contenido}
          </Fragment>
        ))
      )}
    </SeccionLegajo>
  );
}
