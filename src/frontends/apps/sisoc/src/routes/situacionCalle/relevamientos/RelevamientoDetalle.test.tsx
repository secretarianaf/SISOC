import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { getTheme } from "@sisoc/ui";
import { navigation } from "../../cdfFrame";
import { SituacionCalleShellContext } from "../shellContext";
import { resetFlashForTests } from "./flash";
import { RelevamientoDetalle } from "./RelevamientoDetalle";

const { webGet, webPost } = vi.hoisted(() => ({ webGet: vi.fn(), webPost: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: webPost })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const ID = "0b6d8f3e-1c2a-4f5b-9d7e-123456789abc";
const API = "web/dispositivos/datacalle/relevamientos/";
const FICHA = `/datacalle/relevamientos/${ID}/`;
const session = { user: { username: "u", display_name: "U", avatar_initial: "U", role_label: "R" }, navigation: [], footer_version_label: "v" };
const caso = (n: number, over: Record<string, unknown> = {}) => ({
  id: `c${n}`, codigo: `AB${n}`, persona_texto: "Varón de 18 a 59 años", estado: "completa", estado_display: "Completa",
  es_formulario_menores: false, sin_entrevista_por_franja: false, relevador: "Ana Campo", cargado_completo: "16/09/2026 10:51", url: `/datacalle/casos/c${n}/`, ...over,
});
const ficha = (over: Record<string, unknown> = {}) => ({
  id: ID, denominacion: "Operativo invierno", estado: "planificado", estado_display: "Planificado", provincia: "Buenos Aires", municipio: "Olavarría",
  fase: "espacio_publico", fase_display: "Espacio público", area_operativa: "AO 4", dispositivo: null, localidades: ["Hinojo"],
  fecha_inicio: "15/09/2026", fecha_fin: "17/09/2026", dias: 3, modalidad_papel: true, creado_por: "Gestora Prueba",
  resumen_casos: { casos: 2, grupos: 2, personas_observadas: 5, entrevistas: 1, sin_entrevista: 1, sin_entrevista_por_franja: 0 },
  sincronizado: "16/09/2026 10:51",
  equipo: [{ iniciales: "AC", nombre: "Ana Campo", dni: "30123456" }, { iniciales: "B", nombre: "Beto", dni: "" }],
  observaciones: "", cierre: null, casos: [caso(1), caso(2, { estado: "rechazada", estado_display: "Rechazada" })],
  can_change: true, can_close: true, can_delete: true,
  urls: { list: "/datacalle/relevamientos/", edit: `${FICHA}editar/`, close: `/api/${API}${ID}/cerrar/`, delete: `${FICHA}eliminar/` },
  messages: [], ...over,
});
const cierre = (over: Record<string, unknown> = {}) => ({
  fecha: "18/09/2026 09:30", fecha_dia: "18/09/2026", origen: "web", por: "Gestora Prueba", gps: "-31.4, -64.1",
  observacion_asentamiento: ["Villa"], otra_observacion: "Cerca del río", ...over,
});

function setup(data: unknown, props: { openDelete?: boolean } = {}) {
  webGet.mockImplementation((url: string) => (url === `${API}${ID}/` ? Promise.resolve({ data, status: 200 }) : Promise.reject(new Error(url))));
  return render(
    <ThemeProvider theme={getTheme("light")}>
      <SituacionCalleShellContext.Provider value={session}><RelevamientoDetalle id={ID} {...props} /></SituacionCalleShellContext.Provider>
    </ThemeProvider>,
  );
}
const ready = () => screen.findByRole("heading", { level: 1, name: "Operativo invierno" });

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  resetFlashForTests();
  window.history.replaceState({}, "", FICHA);
  vi.spyOn(navigation, "assign").mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("RelevamientoDetalle", () => {
  it("shows header, subtitle and the Planificado actions and next step", async () => {
    setup(ficha());
    await ready();
    expect(screen.getByText("Espacio público · AO 4 · Buenos Aires · Olavarría · Hinojo")).toBeTruthy();
    expect(screen.getAllByText("Planificado").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Editar" }).getAttribute("href")).toBe(`${FICHA}editar/`);
    expect(screen.getByRole("button", { name: "Eliminar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cerrar relevamiento" })).toBeNull();
    expect(screen.getByText("Próximo paso: el equipo empieza a relevar el 15/09/2026")).toBeTruthy();
  });

  it("puts Editar and Eliminar on the Volver row and Cerrar relevamiento inside the info alert", async () => {
    setup(ficha({ estado: "en_curso", estado_display: "En curso" }));
    await ready();
    const volver = screen.getByRole("link", { name: "Volver" });
    const row = volver.parentElement as HTMLElement;
    expect(within(row).getByRole("link", { name: "Editar" })).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Eliminar" })).toBeTruthy();
    expect(within(screen.getByRole("status")).getByRole("button", { name: "Cerrar relevamiento" })).toBeTruthy();
  });

  it("En curso shows the close step with its body and the button only with can_change", async () => {
    setup(ficha({ estado: "en_curso", estado_display: "En curso" }));
    await ready();
    expect(screen.getByText("Próximo paso: cerrá el operativo cuando termine el trabajo en campo")).toBeTruthy();
    expect(screen.getByText("Los casos llegan a medida que el equipo sincroniza SISOC Mobile. Al cerrarlo, la app deja de aceptar casos y no se puede reabrir. El período planificado termina el 17/09/2026, pero esa fecha no lo cierra.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cerrar relevamiento" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Editar" })).toBeTruthy();
    cleanup();
    setup(ficha({ estado: "en_curso", estado_display: "En curso", can_change: false }));
    await ready();
    expect(screen.queryByRole("button", { name: "Cerrar relevamiento" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Editar" })).toBeNull();
  });

  it("Finalizado has only Eliminar and the success alert", async () => {
    setup(ficha({ estado: "finalizado", estado_display: "Finalizado", cierre: cierre() }));
    await ready();
    expect(screen.getByText("Nada pendiente: operativo cerrado el 18/09/2026")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cerrar relevamiento" })).toBeNull();
    expect(screen.getByRole("button", { name: "Eliminar" })).toBeTruthy();
  });

  it("hides Eliminar without can_delete", async () => {
    setup(ficha({ can_delete: false }));
    await ready();
    expect(screen.queryByRole("button", { name: "Eliminar" })).toBeNull();
  });

  it("shows the five stat cards with captions and the synced line", async () => {
    setup(ficha());
    await ready();
    expect(screen.getByText("Sincronizado desde SISOC Mobile · 16/09/2026 10:51")).toBeTruthy();
    expect(screen.getByText("casos cargados")).toBeTruthy();
    expect(screen.getByText("en 2 grupos")).toBeTruthy();
    expect(screen.getByText("de 5 personas")).toBeTruthy();
    expect(screen.getByText("no aceptó responder")).toBeTruthy();
    expect(screen.getByText("menores de 14 años")).toBeTruthy();
    expect(screen.getByText(/^Personas observadas suma lo registrado en el primer caso de cada grupo\./)).toBeTruthy();
  });

  it("uses singular captions and omits the synced line when null", async () => {
    setup(ficha({ sincronizado: null, resumen_casos: { casos: 1, grupos: 1, personas_observadas: 1, entrevistas: 1, sin_entrevista: 0, sin_entrevista_por_franja: 0 } }));
    await ready();
    expect(screen.getByText("caso cargado")).toBeTruthy();
    expect(screen.getByText("en 1 grupo")).toBeTruthy();
    expect(screen.getByText("de 1 persona")).toBeTruthy();
    expect(screen.queryByText(/Sincronizado desde/)).toBeNull();
  });

  it("opens the Datos del operativo accordion on click", async () => {
    setup(ficha());
    await ready();
    const summary = screen.getByRole("button", { name: /Datos del operativo/ });
    expect(summary.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(summary);
    expect(summary.getAttribute("aria-expanded")).toBe("true");
    for (const text of ["Denominación", "Área operativa", "AO 4", "Provincia", "Olavarría", "Hinojo", "Fecha de inicio", "Fecha de fin", "3 días", "Formato en papel", "Sí", "Gestora Prueba", "Observaciones"]) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText("Cerrado el")).toBeNull();
  });

  it("uses the dispositivo label for alojamiento and a dash for empty observaciones", async () => {
    setup(ficha({ fase: "dispositivo_alojamiento", fase_display: "Dispositivo de alojamiento", dispositivo: "Parador Sur" }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: /Datos del operativo/ }));
    expect(screen.getByText("Dispositivo de alojamiento", { selector: "dt" })).toBeTruthy();
    expect(screen.getAllByText("Parador Sur").length).toBeGreaterThan(0);
    expect(within(screen.getByText("Observaciones").parentElement as HTMLElement).getByText("—")).toBeTruthy();
  });

  it("Finalizado from the app also shows the asentamiento fields; from the web it does not", async () => {
    setup(ficha({ estado: "finalizado", estado_display: "Finalizado", cierre: cierre({ origen: "app" }) }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: /Datos del operativo/ }));
    expect(screen.getByText("18/09/2026 09:30")).toBeTruthy();
    expect(screen.getAllByText("Gestora Prueba").length).toBeGreaterThan(1);
    expect(screen.getByText("Ubicación del asentamiento")).toBeTruthy();
    expect(screen.getByText("-31.4, -64.1")).toBeTruthy();
    expect(screen.getByText("Villa, Cerca del río")).toBeTruthy();
    cleanup();
    setup(ficha({ estado: "finalizado", estado_display: "Finalizado", cierre: cierre({ origen: "web" }) }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: /Datos del operativo/ }));
    expect(screen.getByText("Cerrado el")).toBeTruthy();
    expect(screen.queryByText("Ubicación del asentamiento")).toBeNull();
    expect(screen.queryByText("Observación del asentamiento")).toBeNull();
  });

  it("lists the team with DNI thousands dots and a dash when empty", async () => {
    setup(ficha());
    await ready();
    fireEvent.click(screen.getByRole("button", { name: /Equipo asignado/ }));
    const team = within(screen.getByRole("list", { name: "Equipo asignado" }));
    expect(team.getByText("Ana Campo")).toBeTruthy();
    expect(team.getByText("DNI 30.123.456")).toBeTruthy();
    expect(team.getByText("DNI —")).toBeTruthy();
    expect(team.getByText("AC")).toBeTruthy();
  });

  it("renders the cases card with the loaded cases", async () => {
    setup(ficha());
    await ready();
    expect(screen.getByRole("heading", { name: "Casos relevados" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver caso AB1" })).toBeTruthy();
  });

  it("Cerrar: confirm dialog texts, one POST, flash and reload of the ficha", async () => {
    webPost.mockResolvedValue({ data: { cerrado_ahora: true, message: "x", level: "success", url: FICHA } });
    setup(ficha({ estado: "en_curso", estado_display: "En curso" }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar relevamiento" }));
    const dialog = await screen.findByRole("dialog", { name: "¿Cerrar el relevamiento Operativo invierno?" });
    expect(within(dialog).getByText("En curso · 2 casos · período planificado hasta el 17/09/2026. Al cerrarlo, SISOC Mobile deja de aceptar casos y el operativo ya no se puede editar. No se puede reabrir: si el equipo tiene casos sin sincronizar, esperá a que los envíe.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar relevamiento" }));
    await waitFor(() => expect(navigation.assign).toHaveBeenCalledWith(FICHA));
    expect(webPost).toHaveBeenCalledTimes(1);
    const [url, body] = webPost.mock.calls[0] as [string, FormData];
    expect(url).toBe(`${API}${ID}/cerrar/`);
    expect(body.get("csrfmiddlewaretoken")).toBe("synthetic-csrf-token");
    expect(JSON.parse(window.sessionStorage.getItem("sisoc.situacionCalle.flash") ?? "null")).toEqual({ message: "Relevamiento Operativo invierno cerrado", severity: "success" });
  });

  it("Cerrar: an already closed answer flashes the server message and a failure still reloads without retry", async () => {
    webPost.mockResolvedValue({ data: { cerrado_ahora: false, message: "Ya estaba cerrado.", level: "info", url: FICHA } });
    setup(ficha({ estado: "en_curso", estado_display: "En curso" }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar relevamiento" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cerrar relevamiento" }));
    await waitFor(() => expect(navigation.assign).toHaveBeenCalledWith(FICHA));
    expect(JSON.parse(window.sessionStorage.getItem("sisoc.situacionCalle.flash") ?? "null")).toEqual({ message: "Ya estaba cerrado.", severity: "info" });
    cleanup();
    vi.mocked(navigation.assign).mockClear();
    webPost.mockReset().mockRejectedValue(new Error("boom"));
    setup(ficha({ estado: "en_curso", estado_display: "En curso" }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar relevamiento" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cerrar relevamiento" }));
    await waitFor(() => expect(navigation.assign).toHaveBeenCalledWith(FICHA));
    expect(webPost).toHaveBeenCalledTimes(1);
  });

  it("Cerrar: Cancelar closes the dialog without a POST", async () => {
    setup(ficha({ estado: "en_curso", estado_display: "En curso" }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar relevamiento" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(webPost).not.toHaveBeenCalled();
  });

  it("Eliminar: dialog texts, one POST, flash and navigation to the list url", async () => {
    webPost.mockResolvedValue({ data: { url: "/datacalle/relevamientos/" } });
    setup(ficha());
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    const dialog = await screen.findByRole("dialog", { name: "¿Eliminar el relevamiento Operativo invierno?" });
    expect(within(dialog).getByText("Planificado · Buenos Aires · Olavarría · del 15/09/2026 al 17/09/2026. Se eliminan también sus 2 casos y deja de verse en SISOC Mobile. Usalo solo si el operativo se cargó por error: el operativo y sus casos se pueden recuperar desde la papelera.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar relevamiento y casos" }));
    await waitFor(() => expect(navigation.assign).toHaveBeenCalledWith("/datacalle/relevamientos/"));
    expect(webPost).toHaveBeenCalledTimes(1);
    expect((webPost.mock.calls[0] as [string])[0]).toBe(`${API}${ID}/eliminar/`);
    expect(JSON.parse(window.sessionStorage.getItem("sisoc.situacionCalle.flash") ?? "null")).toEqual({
      message: "Relevamiento Operativo invierno eliminado con sus 2 casos. Está en la papelera", severity: "success",
    });
  });

  it("Eliminar: singular and zero cases wording", async () => {
    webPost.mockResolvedValue({ data: { url: "/datacalle/relevamientos/" } });
    setup(ficha({ municipio: null, resumen_casos: { casos: 1, grupos: 1, personas_observadas: 1, entrevistas: 1, sin_entrevista: 0, sin_entrevista_por_franja: 0 } }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/^Planificado · Buenos Aires · del 15\/09\/2026 al 17\/09\/2026\. Se elimina también su caso y deja de verse/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar relevamiento y casos" }));
    await waitFor(() => expect(navigation.assign).toHaveBeenCalled());
    expect(JSON.parse(window.sessionStorage.getItem("sisoc.situacionCalle.flash") ?? "null").message).toBe("Relevamiento Operativo invierno eliminado con su caso. Está en la papelera");
    cleanup();
    window.sessionStorage.clear();
    setup(ficha({ resumen_casos: { casos: 0, grupos: 0, personas_observadas: 0, entrevistas: 0, sin_entrevista: 0, sin_entrevista_por_franja: 0 }, casos: [] }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    const empty = await screen.findByRole("dialog");
    expect(within(empty).getByText(/del 15\/09\/2026 al 17\/09\/2026\. Deja de verse en SISOC Mobile\. Usalo solo/)).toBeTruthy();
    fireEvent.click(within(empty).getByRole("button", { name: "Eliminar relevamiento y casos" }));
    await waitFor(() => expect(JSON.parse(window.sessionStorage.getItem("sisoc.situacionCalle.flash") ?? "null")?.message).toBe("Relevamiento Operativo invierno eliminado. Está en la papelera"));
  });

  it("openDelete opens the Eliminar dialog on load", async () => {
    setup(ficha(), { openDelete: true });
    expect(await screen.findByRole("dialog", { name: "¿Eliminar el relevamiento Operativo invierno?" })).toBeTruthy();
  });

  it("shows the taken flash and ignores the server messages", async () => {
    window.sessionStorage.setItem("sisoc.situacionCalle.flash", JSON.stringify({ message: "Relevamiento Operativo invierno guardado", severity: "success" }));
    setup(ficha({ messages: [{ message: "Mensaje del servidor", level: "success" }] }));
    expect(await screen.findByText("Relevamiento Operativo invierno guardado")).toBeTruthy();
    expect(screen.queryByText("Mensaje del servidor")).toBeNull();
  });

  it("shows server messages when there is no flash", async () => {
    setup(ficha({ messages: [{ message: "Mensaje del servidor", level: "warning" }] }));
    expect(await screen.findByText("Mensaje del servidor")).toBeTruthy();
  });

  it("rejects a payload without the new contract keys", async () => {
    const resumen: Record<string, unknown> = { ...ficha().resumen_casos };
    delete resumen.grupos;
    setup(ficha({ resumen_casos: resumen }));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
