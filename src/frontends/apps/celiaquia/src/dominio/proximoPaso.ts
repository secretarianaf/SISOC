import type { Legajo } from "@sisoc/api";
import type { NextStepKind } from "@sisoc/ui/ds";
import { formatearFecha } from "@sisoc/ui";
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

const esNacion = (rol: Rol) => rol === "coordinacion" || rol === "tecnico";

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

  switch (estado) {
    case "EN_ESPERA": {
      if (rol === "provincia") {
        const blockers = bloqueosDeEnvio(legajos, registrosErroneos);
        if (blockers.length > 0) {
          return {
            kind: "blocked",
            title: "Próximo paso: resolvé lo pendiente para confirmar el envío",
            description: "Mientras haya pendientes no podés confirmar el envío:",
            blockers,
          };
        }
        return {
          kind: "advance",
          title: "Próximo paso: confirmá el envío",
          description: `${plural(legajos.length, "legajo con la documentación completa", "legajos con la documentación completa")}. Después del envío ya no vas a poder editar datos ni reemplazar documentos.`,
        };
      }
      return { kind: "other-role", title: "Próximo paso: la provincia tiene que confirmar el envío" };
    }
    case "CONFIRMACION_DE_ENVIO":
      if (rol === "coordinacion") {
        return {
          kind: "advance",
          title: "Próximo paso: recepcioná el expediente",
          description: "Lo hacés desde la bandeja de expedientes.",
        };
      }
      return { kind: "other-role", title: "Próximo paso: Nación tiene que recepcionar el expediente" };
    case "RECEPCIONADO":
      if (rol === "coordinacion") {
        return {
          kind: "advance",
          title: "Próximo paso: asigná el equipo técnico",
          description: "Elegilo en Equipo técnico, más abajo, o desde la bandeja de expedientes.",
        };
      }
      return { kind: "other-role", title: "Próximo paso: Nación tiene que asignar el equipo técnico" };
    case "ASIGNADO": {
      if (rol === "provincia") {
        if (aSubsanar > 0) {
          return {
            kind: "blocked",
            title: "Próximo paso: respondé las subsanaciones",
            description: `Tenés ${plural(aSubsanar, "legajo a subsanar", "legajos a subsanar")}. Nación no puede seguir con el cruce hasta recibir tu respuesta.`,
          };
        }
        return { kind: "other-role", title: "Próximo paso: Nación está revisando los legajos" };
      }
      if (nacion) {
        if (subsanados + pendientes > 0) {
          return {
            kind: "advance",
            title: subsanados > 0 ? "Próximo paso: revisá los legajos subsanados" : "Próximo paso: revisá los legajos pendientes",
            description: `${plural(subsanados, "subsanado", "subsanados")}, ${plural(pendientes, "pendiente", "pendientes")} y ${plural(aSubsanar, "a subsanar", "a subsanar")}. Después, subí el Excel de cruce.`,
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
      const dentro = legajos.filter((l) => l.estado_cupo === "DENTRO").length;
      if (nacion) {
        return {
          kind: "done",
          title: "Nada pendiente: el cruce con SINTyS terminó",
          description: `${plural(dentro, "legajo dentro del cupo", "legajos dentro del cupo")}. Podés descargar la nómina de aprobados.`,
        };
      }
      return { kind: "other-role", title: "Próximo paso: Nación tiene que cerrar el expediente" };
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
        description: "Subí la evidencia y confirmá la subsanación para que vuelva a revisión técnica.",
      };
    }
    return null;
  }

  if (esNacion(rol)) {
    if (revision === "SUBSANADO") {
      return {
        kind: "advance",
        title: `Próximo paso: revisá la respuesta de la provincia del ${formatearFecha(legajo.subsanacion_enviada_en)}`,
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
