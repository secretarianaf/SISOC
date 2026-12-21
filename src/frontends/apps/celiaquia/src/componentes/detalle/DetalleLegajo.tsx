import Stack from "@mui/material/Stack";
import { NextStepAlert, NoticeItem } from "@sisoc/ui/ds";
import type { LegajoDetalle } from "@sisoc/api";
import { esNacion, puedeComentarTecnico, puedeGestionarDocumentacion, puedeResponderSubsanacion } from "../../dominio/permisos";
import type { Rol } from "../../dominio/permisos";
import { proximoPasoLegajo } from "../../dominio/proximoPaso";
import { ArchivosLegajo } from "../ArchivosLegajo";
import { RespuestaSubsanacion } from "../RespuestaSubsanacion";
import { SubsanacionRenaper } from "./SubsanacionRenaper";
import { ComentariosTecnicos } from "../legajo/ComentariosTecnicos";
import { DatosPersonales } from "../legajo/DatosPersonales";
import { EstadoLegajo } from "../legajo/EstadoLegajo";
import { HistorialSubsanacion } from "../legajo/HistorialSubsanacion";
import { ObservacionesSubsanacion } from "../legajo/ObservacionesSubsanacion";
import { SeccionLegajo } from "../legajo/SeccionLegajo";


/**
 * Cuerpo de la página de un legajo (Figma): una tarjeta por sección.
 *
 * - Nación: próximo paso, estado, historial, comentarios, documentación, datos personales.
 * - Provincia con el legajo a subsanar: observaciones, datos, documentación original y
 *   "Tu respuesta" con su pie.
 * - Provincia en el resto de los casos: datos personales y documentación.
 *
 * El encabezado y las decisiones viven en la página (`useDecisionesLegajo`).
 */
export function DetalleLegajo({
  legajo,
  estadoExpediente,
  rol,
  revisando,
  onCancelar,
  onSubsanacionConfirmada,
}: {
  legajo: LegajoDetalle;
  estadoExpediente: string;
  rol: Rol;
  revisando: boolean;
  onCancelar: () => void;
  onSubsanacionConfirmada: () => void;
}) {
  const revision = legajo.revision_tecnico ?? "PENDIENTE";
  const archivos = legajo.archivos ?? [];
  const proximo = proximoPasoLegajo({ rol, estadoExpediente, legajo });
  const puedeResponderTecnica = puedeResponderSubsanacion(rol, estadoExpediente, revision);
  const tieneSubsanacionTecnica = legajo.tiene_subsanacion_tecnica_activa ?? legajo.subsanacion_tipo !== "RENAPER";
  const respondeSubsanacionTecnica = puedeResponderTecnica && tieneSubsanacionTecnica;
  const editaDocumentacion = puedeGestionarDocumentacion(rol, estadoExpediente);
  const renaperOnly = (legajo.estado_validacion_renaper ?? 0) === 3 && !tieneSubsanacionTecnica;
  const motivoTecnico = legajo.subsanacion_tecnica_motivo ?? (
    legajo.subsanacion_tipo === "RENAPER" ? null : legajo.subsanacion_motivo
  );
  const renaper = (
    <SubsanacionRenaper
      legajoId={legajo.id}
      expedienteId={legajo.expediente_id}
      estado={legajo.estado_validacion_renaper ?? 0}
      motivo={legajo.subsanacion_renaper_motivo ?? null}
      comentario={legajo.subsanacion_renaper_comentario ?? null}
      archivo={legajo.subsanacion_renaper_archivo ?? null}
      puedeResponder={legajo.puede_responder_subsanacion_renaper ?? false}
    />
  );

  const documentacion = (titulo: string, subtitulo: string) =>
    archivos.length > 0 ? (
      <SeccionLegajo titulo={titulo} subtitulo={subtitulo}>
        <ArchivosLegajo
          legajoId={legajo.id}
          expedienteId={legajo.expediente_id}
          archivos={archivos}
          deshabilitado={revisando}
          soloLectura={!editaDocumentacion}
        />
      </SeccionLegajo>
    ) : null;

  const alerta = proximo && !renaperOnly ? <NextStepAlert {...proximo} /> : null;

  if (esNacion(rol)) {
    return (
      <Stack spacing={3}>
        {alerta}
        <EstadoLegajo legajo={legajo} />
        {renaper}
        <HistorialSubsanacion legajo={legajo} />
        <ComentariosTecnicos legajoId={legajo.id} puedeComentar={puedeComentarTecnico(rol, estadoExpediente)} />
        {documentacion(
          "Documentación",
          "Originales cargados por la provincia. Los archivos de subsanación están en el historial.",
        )}
        <DatosPersonales legajo={legajo} subtitulo="Según el Excel del expediente." />
      </Stack>
    );
  }

  if (respondeSubsanacionTecnica) {
    return (
      <Stack spacing={3}>
        {alerta}
        {renaper}
        <SeccionLegajo titulo="Observaciones" subtitulo="Lo que hay que corregir, según el equipo técnico.">
          <NoticeItem title="Subsanación pedida" />
          <ObservacionesSubsanacion
            observaciones={legajo.subsanacion_tecnica_observaciones}
            motivo={motivoTecnico}
          />
        </SeccionLegajo>
        <DatosPersonales
          legajo={legajo}
          subtitulo="Según el Excel del expediente. Ya no se pueden editar: el expediente fue enviado."
        />
        {documentacion(
          "Documentación original",
          "Los originales no se reemplazan después del envío: las correcciones se suman como respuesta.",
        )}
        <RespuestaSubsanacion
          legajoId={legajo.id}
          expedienteId={legajo.expediente_id}
          observaciones={legajo.subsanacion_tecnica_observaciones ?? []}
          deshabilitado={revisando}
          onCancelar={onCancelar}
          onConfirmada={onSubsanacionConfirmada}
        />
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      {alerta}
      {renaper}
      <DatosPersonales
        legajo={legajo}
        subtitulo={
          editaDocumentacion
            ? "Según el Excel del expediente."
            : "Según el Excel del expediente. Ya no se pueden editar: el expediente fue enviado."
        }
      />
      {documentacion(
        "Documentación",
        editaDocumentacion
          ? "Podés cargarla y reemplazarla hasta confirmar el envío."
          : "Los originales no se reemplazan después del envío.",
      )}
    </Stack>
  );
}
