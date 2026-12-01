// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { FilterChipGroup } from "./FilterChipGroup";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

const options = [
  { value: "", label: "Todos", count: 12 },
  { value: "ASIGNADO", label: "Asignado", count: 3 },
  { value: "CREADO", label: "Creado", disabled: true },
];

it("marca como presionada solo la opción seleccionada y muestra el conteo", () => {
  renderWithTheme(<FilterChipGroup aria-label="Estado" options={options} value="ASIGNADO" onChange={vi.fn()} />);
  expect(screen.getByRole("group", { name: "Estado" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Asignado · 3" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByRole("button", { name: "Todos · 12" }).getAttribute("aria-pressed")).toBe("false");
});

it("llama a onChange con el valor de la opción clickeada", () => {
  const onChange = vi.fn();
  renderWithTheme(<FilterChipGroup aria-label="Estado" options={options} value="" onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Asignado · 3" }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith("ASIGNADO");
});

it("se activa con el teclado (Enter)", () => {
  const onChange = vi.fn();
  renderWithTheme(<FilterChipGroup aria-label="Estado" options={options} value="" onChange={onChange} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Asignado · 3" }), { key: "Enter" });
  expect(onChange).toHaveBeenCalledExactlyOnceWith("ASIGNADO");
});

it("una opción deshabilitada no dispara onChange", () => {
  const onChange = vi.fn();
  renderWithTheme(<FilterChipGroup aria-label="Estado" options={options} value="" onChange={onChange} />);
  fireEvent.click(screen.getByText("Creado"));
  expect(onChange).not.toHaveBeenCalled();
});

it("la variante outlined también refleja la selección", () => {
  renderWithTheme(
    <FilterChipGroup aria-label="Estado" options={options} value="ASIGNADO" onChange={vi.fn()} variant="outlined" />,
    "dark",
  );
  const selected = screen.getByRole("button", { name: "Asignado · 3" });
  expect(selected.className).toContain("MuiChip-outlined");
  expect(selected.getAttribute("aria-pressed")).toBe("true");
});
