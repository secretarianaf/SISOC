// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { NextStepAlert } from "./NextStepAlert";
import type { NextStepKind } from "./NextStepAlert";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

it.each<[NextStepKind, string[]]>([
  ["advance", ["MuiAlert-standard","MuiAlert-colorInfo"]],
  ["blocked", ["MuiAlert-standard","MuiAlert-colorWarning"]],
  ["other-role", ["MuiAlert-outlined","MuiAlert-colorInfo"]],
  ["done", ["MuiAlert-standard","MuiAlert-colorSuccess"]],
])("el tipo %s se dibuja con las clases %j", (kind, cls) => {
  renderWithTheme(<NextStepAlert kind={kind} title="Próximo paso: enviá el expediente" />);
  const className = screen.getByRole("status").className;
  cls.forEach((c) => expect(className).toContain(c));
  const other = cls[0] === "MuiAlert-standard" ? "MuiAlert-outlined" : "MuiAlert-standard";
  expect(className.split(" ")).not.toContain(other);
});

it("muestra el título como lead y la descripción", () => {
  renderWithTheme(
    <NextStepAlert kind="advance" title="Próximo paso: confirmá el envío" description="Tenés 26 legajos completos." />,
  );
  expect(screen.getByText("Próximo paso: confirmá el envío")).toBeTruthy();
  expect(screen.getByText("Tenés 26 legajos completos.")).toBeTruthy();
});

it("lista los bloqueos", () => {
  renderWithTheme(
    <NextStepAlert
      kind="blocked"
      title="Próximo paso: resolvé lo pendiente"
      blockers={["2 legajos sin documentación", "1 legajo a subsanar"]}
    />,
    "dark",
  );
  const items = within(screen.getByRole("list")).getAllByRole("listitem");
  expect(items.map((i) => i.textContent)).toEqual(["2 legajos sin documentación", "1 legajo a subsanar"]);
});

it("sin bloqueos no dibuja lista", () => {
  renderWithTheme(<NextStepAlert kind="done" title="Nada pendiente: el expediente terminó" />);
  expect(screen.queryByRole("list")).toBeNull();
});
