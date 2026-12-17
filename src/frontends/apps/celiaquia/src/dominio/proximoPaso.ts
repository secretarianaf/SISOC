import type { Legajo } from "@sisoc/api";
import type { NextStepKind } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
import { comoEstado } from "./estados";
import { esNacion } from "./permisos";
import type { Rol } from "./permisos";

/**
 * Next-step notice (modulo-celiaquia.md, "Próximo paso por rol").
 *
 * Pure functions: the notice is derived from role, state and the data already
 * loaded, never from a request of its own. Where the design calls for an action
 * the product does not offer yet (Finalizar), the text avoids promising it.
 */
export type ProximoPaso = {
  kind: NextStepKind;
  title: string;
  description?: string;
  blockers?: string[];
};

/** What the sender loses on confirming (modulo-celiaquia.md, "Diálogos", Confirmar envío). One copy for the dialogs and the notice. */
export const AVISO_DESPUES_DEL_ENVIO =
  "Después del envío ya no vas a poder eliminar legajos, editar datos personales ni reemplazar documentos: las correcciones se piden por subsanación.";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export type ContextoExpediente = {
  rol: Rol;
  estado: string;
  legajos: Legajo[];
  /** Filas del Excel que no se pudieron importar. */
  registrosErroneos: number;
};

/** What stops Provincia from confirming the submission, when it can be derived from the data. */
export function bloqueosDeEnvio(legajos: Legajo[], registrosErroneos: number): string[] {
  const bloqueos: string[] = [];
  if (registrosErroneos > 0) {
    bloqueos.push(`${plural(registrosErroneos, "registro con errores", "registros con errores")} por corregir`);
  }
  const sinDocumentacion = legajos.filter((l) => l.archivos_ok === false).length;
  if (sinDocumentacion > 0) {
    bloqueos.push(
      `${plural(sinDocumentacion, "legajo sin la documentación obligatoria", "legajos sin la documentación obligatoria")}`,
    );
  }
  return bloqueos;
}

export function proximoPasoExpediente({ rol, estado, legajos, registrosErroneos }: ContextoExpediente): ProximoPaso | null {
  const nacion = esNacion(rol);
  const aSubsanar = legajos.filter((l) => l.revision_tecnico === "SUBSANAR").length;
  const subsanados = legajos.filter((l) => l.revision_tecnico === "SUBSANADO").length;
  const pendientes = legajos.filter((l) => (l.revision_tecnico ?? "PENDIENTE") === "PENDIENTE").length;

  // Typed switch: a misspelled state in a `case` fails typecheck.
  switch (comoEstado(estado)) {
    case "EN_ESPERA": {
      if (rol === "provincia") {
        const sinDocumentacion = legajos.filter((l) => l.archivos_ok === false).length;
        if (registrosErroneos > 0 || sinDocumentacion > 0) {
          const pasos = [
            registrosErroneos > 0
              ? `${registrosErroneos === 1 ? "Corregí o eliminá el registro con errores" : `Corregí o eliminá los ${registrosErroneos} registros con errores`}`
              : "",
            sinDocumentacion > 0 ? `cargá la documentación obligatoria de ${plural(sinDocumentacion, "legajo", "legajos")}` : "",
          ].filter(Boolean);
          const frase = pasos.join(" y ");
          return {
            kind: "blocked",
            title: "Próximo paso: resolvé lo pendiente para confirmar el envío",
            description: `${frase.charAt(0).toUpperCase()}${frase.slice(1)}.`,
          };
        }
        return {
          kind: "advance",
          title: "Próximo paso: confirmá el envío",
          description: `${plural(legajos.length, "legajo con la documentación completa", "legajos con la documentación completa")}. ${AVISO_DESPUES_DEL_ENVIO}`,
        };
      }
      return {
        kind: "other-role",
        title: "Próximo paso: la provincia tiene que confirmar el envío",
        description: "Puede corregir legajos y documentación hasta confirmar el envío.",
      };
    }
    case "CONFIRMACION_DE_ENVIO":
      if (rol === "coordinacion") {
        return {
          kind: "advance",
          title: "Próximo paso: recepcioná el expediente",
          description: "Recepcionalo desde la bandeja para poder asignar el equipo técnico.",
        };
      }
      return {
        kind: "other-role",
        title: "Próximo paso: Nación tiene que recepcionar el expediente",
        description:
          "Ya no podés editar legajos ni documentación. Si hace falta corregir algo, Nación lo pide por subsanación.",
      };
    case "RECEPCIONADO":
      if (rol === "coordinacion") {
        return {
          kind: "advance",
          title: "Próximo paso: asigná el equipo técnico",
          description: "Asignalo desde la bandeja, con Asignar equipo técnico. Después, el equipo revisa los legajos.",
        };
      }
      return { kind: "other-role", title: "Próximo paso: Nación tiene que asignar el equipo técnico" };
    case "ASIGNADO": {
      if (rol === "provincia") {
        if (aSubsanar > 0) {
          return {
            kind: "blocked",
            title: "Próximo paso: respondé las subsanaciones",
            description: `${aSubsanar === 1 ? "1 legajo está" : `${aSubsanar} legajos están`} a subsanar. El resto lo está revisando el equipo técnico de Nación.`,
          };
        }
        return { kind: "other-role", title: "Próximo paso: Nación está revisando los legajos" };
      }
      if (nacion) {
        // El cruce lo ejecuta solo el equipo técnico asignado (D1).
        const cierre = rol === "tecnico" ? " Cuando termines, subí el Excel de cruce." : "";
        if (subsanados > 0) {
          const esperan = `${subsanados === 1 ? "1 legajo subsanado espera" : `${subsanados} legajos subsanados esperan`} tu revisión`;
          const enProvincia =
            aSubsanar > 0
              ? ` y ${aSubsanar === 1 ? "1 está" : `${aSubsanar} están`} a subsanar por la provincia`
              : "";
          return {
            kind: "advance",
            title: "Próximo paso: revisá los legajos subsanados",
            description: `${esperan}${enProvincia}.${cierre}`,
          };
        }
        if (pendientes > 0) {
          return {
            kind: "advance",
            title: "Próximo paso: revisá los legajos pendientes",
            description: `${plural(pendientes, "pendiente", "pendientes")} y ${plural(aSubsanar, "a subsanar", "a subsanar")}.${cierre}`,
          };
        }
        return {
          kind: "advance",
          title: "Próximo paso: subí el Excel de cruce",
          description: "Los legajos ya están revisados: el cruce con SINTyS asigna el cupo.",
        };
      }
      return null;
    }
    case "CRUCE_FINALIZADO": {
      if (nacion) {
        return {
          kind: "advance",
          title: "Próximo paso: revisá la nómina de aprobados",
          description: "El cruce terminó y el PRD está generado. Revisá la nómina de aprobados.",
        };
      }
      return {
        kind: "other-role",
        title: "Próximo paso: Nación tiene que finalizar el expediente",
        description:
          "El cruce terminó. Cuando Nación lo finalice, las personas aprobadas con lugar en el cupo empiezan a cobrar con el próximo pago.",
      };
    }
    default:
      return null;
  }
}

export type ContextoLegajo = {
  rol: Rol;
  estadoExpediente: string;
  legajo: Legajo;
};

export function proximoPasoLegajo({ rol, estadoExpediente, legajo }: ContextoLegajo): ProximoPaso | null {
  const revision = legajo.revision_tecnico ?? "PENDIENTE";
  const faltantes = (legajo.archivos ?? []).filter((a) => !a.cargado).length;

  if (rol === "provincia") {
    if (estadoExpediente === "EN_ESPERA" && faltantes > 0) {
      return {
        kind: "blocked",
        title: "Próximo paso: cargá la documentación que falta",
        description: `Faltan ${plural(faltantes, "archivo obligatorio", "archivos obligatorios")} para poder confirmar el envío.`,
      };
    }
    if (revision === "SUBSANAR") {
      return {
        kind: "blocked",
        title: `Próximo paso: respondé la subsanación pedida el ${formatearFecha(legajo.subsanacion_solicitada_en)}`,
        description: "El equipo técnico pidió corregir observaciones. Respondé con al menos un archivo y confirmá la subsanación.",
      };
    }
    return null;
  }

  if (esNacion(rol)) {
    if (revision === "SUBSANADO") {
      return {
        kind: "advance",
        title: `Próximo paso: revisá la respuesta de la provincia del ${formatearFecha(legajo.subsanacion_enviada_en)}`,
        description: "Decidí si aprobás, pedís otra subsanación o rechazás.",
      };
    }
    if (revision === "APROBADO") {
      return { kind: "done", title: `Nada pendiente: legajo aprobado el ${formatearFecha(legajo.modificado_en)}` };
    }
    if (revision === "PENDIENTE" && estadoExpediente === "ASIGNADO") {
      return {
        kind: "advance",
        title: "Próximo paso: aprobá, pedí subsanación o rechazá el legajo",
      };
    }
  }
  return null;
}
