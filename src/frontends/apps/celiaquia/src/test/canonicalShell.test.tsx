// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@sisoc/ui";
import { App } from "../App";
import { api } from "../api";
import { seccionesCanonicas } from "../navegacion";
import { matchCanonicalScreen } from "../canonical/screens";

vi.mock("../api", () => ({ api: { sesion: { obtener: vi.fn() }, reporte: { obtener: vi.fn() } } }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const enlaces = (accesos?: { expedientes: boolean; cupos: boolean; reporte: boolean }) =>
  seccionesCanonicas(accesos).flatMap((s) => s.items);

describe("seccionesCanonicas", () => {
  it("enlaza las URLs canónicas con recarga completa, para que Django las autorice", () => {
    expect(enlaces()).toEqual([
      { label: "Expedientes", href: "/celiaquia/expedientes/", reloadDocument: true },
      { label: "Cupos", href: "/celiaquia/cupos/", reloadDocument: true },
      { label: "Reporte", href: "/reporter-provincias/", reloadDocument: true },
    ]);
  });

  it("oculta lo que la sesión no puede abrir", () => {
    expect(enlaces({ expedientes: true, cupos: false, reporte: false }).map((n) => n.label)).toEqual(["Expedientes"]);
  });
});

describe("pantallas canónicas", () => {
  it("se muestran dentro del marco de SISOC, con encabezado y menú del módulo", async () => {
    vi.mocked(api.sesion.obtener).mockResolvedValue({
      id: 1, nombre: "Ana Sol", rol: null, provincia: null,
      accesos: { expedientes: true, cupos: false, reporte: true },
    });
    // The screen's projection never resolves: only the frame is under test.
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const screenMatch = matchCanonicalScreen("/celiaquia/cupos/");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <MemoryRouter initialEntries={["/celiaquia/cupos/"]}>
            <App canonicalScreen={screenMatch} />
          </MemoryRouter>
        </ThemeProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText("SISOC")).toBeTruthy();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    const menu = await screen.findByRole("link", { name: "Expedientes" });
    expect(menu.getAttribute("href")).toBe("/celiaquia/expedientes/");
    expect(await screen.findByText("AS")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Cupos" })).toBeNull();
    // The canonical screen itself renders inside the frame's single <main>.
    expect(within(screen.getByRole("main")).getByRole("heading", { level: 1 })).toBeTruthy();
  });
});
