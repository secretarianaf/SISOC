import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderWithTheme } from "../../../../../../packages/ui/src/ds/components/testUtils";
import { CasosRelevados, type CasoRelevado } from "./CasosRelevados";

afterEach(cleanup);

const caso = (n: number, over: Partial<CasoRelevado> = {}): CasoRelevado => ({
  id: `c${n}`, codigo: `AB${n}`, persona_texto: "Varón de 18 a 59 años", estado: "completa", estado_display: "Completa",
  es_formulario_menores: false, sin_entrevista_por_franja: false, relevador: "Ana Campo", cargado_completo: "16/09/2026 10:51", url: `/datacalle/casos/c${n}/`, ...over,
});
const CASOS = [
  caso(1),
  caso(2, { persona_texto: "Mujer de 14 a 17 años", es_formulario_menores: true, relevador: "Beto Rey" }),
  caso(3, { codigo: "", persona_texto: "Persona sin edad", estado: "rechazada", estado_display: "Rechazada" }),
  caso(4, { persona_texto: "Varón de 5 a 13 años", estado: "rechazada", estado_display: "Rechazada", sin_entrevista_por_franja: true, relevador: null }),
];
const rows = () => within(screen.getByRole("table", { name: "Casos relevados" })).getAllByRole("row").slice(1);
const choose = (label: string, option: string) => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: label }));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
};

describe("CasosRelevados", () => {
  it("shows the Estado filter as Todos by default", () => {
    renderWithTheme(<CasosRelevados casos={CASOS} />);
    expect(screen.getByRole("combobox", { name: "Estado" }).textContent).toBe("Todos");
  });

  it("counts cases in the subtitle with correct singulars", () => {
    renderWithTheme(<CasosRelevados casos={CASOS} />);
    expect(screen.getByText("4 casos: 2 completos y 2 rechazados. Llegan a medida que el equipo sincroniza SISOC Mobile")).toBeTruthy();
    cleanup();
    renderWithTheme(<CasosRelevados casos={[caso(1, { estado: "rechazada", estado_display: "Rechazada" })]} />);
    expect(screen.getByText("1 caso: 0 completos y 1 rechazado. Llegan a medida que el equipo sincroniza SISOC Mobile")).toBeTruthy();
    cleanup();
    renderWithTheme(<CasosRelevados casos={[caso(1)]} />);
    expect(screen.getByText(/^1 caso: 1 completo y 0 rechazados/)).toBeTruthy();
  });

  it("renders the row texts and never the group-aware persona", () => {
    renderWithTheme(<CasosRelevados casos={CASOS} />);
    const [r1, r2, r3, r4] = rows();
    expect(within(r1).getByText("AB1")).toBeTruthy();
    expect(within(r1).getByText("Varón de 18 a 59 años")).toBeTruthy();
    expect(within(r1).getByText("Completa")).toBeTruthy();
    expect(within(r1).getByText("Formulario de 18 años o más")).toBeTruthy();
    expect(within(r1).getByText("16/09/2026 10:51")).toBeTruthy();
    expect(within(r1).getByText("Ana Campo")).toBeTruthy();
    expect(within(r2).getByText("Formulario de 14 a 17 años")).toBeTruthy();
    expect(within(r3).getByText("—")).toBeTruthy();
    expect(within(r3).getByText("Rechazada")).toBeTruthy();
    expect(within(r3).getByText("No aceptó responder")).toBeTruthy();
    expect(within(r4).getByText("Sin entrevista por edad")).toBeTruthy();
    expect(screen.queryByText(/persona 2/)).toBeNull();
  });

  it("links Ver with an accessible name by code or person text", () => {
    renderWithTheme(<CasosRelevados casos={CASOS} />);
    expect(screen.getByRole("link", { name: "Ver caso AB1" }).getAttribute("href")).toBe("/datacalle/casos/c1/");
    expect(screen.getByRole("link", { name: "Ver caso Persona sin edad" }).getAttribute("href")).toBe("/datacalle/casos/c3/");
  });

  it("filters by code, estado and relevador", () => {
    renderWithTheme(<CasosRelevados casos={CASOS} />);
    fireEvent.change(screen.getByPlaceholderText("Buscá por código"), { target: { value: "ab2" } });
    expect(rows()).toHaveLength(1);
    expect(within(rows()[0]).getByText("AB2")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Buscá por código"), { target: { value: "" } });
    choose("Estado", "Rechazada");
    expect(rows()).toHaveLength(2);
    choose("Estado", "Todos");
    choose("Relevador", "Beto Rey");
    expect(rows()).toHaveLength(1);
    expect(within(rows()[0]).getByText("Mujer de 14 a 17 años")).toBeTruthy();
    choose("Relevador", "Todas las personas");
    expect(rows()).toHaveLength(4);
  });

  it("shows the no-match and the empty states", () => {
    renderWithTheme(<CasosRelevados casos={CASOS} />);
    fireEvent.change(screen.getByPlaceholderText("Buscá por código"), { target: { value: "zzz" } });
    expect(screen.getByText("Sin resultados")).toBeTruthy();
    cleanup();
    renderWithTheme(<CasosRelevados casos={[]} />);
    expect(screen.getByText(/Todavía no llegaron casos/)).toBeTruthy();
  });

  it("paginates 15 rows per page on the client", () => {
    const many = Array.from({ length: 20 }, (_, i) => caso(i + 1));
    renderWithTheme(<CasosRelevados casos={many} />);
    expect(rows()).toHaveLength(15);
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(rows()).toHaveLength(5);
  });
});
