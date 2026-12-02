// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { NoticeItem } from "./NoticeItem";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

it("muestra título y descripción sin chip ni meta por defecto", () => {
  const { container } = renderWithTheme(<NoticeItem title="Condición diagnóstica" description="Falta el certificado." />);
  expect(screen.getByText("Condición diagnóstica")).toBeTruthy();
  expect(screen.getByText("Falta el certificado.")).toBeTruthy();
  expect(container.querySelector(".MuiChip-root")).toBeNull();
  expect(container.querySelector(".MuiTypography-caption")).toBeNull();
});

it("con chip y meta los muestra", () => {
  renderWithTheme(
    <NoticeItem
      title="ANSES"
      description="Tiene otra prestación."
      chip={{ label: "Nueva", color: "warning" }}
      meta="Equipo técnico · 12/11/2026"
    />,
  );
  expect(screen.getByText("Nueva").closest(".MuiChip-root")?.className).toContain("MuiChip-colorWarning");
  expect(screen.getByText("Equipo técnico · 12/11/2026")).toBeTruthy();
});

it("lleva el borde superior del divisor del theme", () => {
  const { container } = renderWithTheme(<NoticeItem title="Aviso" />);
  const root = container.firstElementChild as HTMLElement;
  expect(getComputedStyle(root).borderTopStyle).toBe("solid");
});
