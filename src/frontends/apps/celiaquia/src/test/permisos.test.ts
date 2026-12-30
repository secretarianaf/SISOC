import { describe, expect, it } from "vitest";
import {
  estadosConTarea,
  puedeAsignarTecnico,
  puedeConfirmarEnvio,
  puedeCrearExpediente,
  puedeDecidirLegajo,
  puedeDescargarExcelOriginal,
  puedeEliminarExpediente,
  puedeEliminarLegajo,
  puedeRecepcionar,
  puedeResponderSubsanacion,
  puedeSubirCruce,
  tituloBandeja,
} from "../dominio/permisos";
import { estadoExpediente, estadoIdentidad, estadoRevision } from "../dominio/estados";

/** The permission matrix of modulo-celiaquia.md: each role sees only what the server accepts (D1). */
describe("matriz de permisos", () => {
  it("solo Provincia crea, edita y confirma el envio, y solo En espera", () => {
    expect(puedeCrearExpediente("provincia")).toBe(true);
    expect(puedeCrearExpediente("coordinacion")).toBe(false);
    expect(puedeConfirmarEnvio("provincia", "EN_ESPERA")).toBe(true);
    expect(puedeConfirmarEnvio("provincia", "ASIGNADO")).toBe(false);
    expect(puedeConfirmarEnvio("coordinacion", "EN_ESPERA")).toBe(false);
  });

  it("Provincia nunca elimina expedientes; Coordinacion en cualquier estado", () => {
    expect(puedeEliminarExpediente("provincia")).toBe(false);
    expect(puedeEliminarExpediente("tecnico")).toBe(false);
    expect(puedeEliminarExpediente("coordinacion")).toBe(true);
  });

  it("recepcionar y asignar son de Coordinacion en su estado", () => {
    expect(puedeRecepcionar("coordinacion", "CONFIRMACION_DE_ENVIO")).toBe(true);
    expect(puedeRecepcionar("coordinacion", "RECEPCIONADO")).toBe(false);
    expect(puedeAsignarTecnico("coordinacion", "RECEPCIONADO")).toBe(true);
    expect(puedeAsignarTecnico("coordinacion", "ASIGNADO")).toBe(true);
    expect(puedeAsignarTecnico("tecnico", "ASIGNADO")).toBe(false);
  });

  it("eliminar legajo: Coordinacion hasta Asignado", () => {
    expect(puedeEliminarLegajo("coordinacion", "ASIGNADO")).toBe(true);
    expect(puedeEliminarLegajo("coordinacion", "CRUCE_FINALIZADO")).toBe(false);
  });

  it("decidir un legajo solo desde Pendiente o Subsanado, y solo Nacion", () => {
    expect(puedeDecidirLegajo("tecnico", "ASIGNADO", "PENDIENTE")).toBe(true);
    expect(puedeDecidirLegajo("tecnico", "ASIGNADO", "SUBSANADO")).toBe(true);
    expect(puedeDecidirLegajo("tecnico", "ASIGNADO", "APROBADO")).toBe(false);
    expect(puedeDecidirLegajo("provincia", "ASIGNADO", "PENDIENTE")).toBe(false);
    expect(puedeDecidirLegajo("tecnico", "RECEPCIONADO", "PENDIENTE")).toBe(false);
  });

  it("responder subsanacion es de Provincia con el legajo A subsanar", () => {
    expect(puedeResponderSubsanacion("provincia", "ASIGNADO", "SUBSANAR")).toBe(true);
    expect(puedeResponderSubsanacion("provincia", "ASIGNADO", "PENDIENTE")).toBe(false);
    expect(puedeResponderSubsanacion("tecnico", "ASIGNADO", "SUBSANAR")).toBe(false);
  });

  it("subir el cruce: Coordinación y equipo técnico en los estados habilitados", () => {
    expect(puedeSubirCruce("tecnico", "ASIGNADO")).toBe(true);
    expect(puedeSubirCruce("tecnico", "CRUCE_FINALIZADO")).toBe(false);
    expect(puedeSubirCruce("coordinacion", "ASIGNADO")).toBe(true);
    expect(puedeSubirCruce("coordinacion", "PROCESO_DE_CRUCE")).toBe(true);
    expect(puedeSubirCruce("coordinacion", "FINALIZADO")).toBe(false);
    expect(puedeSubirCruce("provincia", "ASIGNADO")).toBe(false);
  });

  it("el Excel original solo lo descarga Coordinacion", () => {
    expect(puedeDescargarExcelOriginal("coordinacion")).toBe(true);
    expect(puedeDescargarExcelOriginal("provincia")).toBe(false);
    expect(puedeDescargarExcelOriginal("tecnico")).toBe(false);
  });

  it("sin rol no se dibuja ninguna accion", () => {
    expect(puedeCrearExpediente(undefined)).toBe(false);
    expect(puedeEliminarExpediente(null)).toBe(false);
    expect(puedeSubirCruce(undefined, "ASIGNADO")).toBe(false);
  });

  it("titulo de la bandeja y chips rapidos por rol", () => {
    expect(tituloBandeja("provincia")).toBe("Mis expedientes");
    expect(tituloBandeja("tecnico")).toBe("Mis expedientes asignados");
    expect(tituloBandeja("coordinacion")).toBe("Bandeja de Subsecretaría");
    expect(estadosConTarea("coordinacion")).toEqual(["CONFIRMACION_DE_ENVIO", "RECEPCIONADO", "ASIGNADO"]);
    expect(estadosConTarea("provincia")).toEqual([]);
    expect(estadosConTarea("tecnico")).toEqual([]);
  });
});

describe("estados del DS", () => {
  it("expediente: En espera warning, del circuito info", () => {
    expect(estadoExpediente("EN_ESPERA")).toEqual({ label: "En espera", color: "warning" });
    expect(estadoExpediente("CRUCE_FINALIZADO")).toEqual({ label: "Cruce finalizado", color: "info" });
    expect(estadoExpediente("RARO").color).toBe("neutral");
  });

  it("revision e identidad usan los colores del documento", () => {
    expect(estadoRevision("SUBSANAR")).toEqual({ label: "A subsanar", color: "warning" });
    expect(estadoRevision(undefined).label).toBe("Pendiente");
    expect(estadoIdentidad(1)).toEqual({ label: "Aceptada", color: "success" });
    expect(estadoIdentidad(3).color).toBe("warning");
  });
});

describe("Aviso de Confirmar envío", () => {
  it("el próximo paso de Provincia usa el texto completo del documento", async () => {
    const { proximoPasoExpediente } = await import("../dominio/proximoPaso");
    const paso = proximoPasoExpediente({
      rol: "provincia",
      estado: "EN_ESPERA",
      legajos: [{ id: 1, archivos_ok: true } as never],
      registrosErroneos: 0,
    });
    expect(paso?.description).toContain(
      "Después del envío ya no vas a poder eliminar legajos, editar datos personales ni reemplazar documentos: las correcciones se piden por subsanación.",
    );
  });
});
