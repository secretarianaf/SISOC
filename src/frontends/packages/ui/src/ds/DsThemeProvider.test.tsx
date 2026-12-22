// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useTheme } from "@mui/material/styles";
import { DsThemeProvider, useDsColorMode } from "./DsThemeProvider";

function luminance(hex: string) {
  const channels = hex.slice(1).match(/../g)!.map((value) => parseInt(value, 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return channels.reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index]!, 0);
}

function contrast(first: string, second: string) {
  const values = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (values[1]! + 0.05) / (values[0]! + 0.05);
}

function Probe() {
  const { mode, toggle } = useDsColorMode();
  const theme = useTheme();
  return (
    <button onClick={toggle} data-bg={theme.palette.background.default}>
      {mode}
    </button>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("DsThemeProvider", () => {
  it.each(["light", "dark"] as const)("el borde de los campos outlined llega a 3:1 en %s (v6)", (mode) => {
    window.localStorage.setItem("app.theme", mode);
    function Capture() {
      const { palette } = useTheme();
      return (
        <i
          data-testid="palette"
          data-border={palette.input.outlinedBorder}
          data-paper={palette.background.paper}
          data-default={palette.background.default}
        />
      );
    }
    render(
      <DsThemeProvider>
        <Capture />
      </DsThemeProvider>,
    );
    const { border, paper, base } = (() => {
      const el = screen.getByTestId("palette");
      return { border: el.dataset.border!, paper: el.dataset.paper!, base: el.dataset.default! };
    })();
    expect(contrast(border, paper)).toBeGreaterThanOrEqual(3);
    expect(contrast(border, base)).toBeGreaterThanOrEqual(3);
  });

  it("arranca en claro y alterna a oscuro con la paleta de getTheme", () => {
    render(
      <DsThemeProvider>
        <Probe />
      </DsThemeProvider>,
    );
    const button = screen.getByRole("button");
    expect(button.textContent).toBe("light");
    expect(button.getAttribute("data-bg")).toBe("#F5F5F4");
    fireEvent.click(button);
    expect(button.textContent).toBe("dark");
    expect(button.getAttribute("data-bg")).toBe("#1C1917");
  });

  it("persiste el modo en la clave compartida app.theme y lo recupera", () => {
    const { unmount } = render(
      <DsThemeProvider>
        <Probe />
      </DsThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(window.localStorage.getItem("app.theme")).toBe("dark");
    unmount();
    render(
      <DsThemeProvider>
        <Probe />
      </DsThemeProvider>,
    );
    expect(screen.getByRole("button").textContent).toBe("dark");
  });

  it("sigue funcionando si localStorage tira", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    render(
      <DsThemeProvider>
        <Probe />
      </DsThemeProvider>,
    );
    const button = screen.getByRole("button");
    expect(button.textContent).toBe("light");
    fireEvent.click(button);
    expect(button.textContent).toBe("dark");
  });
});
