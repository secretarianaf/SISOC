import Typography from "@mui/material/Typography";
import { NoticeItem } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import type { Legajo } from "@sisoc/api";
import { SeccionLegajo } from "./SeccionLegajo";

type Evento = { clave: string; fecha: string; titulo: string; descripcion: string };

/**
 * Pedidos del equipo técnico y respuestas de la provincia, del más reciente al más antiguo.
 *
 * El API del legajo solo entrega el último pedido y la última respuesta (`subsanacion_*`):
 * se dibujan esos dos eventos. El historial completo necesita `legajos/{id}/subsanaciones/`,
 * que el cliente de `@sisoc/api` todavía no expone.
 */
export function HistorialSubsanacion({ legajo }: { legajo: Legajo }) {
  const eventos: Evento[] = [];
  if (legajo.subsanacion_enviada_en) {
    eventos.push({
      clave: "respuesta",
      fecha: legajo.subsanacion_enviada_en,
      titulo: `Respuesta de la provincia · ${formatearFecha(legajo.subsanacion_enviada_en)}`,
      descripcion: "La provincia respondió a la subsanación pedida y la envió a revisión técnica.",
    });
  }
  if (legajo.subsanacion_solicitada_en) {
    eventos.push({
      clave: "pedido",
      fecha: legajo.subsanacion_solicitada_en,
      titulo: `Subsanación pedida · ${formatearFecha(legajo.subsanacion_solicitada_en)}`,
      descripcion: legajo.subsanacion_motivo || "Sin motivo registrado.",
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
        eventos.map((e) => <NoticeItem key={e.clave} title={e.titulo} description={e.descripcion} />)
      )}
    </SeccionLegajo>
  );
}
