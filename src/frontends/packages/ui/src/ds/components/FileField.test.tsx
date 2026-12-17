// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { FileField } from "./FileField";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

const input = () => screen.getByTestId("file-field-input") as HTMLInputElement;
const pick = (file: File) => fireEvent.change(input(), { target: { files: [file] } });

it("vacío: muestra el placeholder y el botón Seleccionar, sin Quitar", () => {
  renderWithTheme(<FileField label="Excel" value={null} onChange={vi.fn()} />);
  expect((screen.getByLabelText("Excel") as HTMLInputElement).placeholder).toBe("Ningún archivo seleccionado");
  expect(screen.getByText("Seleccionar")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Quitar archivo" })).toBeNull();
});

it("con archivo: muestra el nombre, Cambiar y Quitar que llama a onChange(null)", () => {
  const onChange = vi.fn();
  const file = new File(["x"], "legajos.xlsx");
  renderWithTheme(<FileField label="Excel" value={file} onChange={onChange} />);
  expect((screen.getByLabelText("Excel") as HTMLInputElement).value).toBe("legajos.xlsx");
  expect(screen.getByText("Cambiar")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Quitar archivo" }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
});

it("obligatorio: oculta Quitar y solo permite reemplazar", () => {
  renderWithTheme(<FileField label="Excel" value={new File(["x"], "a.xlsx")} onChange={vi.fn()} required />);
  expect(screen.queryByRole("button", { name: "Quitar archivo" })).toBeNull();
  expect(screen.getByText("Cambiar")).toBeTruthy();
});

it("acepta un archivo dentro del tamaño máximo", () => {
  const onChange = vi.fn();
  renderWithTheme(<FileField label="Excel" value={null} onChange={onChange} maxSizeBytes={1024} accept=".xlsx" />);
  const file = new File(["x"], "legajos.xlsx");
  pick(file);
  expect(onChange).toHaveBeenCalledExactlyOnceWith(file);
  expect(screen.queryByText(/supera el tamaño/)).toBeNull();
});

it("rechaza un archivo más grande que el máximo y muestra el error", () => {
  const onChange = vi.fn();
  renderWithTheme(<FileField label="Excel" value={null} onChange={onChange} maxSizeBytes={10} />);
  pick(new File(["x".repeat(50)], "grande.xlsx"));
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByText("El archivo supera el tamaño máximo de 10 bytes.")).toBeTruthy();
  expect(screen.getByLabelText("Excel").getAttribute("aria-invalid")).toBe("true");
});

it("rechaza un formato que no está en accept", () => {
  const onChange = vi.fn();
  renderWithTheme(<FileField label="Excel" value={null} onChange={onChange} accept=".xlsx" />);
  pick(new File(["x"], "foto.png", { type: "image/png" }));
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByText("El formato del archivo no es válido.")).toBeTruthy();
});

it("muestra el error externo por encima de la ayuda", () => {
  renderWithTheme(<FileField label="Excel" value={null} onChange={vi.fn()} helperText="Solo .xlsx" error="Falta el archivo" />);
  expect(screen.getByText("Falta el archivo")).toBeTruthy();
  expect(screen.queryByText("Solo .xlsx")).toBeNull();
});

it("sin error muestra la ayuda", () => {
  renderWithTheme(<FileField label="Excel" value={null} onChange={vi.fn()} helperText="Solo .xlsx" />);
  expect(screen.getByText("Solo .xlsx")).toBeTruthy();
});

it("un campo obligatorio muestra el asterisco en la etiqueta", () => {
  renderWithTheme(<FileField label="Archivo Excel" required value={null} onChange={() => {}} />);
  expect(screen.getByText("*")).toBeTruthy();
});
