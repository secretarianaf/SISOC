import { describe, expect, it } from "vitest";
import { evaluarSecciones, resumenProgreso, unir, type Lectura, type Requeridos } from "./progreso";

const REQ: Requeridos = {
  identificacion: { simples: ["nombre_institucion", "cuit_institucion"], multiples: [] },
  caracteristicas: { simples: ["tipo_dispositivo"], multiples: ["dias_atencion"] },
  poblacion: { simples: [], multiples: [] }, ingreso: { simples: [], multiples: [] }, servicios: { simples: [], multiples: [] },
  registro: { simples: [], multiples: [] }, infraestructura: { simples: [], multiples: [] }, articulaciones: { simples: [], multiples: [] },
  final: { simples: [], multiples: [] },
};
const lectura = (valores: Record<string, string> = {}, marcados: Record<string, number> = {}, archivos: string[] = []): Lectura => ({
  valor: (n) => valores[n] ?? "", marcados: (n) => marcados[n] ?? 0, archivo: (n) => archivos.includes(n),
});

describe("unir", () => {
  it("joins labels with commas and a final 'y'", () => {
    expect(unir(["A"])).toBe("A");
    expect(unir(["A", "B"])).toBe("A y B");
    expect(unir(["A", "B", "C"])).toBe("A, B y C");
  });
});

describe("resumenProgreso", () => {
  it("lists the pending required and the empty optional sections of a blank form", () => {
    const estados = evaluarSecciones(REQ, lectura(), new Set());
    expect(resumenProgreso(estados)).toBe(
      "Obligatorias pendientes: Identificación y Características.\n" +
      "Opcionales sin completar: Población, Ingreso, Servicios, Registro, Infraestructura, Articulación y Documentos.",
    );
  });

  it("says the nine sections are complete when every rule holds", () => {
    const estados = evaluarSecciones(
      REQ,
      lectura({ nombre_institucion: "Hogar", cuit_institucion: "20123456789", tipo_dispositivo: "refugio", observaciones_adicionales: "x" },
        { dias_atencion: 1, poblacion_destinataria: 1, modalidad_ingreso: 1, servicios_brindados: 1, tipo_informacion_registrada: 1, infraestructura_disponible: 1, articulaciones_institucionales: 1 }),
      new Set(),
    );
    expect(resumenProgreso(estados)).toBe("Las 9 secciones están completas.");
  });

  it("puts a section with errors in its own group, first, and not in the pending ones", () => {
    const estados = evaluarSecciones(
      REQ,
      lectura({ nombre_institucion: "Hogar", cuit_institucion: "123", tipo_dispositivo: "refugio", observaciones_adicionales: "x" }, { dias_atencion: 1 }),
      new Set(["cuit_institucion", "observaciones_adicionales"]),
    );
    const lineas = resumenProgreso(estados).split("\n");
    expect(lineas[0]).toBe("Con errores: Identificación y Documentos.");
    expect(lineas[1]).toBe("Opcionales sin completar: Población, Ingreso, Servicios, Registro, Infraestructura y Articulación.");
    expect(lineas).toHaveLength(2);
  });

  it("completes an optional section with one filled field and a required one only with all its required fields", () => {
    const parcial = evaluarSecciones(REQ, lectura({ nombre_institucion: "Hogar", tipo_dispositivo: "refugio" }, { poblacion_destinataria: 1 }), new Set());
    expect(parcial.identificacion.completa).toBe(false);
    expect(parcial.caracteristicas.completa).toBe(false);
    expect(parcial.poblacion.completa).toBe(true);
    const archivo = evaluarSecciones(REQ, lectura({}, {}, ["documentacion_dispositivo"]), new Set());
    expect(archivo.final.completa).toBe(true);
  });
});
