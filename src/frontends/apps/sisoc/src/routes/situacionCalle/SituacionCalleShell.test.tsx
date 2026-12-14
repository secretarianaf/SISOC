import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../../App";
import { SITUACION_CALLE_CONSULTAS_URL } from "../cdfFrame";
import { readyContext } from "../testFixtures";

const { webGet } = vi.hoisted(() => ({ webGet: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: vi.fn() })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const ID = "0b6d8f3e-1c2a-4f5b-9d7e-123456789abc";
const session = {
  ...readyContext,
  navigation: [
    { id: "inicio", label: "Inicio", href: "/inicio/", children: [] },
    {
      id: "legajos", label: "Legajos", href: null, children: [
        {
          id: "situacion-de-calle", label: "Situación de Calle", href: null, children: [
            { id: "dispositivos_listar", label: "Ver Dispositivos", href: "/dispositivos/", children: [] },
            { id: "datacalle_relevamientos_listar", label: "Relevamientos DataCalle", href: "/datacalle/relevamientos/", children: [] },
          ],
        },
      ],
    },
    { id: "mi_cuenta", label: "Mi cuenta", href: "/mi-cuenta/", children: [] },
  ],
};
const caso = {
  id: ID, titulo: "Caso AB12", estado: "completa", estado_display: "Completa", origen_display: "App", relevador: "Ana Campo",
  fecha_inicio: "16/09/2026 10:05", variante_etiqueta: "", es_formulario_menores: false, sin_entrevista_por_franja: false,
  persona_entrevistada_etiqueta: "", respuestas: [], relevamiento: { id: "r1", denominacion: "Operativo invierno", url: "/datacalle/relevamientos/r1/" }, es_version_anterior: false, secciones: [], breadcrumb: [{ text: "Relevamientos", url: "/datacalle/relevamientos/" }], messages: [],
};

function serve(path: string, pageStatus = 200, sessionStatus = 200, sessionData: unknown = session) {
  webGet.mockImplementation((url: string) => {
    if (url === "web/session/") return Promise.resolve({ data: sessionData, status: sessionStatus });
    if (url === `web/dispositivos/datacalle/casos/${ID}/`) return Promise.resolve({ data: caso, status: pageStatus });
    return Promise.resolve({ data: {}, status: 404 });
  });
  window.history.replaceState({}, "", path);
  return render(<App />);
}
const sessionCalls = () => webGet.mock.calls.filter(([url]) => url === "web/session/").length;

// Desktop viewport: the DS sidebar is permanent only when the `md` min-width query matches.
const desktop = () => vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
  matches: query.includes("min-width"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
})));

beforeEach(() => { vi.clearAllMocks(); document.title = "SISOC"; desktop(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Situación de Calle DS shell", () => {
  it("frames a DataCalle screen with the DS shell and one session request", async () => {
    serve(`/datacalle/casos/${ID}/`);

    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Caso AB12" })).not.toBeNull());
    const nav = screen.getByRole("navigation");
    expect(within(nav).getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Relevamientos", "/datacalle/relevamientos/"],
      ["Dispositivos", "/dispositivos/"],
    ]);
    expect(document.querySelector("#sisoc-navigation")).toBeNull();
    expect(sessionCalls()).toBe(1);
    expect(document.title).toBe("SISOC - Caso AB12");
    expect(screen.getByRole("link", { name: "Volver" })).not.toBeNull();
    const consultas = screen.getByRole("link", { name: "Consultas (se abre en una nueva pestaña)" });
    expect(consultas.getAttribute("href")).toBe(SITUACION_CALLE_CONSULTAS_URL);
    expect(consultas.getAttribute("target")).toBe("_blank");
    expect(consultas.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("offers Mi cuenta in the user menu", async () => {
    serve(`/datacalle/casos/${ID}/`);

    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Caso AB12" })).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Menú de usuario" }));
    expect(screen.getByRole("menuitem", { name: "Mi cuenta" }).getAttribute("href")).toBe("/mi-cuenta/");
  });

  it("frames a Dispositivos screen with the same menu and no legacy shell", async () => {
    serve("/dispositivos/");

    await waitFor(() => expect(screen.getByText("No se encontró la página.")).not.toBeNull());
    expect(within(screen.getByRole("navigation")).getAllByRole("link").map((l) => l.textContent)).toEqual(["Relevamientos", "Dispositivos"]);
    expect(document.querySelector("#sisoc-navigation")).toBeNull();
    expect(sessionCalls()).toBe(1);
  });

  it("shows the access error when the session is forbidden", async () => {
    serve("/dispositivos/", 200, 403, { detail: "forbidden" });

    await waitFor(() => expect(document.title).toBe("SISOC - Error 403"));
    expect(document.querySelector("#sisoc-navigation")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
