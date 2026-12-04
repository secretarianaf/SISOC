// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { DataField, DataFieldGroup } from "./DataField";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

it("muestra el valor junto a su etiqueta como dt y dd", () => {
  renderWithTheme(
    <dl>
      <DataField label="Dominio" value="AB123CD" />
    </dl>,
  );
  expect(screen.getByText("Dominio").tagName).toBe("DT");
  expect(screen.getByText("AB123CD").tagName).toBe("DD");
});

it.each([null, undefined, ""])("muestra un guión largo cuando el dato es %j", (value) => {
  renderWithTheme(
    <dl>
      <DataField label="Dominio" value={value} />
    </dl>,
  );
  expect(screen.getByText("—").tagName).toBe("DD");
});

it("conserva el cero como dato válido", () => {
  renderWithTheme(
    <dl>
      <DataField label="Hijos" value={0} />
    </dl>,
  );
  expect(screen.getByText("0")).toBeTruthy();
  expect(screen.queryByText("—")).toBeNull();
});

it("el grupo muestra su título y sus campos dentro de una lista de definiciones", () => {
  renderWithTheme(
    <DataFieldGroup title="Automotores">
      <DataField label="Dominio" value="AB123CD" />
    </DataFieldGroup>,
  );
  expect(screen.getByText("Automotores")).toBeTruthy();
  expect(screen.getByText("Dominio").closest("dl")).not.toBeNull();
});
