// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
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

  it("un ítem con reloadDocument deja la navegación al navegador", () => {
    function Ubicacion() {
      return <output aria-label="ruta">{useLocation().pathname}</output>;
    }
    render(
      <ThemeProvider theme={buildTheme("light")}>
        <MemoryRouter initialEntries={["/inicio/"]}>
          <Sidebar
            sections={[
              {
                label: "Celiaquía",
                esModulos: true,
                items: [
                  { label: "Cupos", href: "/celiaquia/cupos/", reloadDocument: true },
                  { label: "Interno", href: "/interno/" },
                ],
              },
            ]}
          />
          <Ubicacion />
        </MemoryRouter>
      </ThemeProvider>,
    );
    const cupos = screen.getByRole("link", { name: "Cupos" });
    expect(cupos.getAttribute("href")).toBe("/celiaquia/cupos/");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    cupos.dispatchEvent(click);
    // The router does not intercept it: the browser performs a full page load.
    expect(click.defaultPrevented).toBe(false);
    expect(screen.getByLabelText("ruta").textContent).toBe("/inicio/");

    fireEvent.click(screen.getByRole("link", { name: "Interno" }));
    expect(screen.getByLabelText("ruta").textContent).toBe("/interno/");
  });
});
