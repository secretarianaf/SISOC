// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PageHeader } from "./PageHeader";
import type { PageHeaderProps } from "./PageHeader";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

const setup = (props: PageHeaderProps) =>
  renderWithTheme(
    <MemoryRouter>
      <PageHeader {...props} />
    </MemoryRouter>,
  );

it("el título es el h1 de la página", () => {
  setup({ title: "Expedientes" });
  expect(screen.getByRole("heading", { level: 1, name: "Expedientes" })).toBeTruthy();
});

it("las migas anteriores son enlaces y la actual es texto con aria-current", () => {
  setup({
    title: "Expediente 290",
    breadcrumbs: [{ label: "Celiaquía", href: "/v2/celiaquia" }, { label: "Expedientes", href: "/v2/celiaquia/expedientes" }, { label: "290" }],
  });
  const nav = within(screen.getByRole("navigation", { name: "Ruta de navegación" }));
  expect(nav.getByRole("link", { name: "Celiaquía" }).getAttribute("href")).toBe("/v2/celiaquia");
  expect(nav.getByRole("link", { name: "Expedientes" })).toBeTruthy();
  expect(nav.queryByRole("link", { name: "290" })).toBeNull();
  expect(nav.getByText("290").getAttribute("aria-current")).toBe("page");
});

it("muestra subtítulo y acciones", () => {
  setup({ title: "Bandeja", subtitle: "Provincia de Corrientes", actions: <button type="button">Nuevo expediente</button> });
  expect(screen.getByText("Provincia de Corrientes")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Nuevo expediente" })).toBeTruthy();
});

it("sin migas no hay navegación y titleVariant h4 cambia la tipografía", () => {
  setup({ title: "Dashboard", titleVariant: "h4" });
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.getByRole("heading", { level: 1 }).className).toContain("MuiTypography-h4");
});

it("backTo muestra el botón Volver como enlace y onBack como botón", () => {
  const { unmount } = setup({ title: "Detalle", backTo: "/expedientes" });
  expect(screen.getByRole("link", { name: "Volver" }).getAttribute("href")).toBe("/expedientes");
  unmount();
  let called = 0;
  setup({ title: "Detalle", onBack: () => (called += 1) });
  screen.getByRole("button", { name: "Volver" }).click();
  expect(called).toBe(1);
});

it("sin backTo ni onBack no hay Volver", () => {
  setup({ title: "Bandeja" });
  expect(screen.queryByText("Volver")).toBeNull();
});

it("acciones en la misma fila que Volver, y ícono y estado junto al título", () => {
  setup({
    title: "Expediente 294",
    backTo: "/x",
    actions: <button type="button">Historial</button>,
    icon: <span data-testid="icono" />,
    status: <span>Asignado</span>,
  });
  const volver = screen.getByRole("link", { name: "Volver" });
  const historial = screen.getByRole("button", { name: "Historial" });
  expect(volver.parentElement?.parentElement).toBe(historial.parentElement?.parentElement);
  expect(screen.getByTestId("icono")).toBeTruthy();
  expect(screen.getByText("Asignado")).toBeTruthy();
});
