// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { BarRow } from "./BarRow";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

const barWidth = () => (screen.getByRole("meter").firstElementChild as HTMLElement).style.width;

it("muestra etiqueta y valor en texto", () => {
  renderWithTheme(<BarRow label="Buenos Aires" value={1250} max={2500} />);
  expect(screen.getByText("Buenos Aires")).toBeTruthy();
  expect(screen.getByText("1.250")).toBeTruthy();
});

it("el ancho de la barra es proporcional al máximo", () => {
  renderWithTheme(<BarRow label="Chaco" value={50} max={200} />);
  expect(barWidth()).toBe("25%");
});

it("nunca pasa del 100% ni baja de 0%", () => {
  renderWithTheme(<BarRow label="A" value={500} max={100} />);
  expect(barWidth()).toBe("100%");
  cleanup();
  renderWithTheme(<BarRow label="B" value={-5} max={100} />);
  expect(barWidth()).toBe("0%");
});

it("con máximo cero la barra queda vacía sin romper", () => {
  renderWithTheme(<BarRow label="Vacío" value={0} max={0} />);
  expect(barWidth()).toBe("0%");
});

it("expone semántica de meter con el valor en texto", () => {
  renderWithTheme(<BarRow label="Salta" value={30} max={60} valueLabel="30 legajos" />, "dark");
  const meter = screen.getByRole("meter", { name: "Salta" });
  expect(meter.getAttribute("aria-valuenow")).toBe("30");
  expect(meter.getAttribute("aria-valuemax")).toBe("60");
  expect(meter.getAttribute("aria-valuetext")).toBe("30 legajos");
  expect(screen.getByText("30 legajos")).toBeTruthy();
});
