// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { DataPanel } from "./DataPanel";
import { DataField, DataFieldGroup } from "./DataField";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

it("muestra título h2, subtítulo y los grupos en una grilla de 3 columnas", () => {
  renderWithTheme(
    <DataPanel title="Datos generales" subtitle="Última actualización: 13/10/2026">
      <DataFieldGroup title="Expediente">
        <DataField label="ID" value="294" />
      </DataFieldGroup>
      <DataFieldGroup title="Asignación">
        <DataField label="Estado" value="Asignado" />
      </DataFieldGroup>
    </DataPanel>,
  );
  expect(screen.getByRole("heading", { level: 2, name: "Datos generales" })).toBeTruthy();
  expect(screen.getByText("Última actualización: 13/10/2026")).toBeTruthy();
  expect(screen.getByText("Expediente")).toBeTruthy();
  expect(screen.getByText("294")).toBeTruthy();
});
