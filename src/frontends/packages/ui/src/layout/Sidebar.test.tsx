// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@mui/material/styles";
import { buildTheme } from "../theme.celiaquia";
import { Sidebar } from "./Sidebar";

afterEach(() => {
  cleanup();
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
});

describe("Sidebar", () => {
  it("Cerrar sesión envía un POST a /logout con el token CSRF", () => {
    document.cookie = "csrftoken=abc456";
    render(
      <ThemeProvider theme={buildTheme("light")}>
        <MemoryRouter>
          <Sidebar sections={[{ label: "Reportes", items: [{ label: "Resumen", href: "/reporte" }] }]} />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const logout = screen.getByRole("button", { name: "Cerrar sesión" });
    expect(logout.getAttribute("type")).toBe("submit");
    const form = logout.closest("form");
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe("/logout");
    expect(form?.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value).toBe("abc456");
  });
});
