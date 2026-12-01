// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useTheme } from "@mui/material/styles";
import { DsThemeProvider, useDsColorMode } from "./DsThemeProvider";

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
