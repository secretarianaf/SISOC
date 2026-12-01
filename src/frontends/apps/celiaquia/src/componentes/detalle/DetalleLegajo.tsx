import Stack from "@mui/material/Stack";
import { NextStepAlert, NoticeItem } from "@sisoc/ui/ds";
import type { Legajo } from "@sisoc/api";
import { puedeComentarTecnico, puedeGestionarDocumentacion, puedeResponderSubsanacion } from "../../dominio/permisos";
import type { Rol } from "../../dominio/permisos";
import { proximoPasoLegajo } from "../../dominio/proximoPaso";
import { ArchivosLegajo } from "../ArchivosLegajo";
import { RespuestaSubsanacion } from "../RespuestaSubsanacion";
import { ComentariosTecnicos } from "../legajo/ComentariosTecnicos";
import { DatosPersonales } from "../legajo/DatosPersonales";
import { EstadoLegajo } from "../legajo/EstadoLegajo";
import { HistorialSubsanacion } from "../legajo/HistorialSubsanacion";
import { SeccionLegajo } from "../legajo/SeccionLegajo";

const esNacion = (rol: Rol) => rol === "coordinacion" || rol === "tecnico";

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
  legajo: Legajo;
  estadoExpediente: string;
  rol: Rol;
  revisando: boolean;
  onCancelar: () => void;
  onSubsanacionConfirmada: () => void;
}) {
  const revision = legajo.revision_tecnico ?? "PENDIENTE";
  const archivos = legajo.archivos ?? [];
  const proximo = proximoPasoLegajo({ rol, estadoExpediente, legajo });
  const respondeSubsanacion = puedeResponderSubsanacion(rol, estadoExpediente, revision);
  const editaDocumentacion = puedeGestionarDocumentacion(rol, estadoExpediente);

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

  const alerta = proximo ? <NextStepAlert {...proximo} /> : null;

  if (esNacion(rol)) {
    return (
      <Stack spacing={3}>
        {alerta}
        <EstadoLegajo legajo={legajo} />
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

  if (respondeSubsanacion) {
    return (
      <Stack spacing={3}>
        {alerta}
        <SeccionLegajo titulo="Observaciones" subtitulo="Lo que hay que corregir, según el equipo técnico.">
          <NoticeItem
            title="Subsanación pedida"
            description={legajo.subsanacion_motivo || "Sin motivo registrado."}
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
