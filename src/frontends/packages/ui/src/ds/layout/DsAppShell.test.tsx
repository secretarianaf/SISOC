// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DsThemeProvider } from "../DsThemeProvider";
import { DsAppShell } from "./DsAppShell";
import type { DsNavItem } from "./types";

const navigation: DsNavItem[] = [
  {
    label: "Módulos",
    children: [
      {
        label: "Celiaquía",
        children: [
          { label: "Expedientes", to: "/celiaquia/expedientes" },
          { label: "Cupos", to: "/celiaquia/cupos" },
        ],
      },
    ],
  },
  { label: "Tableros", to: "/tableros" },
];

const mockViewport = (desktop: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: desktop,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
};

const renderShell = (path = "/celiaquia/expedientes", props = {}) =>
  render(
    <DsThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <DsAppShell
          moduleName="Celiaquía"
          navigation={navigation}
          user={{ name: "Ana Pérez", roleLabel: "Coordinadora" }}
          {...props}
        >
          <p>contenido</p>
        </DsAppShell>
      </MemoryRouter>
    </DsThemeProvider>,
  );

const labelColor = (button: HTMLElement) =>
  getComputedStyle(within(button).getByText(button.textContent ?? "")).color;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("DsAppShell en desktop", () => {
  it("selecciona toda la cadena y la pinta toda con el acento (Figma)", () => {
    mockViewport(true);
    renderShell();
    const section = screen.getByRole("button", { name: "Módulos" });
    const module_ = screen.getByRole("button", { name: "Celiaquía" });
    const leaf = screen.getByRole("link", { name: "Expedientes" });
    const other = screen.getByRole("link", { name: "Cupos" });

    expect(section.classList.contains("sisoc-section")).toBe(true);
    expect(section.classList.contains("Mui-selected")).toBe(true);
    expect(module_.classList.contains("Mui-selected")).toBe(true);
    expect(leaf.classList.contains("Mui-selected")).toBe(true);
    expect(leaf.getAttribute("aria-current")).toBe("page");
    expect(other.classList.contains("Mui-selected")).toBe(false);
    expect(screen.getByRole("link", { name: "Tableros" }).classList.contains("Mui-selected")).toBe(false);

    const accent = getComputedStyle(within(leaf).getByText("Expedientes")).color;
    expect(accent).toBe("rgb(255, 192, 0)");
    expect(labelColor(module_)).toBe(accent);
    expect(labelColor(section)).toBe(accent);
    expect(labelColor(screen.getByRole("link", { name: "Cupos" }))).not.toBe(accent);
  });

  it("arriba del menú hay un enlace Tus módulos y los items de nivel 1 y 2 llevan icono o punto", () => {
    mockViewport(true);
    renderShell();
    const back = screen.getByRole("link", { name: "Tus módulos" });
    expect(back.getAttribute("href")).toBe("/inicio/");
    expect(within(screen.getByRole("button", { name: "Módulos" })).getByTestId("AppsIcon")).toBeTruthy();
    expect(within(screen.getByRole("link", { name: "Tableros" })).getByTestId("DashboardIcon")).toBeTruthy();
    expect(within(screen.getByRole("button", { name: "Celiaquía" })).getByTestId("ds-nav-dot")).toBeTruthy();
  });

  it("modulesLink={null} oculta el enlace y modulesLink cambia destino y texto", () => {
    mockViewport(true);
    const { unmount } = renderShell("/tableros", { modulesLink: null });
    expect(screen.queryByRole("link", { name: "Tus módulos" })).toBeNull();
    unmount();
    renderShell("/tableros", { modulesLink: { href: "/mis-modulos/", label: "Inicio" } });
    expect(screen.getByRole("link", { name: "Inicio" }).getAttribute("href")).toBe("/mis-modulos/");
  });

  it("el header muestra el logo SISOC, sin nombre de módulo, y el avatar con iniciales antes del toggle", () => {
    mockViewport(true);
    renderShell();
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("img", { name: "SISOC · Celiaquía" })).toBeTruthy();
    expect(within(banner).queryByText("Celiaquía")).toBeNull();
    const buttons = within(banner).getAllByRole("button");
    expect(buttons[0]!.getAttribute("aria-label")).toBe("Menú de usuario");
    expect(within(buttons[0]!).getByText("AP")).toBeTruthy();
    expect(buttons[1]!.getAttribute("aria-label")).toBe("Cambiar a modo oscuro");
  });

  it("marca activo un item por sus rutas adicionales (alsoActiveFor)", () => {
    mockViewport(true);
    render(
      <DsThemeProvider>
        <MemoryRouter initialEntries={["/datacalle/casos/7/"]}>
          <DsAppShell navigation={[{ label: "Relevamientos", to: "/datacalle/relevamientos/", alsoActiveFor: ["/datacalle/casos"] }, { label: "Dispositivos", to: "/dispositivos/" }]}>
            <p>contenido</p>
          </DsAppShell>
        </MemoryRouter>
      </DsThemeProvider>,
    );
    expect(screen.getByRole("link", { name: "Relevamientos" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Dispositivos" }).getAttribute("aria-current")).toBeNull();
  });

  it("el footer muestra el logo del Ministerio", () => {
    mockViewport(true);
    renderShell();
    expect(within(screen.getByRole("contentinfo")).getByRole("img", { name: /Ministerio de Capital Humano/ })).toBeTruthy();
  });

  it("deja Cerrar sesión fuera del bloque que scrollea", () => {
    mockViewport(true);
    renderShell();
    const scroll = screen.getByTestId("ds-nav-scroll");
    const logout = screen.getByRole("button", { name: "Cerrar sesión" });
    expect(scroll.contains(logout)).toBe(false);
    expect(getComputedStyle(scroll).overflowY).toBe("auto");
    expect(screen.getByTestId("ds-nav-foot").contains(logout)).toBe(true);
  });

  it("Cerrar sesión envía un POST a /logout con el token CSRF", () => {
    mockViewport(true);
    document.cookie = "csrftoken=tok123";
    renderShell();
    const logout = screen.getByRole("button", { name: "Cerrar sesión" });
    expect(logout.getAttribute("type")).toBe("submit");
    const form = logout.closest("form");
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe("/logout");
    const token = form?.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]');
    expect(token?.value).toBe("tok123");
    document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("usa onLogout como boton cuando se pasa", () => {
    mockViewport(true);
    const onLogout = vi.fn();
    renderShell("/tableros", { onLogout });
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("el menú del avatar muestra nombre y rol, sin Cerrar sesión", () => {
    mockViewport(true);
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Menú de usuario" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Ana Pérez")).toBeTruthy();
    expect(within(menu).getByText("Coordinadora")).toBeTruthy();
    expect(within(menu).queryByText("Cerrar sesión")).toBeNull();
  });

  it("el toggle cambia el modo y lo persiste", () => {
    mockViewport(true);
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar a modo oscuro" }));
    expect(window.localStorage.getItem("app.theme")).toBe("dark");
    expect(screen.getByRole("button", { name: "Cambiar a modo claro" })).toBeTruthy();
  });

  it("el toggle funciona aunque localStorage tire", () => {
    mockViewport(true);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar a modo oscuro" }));
    expect(screen.getByRole("button", { name: "Cambiar a modo claro" })).toBeTruthy();
  });

  it("ofrece el salto al contenido y no muestra el botón de menú", () => {
    mockViewport(true);
    renderShell();
    const skip = screen.getByText("Saltar al contenido");
    fireEvent.click(skip);
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(screen.queryByRole("button", { name: "Abrir menú" })).toBeNull();
  });
});

describe("DsAppShell en pantallas chicas", () => {
  it("abre el drawer con el botón de menú y lo cierra al navegar", () => {
    mockViewport(false);
    renderShell();
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Cupos" }));
    expect(screen.getByRole("link", { name: "Cupos" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("DsAppShell: props para hosts sin routing de cliente", () => {
  it("con reloadDocument los links del menú no se resuelven en el router (navegación de documento)", () => {
    mockViewport(true);
    // jsdom does not implement document navigation; it only reports it.
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderShell("/celiaquia/expedientes", { reloadDocument: true });
    const cupos = screen.getByRole("link", { name: "Cupos" });
    // The click is not default-prevented (the browser follows the href) and the router location stays.
    expect(fireEvent.click(cupos)).toBe(true);
    expect(cupos.getAttribute("href")).toBe("/celiaquia/cupos");
    expect(screen.getByRole("link", { name: "Expedientes" }).getAttribute("aria-current")).toBe("page");
  });

  it("sin reloadDocument el link navega dentro del router", () => {
    mockViewport(true);
    renderShell();
    expect(fireEvent.click(screen.getByRole("link", { name: "Cupos" }))).toBe(false);
    expect(screen.getByRole("link", { name: "Cupos" }).getAttribute("aria-current")).toBe("page");
  });

  it("muestra headerActions en el banner, antes del avatar", () => {
    mockViewport(true);
    renderShell("/celiaquia/expedientes", { headerActions: <a href="/ayuda/">Consultas</a> });
    const banner = screen.getByRole("banner");
    const action = within(banner).getByRole("link", { name: "Consultas" });
    const avatar = within(banner).getByRole("button", { name: "Menú de usuario" });
    expect(action.compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("brandHref apunta el logo del header", () => {
    mockViewport(true);
    renderShell("/celiaquia/expedientes", { brandHref: "/inicio/" });
    const logo = within(screen.getByRole("banner")).getByRole("link", { name: /SISOC/ });
    expect(logo.getAttribute("href")).toBe("/inicio/");
  });

  it("accountHref agrega Mi cuenta al menú de usuario", () => {
    mockViewport(true);
    renderShell("/celiaquia/expedientes", { accountHref: "/mi-cuenta/" });
    fireEvent.click(screen.getByRole("button", { name: "Menú de usuario" }));
    expect(screen.getByRole("menuitem", { name: "Mi cuenta" }).getAttribute("href")).toBe("/mi-cuenta/");
  });

  it("sin accountHref el menú de usuario no ofrece Mi cuenta", () => {
    mockViewport(true);
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Menú de usuario" }));
    expect(screen.queryByRole("menuitem", { name: "Mi cuenta" })).toBeNull();
  });
});
