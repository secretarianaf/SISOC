// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { FilterBar } from "./FilterBar";
import type { AppliedFilterValue, FilterField } from "./FilterBar";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

const fields: FilterField[] = [
  { id: "nombre", label: "Nombre" },
  {
    id: "estado",
    label: "Estado",
    type: "select",
    options: [
      { value: "ASIGNADO", label: "Asignado" },
      { value: "CREADO", label: "Creado" },
    ],
  },
];

function Harness({ initial = [], spy }: { initial?: AppliedFilterValue[]; spy?: (v: AppliedFilterValue[]) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <FilterBar
      fields={fields}
      value={value}
      onChange={(next) => {
        spy?.(next);
        setValue(next);
      }}
    />
  );
}

const textInput = () => screen.getByRole("textbox") as HTMLInputElement;
const chips = () => within(screen.getByRole("group", { name: "Filtros aplicados" }));

it("Enter agrega un chip y la barra pasa al campo siguiente sin usar, vacío", () => {
  const spy = vi.fn();
  renderWithTheme(<Harness spy={spy} />);
  fireEvent.change(textInput(), { target: { value: "Sosa" } });
  fireEvent.keyDown(textInput(), { key: "Enter" });
  expect(spy).toHaveBeenCalledExactlyOnceWith([{ field: "nombre", value: "Sosa" }]);
  expect(chips().getByText("Sosa")).toBeTruthy();
  // el campo pasó a Estado (select): ya no hay caja de texto libre
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("Agregar filtro sin valor no crea ningún filtro", () => {
  const spy = vi.fn();
  renderWithTheme(<Harness spy={spy} />);
  fireEvent.click(screen.getByRole("button", { name: "Agregar filtro" }));
  expect(spy).not.toHaveBeenCalled();
});

it("Limpiar filtros quita todo y queda deshabilitado sin filtros", () => {
  const spy = vi.fn();
  renderWithTheme(<Harness initial={[{ field: "nombre", value: "Sosa" }]} spy={spy} />);
  fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
  expect(spy).toHaveBeenLastCalledWith([]);
  expect((screen.getByRole("button", { name: "Limpiar filtros" }) as HTMLButtonElement).disabled).toBe(true);
});

it("un filtro nuevo del mismo campo reemplaza al anterior", () => {
  const spy = vi.fn();
  renderWithTheme(<Harness initial={[{ field: "nombre", value: "Sosa" }]} spy={spy} />);
  fireEvent.click(chips().getByText("Sosa"));
  fireEvent.change(textInput(), { target: { value: "Pérez" } });
  fireEvent.click(screen.getByRole("button", { name: "Actualizar filtro" }));
  expect(spy).toHaveBeenLastCalledWith([{ field: "nombre", value: "Pérez" }]);
  expect(chips().queryByText("Sosa")).toBeNull();
  expect(chips().getByText("Pérez")).toBeTruthy();
});

it("tocar un chip lo carga para editar y Esc cancela sin cambiar el filtro", () => {
  const spy = vi.fn();
  renderWithTheme(<Harness initial={[{ field: "nombre", value: "Sosa" }]} spy={spy} />);
  fireEvent.click(chips().getByText("Sosa"));
  expect(textInput().value).toBe("Sosa");
  expect(screen.getByRole("button", { name: "Actualizar filtro" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
  expect(document.querySelector("[data-editing='true']")).not.toBeNull();
  fireEvent.keyDown(textInput(), { key: "Escape" });
  expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
  expect(screen.getByRole("button", { name: "Agregar filtro" })).toBeTruthy();
  expect(spy).not.toHaveBeenCalled();
  expect(chips().getByText("Sosa")).toBeTruthy();
});

it("el botón Cancelar también sale de la edición", () => {
  renderWithTheme(<Harness initial={[{ field: "nombre", value: "Sosa" }]} />);
  fireEvent.click(chips().getByText("Sosa"));
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.queryByRole("button", { name: "Actualizar filtro" })).toBeNull();
});

it("un campo select muestra la etiqueta de la opción elegida en el chip", () => {
  const spy = vi.fn();
  renderWithTheme(<Harness spy={spy} />);
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Filtrar por" }));
  fireEvent.click(screen.getByRole("option", { name: "Estado" }));
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Estado" }));
  fireEvent.click(screen.getByRole("option", { name: "Asignado" }));
  fireEvent.click(screen.getByRole("button", { name: "Agregar filtro" }));
  expect(spy).toHaveBeenCalledExactlyOnceWith([{ field: "estado", value: "ASIGNADO" }]);
  expect(chips().getByText("Asignado")).toBeTruthy();
});

it("la cruz del chip quita el filtro", () => {
  const spy = vi.fn();
  renderWithTheme(<Harness initial={[{ field: "nombre", value: "Sosa" }]} spy={spy} />);
  fireEvent.click(screen.getByRole("img", { name: "Quitar filtro Nombre" }));
  expect(spy).toHaveBeenCalledExactlyOnceWith([]);
  expect(screen.queryByRole("group", { name: "Filtros aplicados" })).toBeNull();
});
