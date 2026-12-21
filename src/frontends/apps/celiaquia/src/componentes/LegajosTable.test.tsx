import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DsThemeProvider } from "@sisoc/ui/ds";
import type { Legajo } from "@sisoc/api";
import { LegajosTable } from "./LegajosTable";
import { ordenarPorFamilia } from "./detalle/formato";

const legajo = (extra: Partial<Legajo>): Legajo =>
  ({
    id: 1,
    expediente_id: 1,
    ciudadano_id: 1,
    ciudadano: "Perez Ana",
    documento: "20111111112",
    estado: "CARGADO",
    rol: "beneficiario",
    responsable_legajo_id: null,
    hijos_a_cargo: 0,
    archivos: [],
    revision_tecnico: "PENDIENTE",
    ...extra,
  }) as Legajo;

const montar = (legajos: Legajo[]) =>
  render(
    <DsThemeProvider>
      <LegajosTable
        legajos={legajos}
        cargando={false}
        rol="coordinacion"
        estado="EN_CARGA"
        onVer={vi.fn()}
        onEliminar={vi.fn()}
      />
    </DsThemeProvider>,
  );

const hijo = legajo({ id: 10, ciudadano: "Gomez Luz", documento: "27333333334", responsable_legajo_id: 20 });
const responsable = legajo({
  id: 20,
  ciudadano: "De los Santos Blanca",
  rol: "beneficiario_y_responsable",
  hijos_a_cargo: 1,
});
const suelto = legajo({ id: 30, ciudadano: "Lopez Eva" });

describe("LegajosTable: vínculo responsable-hijo", () => {
  it("muestra al hijo justo debajo de su responsable, con la flecha y la cantidad a cargo", () => {
    // El servidor manda al hijo antes que a su responsable.
    montar([suelto, hijo, responsable]);

    const filas = screen.getAllByRole("row").slice(1);
    const textos = filas.map((f) => f.textContent ?? "");
    expect(textos[0]).toContain("Lopez Eva");
    expect(textos[1]).toContain("De los Santos Blanca");
    expect(textos[1]).toContain("1 hijo a cargo");
    expect(textos[2]).toContain("Gomez Luz");
    expect(within(filas[2]).getByTestId("ds-nested-marker")).toBeTruthy();
    expect(within(filas[1]).queryByTestId("ds-nested-marker")).toBeNull();
    expect(within(filas[0]).queryByTestId("ds-nested-marker")).toBeNull();
    expect(within(filas[0]).queryByText(/a cargo/)).toBeNull();
  });

  it("pluraliza la cantidad de hijos a cargo", () => {
    montar([legajo({ id: 5, rol: "responsable", hijos_a_cargo: 3 })]);
    expect(screen.getByText("3 hijos a cargo")).toBeTruthy();
  });

  it("si la búsqueda oculta al responsable, el hijo se muestra sin flecha", () => {
    montar([responsable, hijo]);
    fireEvent.change(screen.getByLabelText("Buscar legajos"), { target: { value: "Gomez" } });

    expect(screen.getByText("Gomez Luz")).toBeTruthy();
    expect(screen.queryByText("De los Santos Blanca")).toBeNull();
    expect(screen.queryByTestId("ds-nested-marker")).toBeNull();
  });
});

describe("ordenarPorFamilia", () => {
  it("anida varios niveles y no pierde filas con vínculos circulares", () => {
    const a = { id: 1, responsable_legajo_id: 2 };
    const b = { id: 2, responsable_legajo_id: 1 };
    expect(ordenarPorFamilia([a, b]).map((l) => l.id).sort()).toEqual([1, 2]);

    const abuela = { id: 1, responsable_legajo_id: null };
    const madre = { id: 2, responsable_legajo_id: 1 };
    const nieto = { id: 3, responsable_legajo_id: 2 };
    expect(ordenarPorFamilia([nieto, madre, abuela]).map((l) => l.id)).toEqual([1, 2, 3]);
  });
});
