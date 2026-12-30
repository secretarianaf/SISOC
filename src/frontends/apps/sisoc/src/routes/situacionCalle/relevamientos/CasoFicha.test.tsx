import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../../../App";
import { readyContext, setViewport } from "../../testFixtures";
import { resetFlashForTests, setFlash } from "./flash";

const { webGet } = vi.hoisted(() => ({ webGet: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: vi.fn() })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const ID = "0b6d8f3e-1c2a-4f5b-9d7e-123456789abc";
const REL_URL = "/datacalle/relevamientos/11111111-2222-4333-8444-555555555555/";
const session = {
  ...readyContext,
  navigation: [
    { id: "inicio", label: "Inicio", href: "/inicio/", children: [] },
    { id: "legajos", label: "Legajos", href: null, children: [
      { id: "situacion-de-calle", label: "Situación de Calle", href: null, children: [
        { id: "datacalle_relevamientos_listar", label: "Relevamientos DataCalle", href: "/datacalle/relevamientos/", children: [] },
      ] },
    ] },
  ],
};
const items = (n: string) => [{ etiqueta: `Pregunta ${n}`, valor: `Respuesta ${n}`, historico: false }];
const caso = (over: Record<string, unknown> = {}) => ({
  id: ID, titulo: "Caso THPE23052011", estado: "completa", estado_display: "Completa", origen_display: "App", relevador: "Melisa Silva",
  fecha_inicio: "15/10/2026 12:34", variante_etiqueta: "", es_formulario_menores: false, sin_entrevista_por_franja: false,
  persona_entrevistada_etiqueta: "ETIQUETA-SECRETA (persona 2)",
  respuestas: [{ titulo: "Legacy", items: [{ etiqueta: "PREGUNTA-LEGACY", valor: "VALOR-LEGACY", historico: false }] }],
  breadcrumb: [{ text: "Relevamientos", url: "/datacalle/relevamientos/" }], messages: [],
  relevamiento: { id: "r1", denominacion: "Recorrido nocturna Hinojo", url: REL_URL }, es_version_anterior: false,
  secciones: [
    { id: "inicio", titulo: "Inicio de la encuesta", items: items("A") },
    { id: "persona", titulo: "La persona", items: [{ etiqueta: "Edad", valor: "", historico: false }, { etiqueta: "Otros asentamientos", valor: "Sí", historico: true }] },
    { id: "trayectoria", titulo: "Trayectoria, ingresos y cierre", items: [] },
  ], ...over,
});
const textOf = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

function serve(data: unknown) {
  webGet.mockImplementation((url: string) => {
    if (url === "web/session/") return Promise.resolve({ data: session, status: 200 });
    if (url === `web/dispositivos/datacalle/casos/${ID}/`) return Promise.resolve({ data, status: 200 });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  window.history.replaceState({}, "", `/datacalle/casos/${ID}/`);
  return render(<App />);
}
const ready = () => waitFor(() => expect(screen.getByRole("heading", { level: 1 })).not.toBeNull());

beforeEach(() => {
  vi.clearAllMocks(); document.title = "SISOC"; setViewport(false); resetFlashForTests(); window.sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("CasoFicha", () => {
  it("shows the header with title, chip, subtitle and Volver to the relevamiento", async () => {
    serve(caso());
    await ready();
    expect(textOf(screen.getByRole("heading", { level: 1 }))).toBe("Caso THPE23052011");
    expect(screen.getByText("Completa")).not.toBeNull();
    expect(screen.getByText("Recorrido nocturna Hinojo · relevado por Melisa Silva el 15/10/2026 12:34 desde SISOC Mobile")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Volver" }).getAttribute("href")).toBe(REL_URL);
    expect(screen.getByText("Formulario de 18 años o más")).not.toBeNull();
  });

  it("omits the relevador and the date when missing and names the web origin", async () => {
    serve(caso({ relevador: null, fecha_inicio: "", origen_display: "Backoffice" }));
    await ready();
    expect(screen.getByText("Recorrido nocturna Hinojo · relevado desde la web")).not.toBeNull();
  });

  it("explains the 14 to 17 form", async () => {
    serve(caso({ es_formulario_menores: true }));
    await ready();
    expect(screen.getByText("Formulario de 14 a 17 años")).not.toBeNull();
    expect(screen.getByText(/Se relevan el código de identificación y los vínculos, el documento, el nivel educativo, dónde duerme esta noche y desde cuándo está en situación de calle\. Las demás preguntas no se hacen: no son datos faltantes\./)).not.toBeNull();
    expect(screen.queryByText("Formulario de 18 años o más")).toBeNull();
  });

  it("shows the Rechazada variant and hides empty sections", async () => {
    serve(caso({ estado: "rechazada", estado_display: "Rechazada" }));
    await ready();
    expect(screen.getByText("Rechazada")).not.toBeNull();
    expect(screen.getByText("La persona no aceptó responder: solo se muestran el inicio y el consentimiento.")).not.toBeNull();
    expect(screen.queryByText("Trayectoria, ingresos y cierre")).toBeNull();
    expect(screen.getByText("Inicio de la encuesta")).not.toBeNull();
  });

  it("shows the age-band variant", async () => {
    serve(caso({ estado: "rechazada", estado_display: "Rechazada", sin_entrevista_por_franja: true }));
    await ready();
    expect(screen.getByText("Sin entrevista por edad")).not.toBeNull();
    expect(screen.getByText("Menor de 14 años: solo se muestran el inicio y lo observado.")).not.toBeNull();
    expect(screen.queryByText("Trayectoria, ingresos y cierre")).toBeNull();
  });

  it("flags the previous questionnaire version and the retired questions", async () => {
    serve(caso({ es_version_anterior: true }));
    await ready();
    expect(screen.getByText("Versión anterior del cuestionario")).not.toBeNull();
    expect(screen.getByText("Las preguntas que ya no se hacen se muestran igual, marcadas como retiradas.")).not.toBeNull();
    expect(screen.getAllByText("Retirada")).toHaveLength(1);
  });

  it("starts the three sections collapsed and expands them to show the items", async () => {
    serve(caso());
    await ready();
    const buttons = ["Inicio de la encuesta", "La persona", "Trayectoria, ingresos y cierre"].map((n) => screen.getByRole("button", { name: n }));
    expect(buttons.map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false", "false"]);
    buttons.forEach((b) => fireEvent.click(b));
    expect(buttons.map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", "true", "true"]);
    expect(screen.getByText("Pregunta A")).not.toBeNull();
    expect(screen.getByText("Respuesta A")).not.toBeNull();
    expect(screen.getByText("Edad").parentElement?.textContent).toBe("Edad—");
    expect(screen.getByText("Sin datos en esta sección.")).not.toBeNull();
  });

  it("never renders the legacy answers nor the interviewed-person label", async () => {
    serve(caso());
    await ready();
    ["PREGUNTA-LEGACY", "VALOR-LEGACY", "ETIQUETA-SECRETA", "(persona 2)"].forEach((t) => {
      expect(document.body.textContent).not.toContain(t);
    });
  });

  it("notifies the taken flash instead of the server messages", async () => {
    setFlash({ message: "Relevamiento guardado.", severity: "success" });
    serve(caso({ messages: [{ message: "Mensaje del servidor", level: "info" }] }));
    await waitFor(() => expect(screen.getByText("Relevamiento guardado.")).not.toBeNull());
    expect(screen.queryByText("Mensaje del servidor")).toBeNull();
  });

  it("notifies the server messages when there is no flash", async () => {
    serve(caso({ messages: [{ message: "Mensaje del servidor", level: "warning" }] }));
    await waitFor(() => expect(screen.getByText("Mensaje del servidor")).not.toBeNull());
  });
});
