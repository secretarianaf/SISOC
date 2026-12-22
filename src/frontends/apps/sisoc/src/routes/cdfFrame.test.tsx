import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { CdfHeaderActions, headerItemsFor, renderCdf, SITUACION_CALLE_CONSULTAS_URL, useCdfPage } from "./cdfFrame";
import { readyContext, setViewport } from "./testFixtures";
import { SituacionCalleShellContext } from "./situacionCalle/shellContext";

const { webGet } = vi.hoisted(() => ({ webGet: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: vi.fn() })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

describe("Situación de Calle Mesa de Ayuda in the header (#2938)", () => {
  afterEach(cleanup);

  it.each(["/dispositivos/", "/dispositivos/7/", "/dispositivos/mapa/", "/datacalle/relevamientos/", "/datacalle/casos/abc/"])(
    "adds the Consultas item on %s",
    (pathname) => {
      render(<ul>{headerItemsFor(pathname)}</ul>);
      const consultas = screen.getByRole("link", { name: "Consultas (se abre en una nueva pestaña)" });
      expect(consultas.getAttribute("href")).toBe("https://consultas.capitalhumano.gob.ar/canales/equipo-situacion-de-calle");
      expect(consultas.getAttribute("href")).toBe(SITUACION_CALLE_CONSULTAS_URL);
      expect(consultas.getAttribute("target")).toBe("_blank");
      expect(consultas.getAttribute("rel")).toBe("noopener noreferrer");
    },
  );

  it.each(["/centrodefamilia/", "/centrodefamilia/7/", "/dispositivosx/", "/comedores/"])("adds nothing on %s", (pathname) => {
    expect(headerItemsFor(pathname)).toBeUndefined();
  });
});

describe("CDF frame outside the Situación de Calle DS shell", () => {
  afterEach(cleanup);

  it("keeps the legacy SisocShell and requests the session itself", async () => {
    setViewport(false);
    webGet.mockImplementation((url: string) =>
      Promise.resolve(url === "web/session/" ? { data: readyContext, status: 200 } : { data: { messages: [] }, status: 200 }));
    const valid = (v: unknown): v is { messages: [] } => !!v && typeof v === "object";
    function Page() {
      const state = useCdfPage("web/cdf/algo/", valid);
      return renderCdf(state, () => ({ title: "Algo", breadcrumb: null, content: <p>contenido CDF</p> }));
    }
    render(<Page />);
    await waitFor(() => expect(screen.getByText("contenido CDF")).not.toBeNull());
    expect(document.querySelector("#sisoc-navigation")).not.toBeNull();
    expect(webGet.mock.calls.filter(([url]) => url === "web/session/")).toHaveLength(1);
  });
});

describe("CDF content inside the DS shell", () => {
  afterEach(cleanup);
  const valid = (v: unknown): v is { messages: [] } => !!v && typeof v === "object";
  const setup = (page: { hideBack?: boolean; headerActions?: React.ReactNode }) => {
    setViewport(false);
    webGet.mockImplementation(() => Promise.resolve({ data: { messages: [] }, status: 200 }));
    function Page() {
      const state = useCdfPage("web/cdf/algo/", valid);
      return renderCdf(state, () => ({ title: "Algo", breadcrumb: null, backHref: "/atras/", ...page, content: <p>contenido DS<CdfHeaderActions><button>Accion</button></CdfHeaderActions></p> }));
    }
    return render(<SituacionCalleShellContext.Provider value={readyContext}><Page /></SituacionCalleShellContext.Provider>);
  };

  it("draws the page actions on the same row as Volver", async () => {
    setup({ headerActions: <button>Fija</button> });
    await waitFor(() => expect(screen.getByText(/contenido DS/)).not.toBeNull());
    const row = screen.getByRole("link", { name: "Volver" }).parentElement as HTMLElement;
    expect(within(row).getByRole("button", { name: "Accion" })).not.toBeNull();
    expect(within(row).getByRole("button", { name: "Fija" })).not.toBeNull();
  });

  it("hideBack removes Volver but keeps the actions", async () => {
    setup({ hideBack: true });
    await waitFor(() => expect(screen.getByText(/contenido DS/)).not.toBeNull());
    expect(screen.queryByRole("link", { name: "Volver" })).toBeNull();
    expect(screen.getByRole("button", { name: "Accion" })).not.toBeNull();
  });
});
