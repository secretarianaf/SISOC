// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { StateChip } from "./StateChip";
import type { StateChipColor } from "./StateChip";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

it.each<[StateChipColor, string]>([
  ["success", "MuiChip-colorSuccess"],
  ["warning", "MuiChip-colorWarning"],
  ["error", "MuiChip-colorError"],
  ["info", "MuiChip-colorInfo"],
  ["primary", "MuiChip-colorPrimary"],
  ["neutral", "MuiChip-colorDefault"],
])("el color %s usa la clase %s de MUI", (color, cls) => {
  renderWithTheme(<StateChip label="Estado" color={color} />);
  expect(screen.getByText("Estado").closest(".MuiChip-root")?.className).toContain(cls);
});

it("el neutral es el color por defecto", () => {
  renderWithTheme(<StateChip label="Egresado" />);
  expect(screen.getByText("Egresado").closest(".MuiChip-root")?.className).toContain("MuiChip-colorDefault");
});

it("por defecto muestra el punto y con dot=false no hay icono", () => {
  const { container: withDot } = renderWithTheme(<StateChip label="Activo" color="success" />);
  expect(withDot.querySelector(".MuiChip-icon")).not.toBeNull();
  cleanup();
  const { container } = renderWithTheme(<StateChip label="Activo" color="success" dot={false} />);
  expect(container.querySelector(".MuiChip-icon")).toBeNull();
});

it("con punto muestra el indicador antes de la etiqueta", () => {
  const { container } = renderWithTheme(<StateChip label="Activo" color="success" dot />);
  expect(container.querySelector(".MuiChip-icon")).not.toBeNull();
});

it("conserva el espacio horizontal del chip y separa el punto de la etiqueta", () => {
  const { container } = renderWithTheme(<StateChip label="Publicado" color="success" />);
  const chip = container.querySelector(".MuiChip-root")!;
  const estilo = getComputedStyle(chip);
  expect(estilo.paddingLeft).toBe("12px");
  expect(estilo.paddingRight).toBe("12px");
  expect(estilo.gap).toBe("6px");
  expect(getComputedStyle(container.querySelector(".MuiChip-icon")!).marginLeft).toBe("0px");
});

it("es solo display: no es clickeable", () => {
  renderWithTheme(<StateChip label="Activo" color="success" />);
  expect(screen.queryByRole("button")).toBeNull();
});
