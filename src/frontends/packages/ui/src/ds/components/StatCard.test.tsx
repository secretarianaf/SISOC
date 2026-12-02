// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { render } from "@testing-library/react";
import { getTheme } from "../../theme";
import { KeyFigure, StatCard } from "./StatCard";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

it("StatCard muestra volanta, valor y referencia", () => {
  renderWithTheme(<StatCard volanta="Cupo otorgado" value={120} reference="de 150 lugares" />);
  expect(screen.getByText("Cupo otorgado")).toBeTruthy();
  expect(screen.getByText("120")).toBeTruthy();
  expect(screen.getByText("de 150 lugares")).toBeTruthy();
});

/** Normaliza un color del theme igual que lo hace el navegador al calcularlo. */
const normalize = (color: string) => {
  const el = document.createElement("span");
  el.style.color = color;
  return el.style.color;
};

it.each(["light", "dark"] as const)("StatCard pinta el valor con palette.error.text en modo %s", (mode) => {
  const theme = getTheme(mode);
  render(
    <ThemeProvider theme={theme}>
      <StatCard volanta="Fuera de cupo" value={7} color="error" />
    </ThemeProvider>,
  );
  expect(getComputedStyle(screen.getByText("7")).color).toBe(normalize(theme.palette.error.text!));
});

it("StatCard no muestra la referencia cuando no se pasa", () => {
  const { container } = renderWithTheme(<StatCard volanta="Total" value={3} />);
  expect(container.querySelectorAll(".MuiTypography-caption")).toHaveLength(0);
});

it("KeyFigure muestra valor y etiqueta", () => {
  renderWithTheme(<KeyFigure value="24" label="Legajos" />);
  expect(screen.getByText("24")).toBeTruthy();
  expect(screen.getByText("Legajos")).toBeTruthy();
});

it("KeyFigure dibuja el divisor solo cuando se pide", () => {
  const { container } = renderWithTheme(
    <>
      <KeyFigure value="1" label="Primera" />
      <KeyFigure value="2" label="Segunda" divider />
    </>,
  );
  const marked = container.querySelectorAll("[data-divider='true']");
  expect(marked).toHaveLength(1);
  expect(marked[0].textContent).toContain("Segunda");
});

it("lleva un borde izquierdo de acento en el color de la tarjeta", () => {
  const { container } = renderWithTheme(<StatCard volanta="Usados" value={3} color="warning" />);
  const card = container.querySelector(".MuiCard-root") as HTMLElement;
  expect(getComputedStyle(card).borderLeftWidth).toBe("4px");
});
