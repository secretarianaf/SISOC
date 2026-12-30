import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../../../App";
import { navigation } from "../../cdfFrame";
import { lookups } from "../../datacalleRelevamientoForm";
import { readyContext } from "../../testFixtures";
import { resetFlashForTests } from "./flash";

const { webGet, webPost } = vi.hoisted(() => ({ webGet: vi.fn(), webPost: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: webPost })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const ID = "0b6d8f3e-1c2a-4f5b-9d7e-123456789abc";
const API = "web/dispositivos/datacalle/relevamientos/";
const session = {
  ...readyContext,
  navigation: [
    {
      id: "legajos", label: "Legajos", href: null, children: [{
        id: "situacion-de-calle", label: "Situación de Calle", href: null, children: [
          { id: "dispositivos_listar", label: "Ver Dispositivos", href: "/dispositivos/", children: [] },
          { id: "datacalle_relevamientos_listar", label: "Relevamientos DataCalle", href: "/datacalle/relevamientos/", children: [] },
        ],
      }],
    },
  ],
};
type Over = Record<string, unknown>;
const campo = (name: string, over: Over = {}) => ({ name, label: name, required: false, disabled: false, widget: "text", help_text: "", value: "", attrs: {}, ...over });
const formulario = (over: Over = {}, values: Over = {}) => {
  const base = [
    campo("denominacion", { label: "Denominación", required: true }),
    campo("provincia", { label: "Provincia", required: true, widget: "select", choices: [{ value: "", label: "---------" }, { value: "1", label: "Córdoba" }, { value: "2", label: "Salta" }] }),
    campo("municipio", { label: "Municipio", widget: "select", choices: [{ value: "", label: "---------" }] }),
    campo("localidades", { label: "Localidades", widget: "selectmultiple", value: [], choices: [] }),
    campo("fase", { label: "Fase", required: true, widget: "select", choices: [{ value: "", label: "---------" }, { value: "espacio_publico", label: "Espacio público" }, { value: "dispositivo_alojamiento", label: "Dispositivo de alojamiento" }] }),
    campo("area_operativa", { label: "Área operativa" }),
    campo("dispositivo", { label: "Dispositivo", widget: "select", choices: [{ value: "", label: "---------" }, { value: "3", label: "Refugio Norte" }] }),
    campo("fecha_inicio", { label: "Fecha de inicio", required: true, widget: "date" }),
    campo("fecha_fin", { label: "Fecha de fin", required: true, widget: "date" }),
    campo("modalidad_papel", { label: "Formato en papel", widget: "checkbox", value: false }),
    campo("equipo", { label: "Equipo", widget: "selectmultiple", value: [], choices: [{ value: "5", label: "Ana Campo" }, { value: "6", label: "Beto Paz" }] }),
    campo("observaciones", { label: "Observaciones", widget: "textarea" }),
  ].map((f) => (f.name in values ? { ...f, value: values[f.name] } : f));
  return {
    titulo: "Planificar relevamiento", fields: base, errors: {}, non_field_errors: [], can_add_dispositivo: true,
    urls: { cancel: "/datacalle/relevamientos/", add_dispositivo: "/dispositivos/crear/", municipios: "/ajax/load-municipios/", localidades: "/ajax/load-localidades/",
      dispositivos: "/api/web/dispositivos/datacalle/opciones/dispositivos/", relevadores: "/api/web/dispositivos/datacalle/opciones/relevadores/" },
    messages: [], ...over,
  };
};
const completo = { denominacion: "Operativo invierno", provincia: "1", fase: "espacio_publico", area_operativa: "Plaza", fecha_inicio: "2026-09-15", fecha_fin: "2026-09-17", equipo: ["5"] };

function setup(path: string, data: unknown) {
  webGet.mockImplementation((url: string) => {
    if (url === "web/session/") return Promise.resolve({ data: session, status: 200 });
    if (url === `${API}formulario/` || url === `${API}${ID}/formulario/`) return Promise.resolve({ data, status: 200 });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  window.history.replaceState({}, "", path);
  return render(<App />);
}
const crear = (data: unknown, search = "") => setup(`/datacalle/relevamientos/crear/${search}`, data);
const assign = () => vi.spyOn(navigation, "assign").mockImplementation(() => undefined);
const desktop = () => vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
  matches: query.includes("min-width"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
})));
const SECCIONES = ["Identificación", "Dónde se releva", "Cuándo", "Equipo"];
const ready = (title = "Planificar relevamiento") => screen.findByRole("heading", { level: 1, name: title });
const summary = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
async function abrir(...names: string[]) {
  for (const n of names) if (summary(n).getAttribute("aria-expanded") === "false") fireEvent.click(summary(n));
  await waitFor(() => names.forEach((n) => expect(summary(n).getAttribute("aria-expanded")).toBe("true")));
}
async function elegir(combo: RegExp, option: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: combo }));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}
const guardar = (name = "Planificar relevamiento") => fireEvent.click(screen.getByRole("button", { name }));
const body = (call = 0) => webPost.mock.calls[call][1] as FormData;

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  resetFlashForTests();
  desktop();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Planificar relevamiento", () => {
  it("renders the header, four collapsed sections and a noValidate form", async () => {
    crear(formulario());
    await ready();

    expect(screen.getByText("Situación de calle · el operativo le llega como tarea al equipo en SISOC Mobile")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Volver" }).getAttribute("href")).toBe("/datacalle/relevamientos/");
    for (const s of SECCIONES) expect(summary(s).getAttribute("aria-expanded"), s).toBe("false");
    expect(screen.getByRole("button", { name: "Planificar relevamiento" }).closest("form")?.hasAttribute("novalidate")).toBe(true);
    expect(screen.getByRole("link", { name: "Cancelar" }).getAttribute("href")).toBe("/datacalle/relevamientos/");
    expect(screen.getByRole("button", { name: "Planificar relevamiento" }).getAttribute("type")).toBe("submit");
  });

  it("shows the helper texts of Identificación and Equipo", async () => {
    crear(formulario());
    await ready();
    await abrir("Identificación", "Equipo");

    expect(screen.getByText("Se releva en papel y los casos se cargan después en SISOC Mobile.")).not.toBeNull();
    expect(screen.getByText("Solo personas con el rol DataCalle de la provincia. Si falta alguien, se da de alta en Usuarios.")).not.toBeNull();
  });

  it("validates before posting, opens the sections with errors and counts the fields", async () => {
    crear(formulario({}, { fase: "espacio_publico", fecha_inicio: "2026-09-17", fecha_fin: "2026-09-15" }));
    await ready();
    guardar();

    expect((await screen.findByRole("alert")).textContent).toContain("Revisá 4 campos");
    expect(screen.getByRole("alert").textContent).toContain("Identificación, Dónde se releva, Cuándo, Equipo");
    for (const m of ["Escribí un nombre para el operativo", "Escribí el área operativa", "Tiene que ser igual o posterior a la fecha de inicio (17/09/2026)",
      "Elegí al menos una persona para el equipo"]) {
      expect(screen.getByText(m), m).not.toBeNull();
    }
    for (const s of SECCIONES) expect(summary(s).getAttribute("aria-expanded"), s).toBe("true");
    expect(webPost).not.toHaveBeenCalled();
  });

  it("uses the singular for one error and keeps the error count visible on a collapsed section", async () => {
    crear(formulario({}, { ...completo, equipo: [] }));
    await ready();
    guardar();

    expect((await screen.findByRole("alert")).textContent).toContain("Revisá 1 campo");
    expect(screen.getByRole("alert").textContent).not.toContain("Revisá 1 campos");
    fireEvent.click(summary("Equipo"));
    await waitFor(() => expect(summary("Equipo").getAttribute("aria-expanded")).toBe("false"));
    expect(summary("Equipo").textContent).toContain("1 campo con error");
  });

  it("requires the device in the alojamiento phase", async () => {
    crear(formulario({}, { ...completo, fase: "dispositivo_alojamiento", area_operativa: "" }));
    await ready();
    guardar();

    expect(await screen.findByText("Elegí el dispositivo de alojamiento")).not.toBeNull();
    expect(webPost).not.toHaveBeenCalled();
  });

  it("maps a server 400 to its section and keeps the entered data", async () => {
    crear(formulario({}, completo));
    webPost.mockResolvedValueOnce({ status: 400, data: formulario({
      errors: { fecha_fin: [{ message: "La fecha de fin no puede ser anterior a la de inicio.", code: "invalid" }], campo_raro: [{ message: "Algo salió mal", code: "x" }] },
      non_field_errors: ["Error general"],
    }) });
    await ready();
    guardar();

    expect(await screen.findByText("La fecha de fin no puede ser anterior a la de inicio.")).not.toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Revisá 3 campos");
    expect(screen.getByRole("alert").textContent).toContain("Error general");
    expect(summary("Cuándo").getAttribute("aria-expanded")).toBe("true");
    expect(summary("Identificación").getAttribute("aria-expanded")).toBe("true");
    expect(summary("Equipo").getAttribute("aria-expanded")).toBe("false");
    expect((screen.getByLabelText(/Denominación/) as HTMLInputElement).value).toBe("Operativo invierno");
  });

  it("clears the data of the other phase and keeps the opened section open", async () => {
    crear(formulario({}, { ...completo, fase: "dispositivo_alojamiento", area_operativa: "", dispositivo: "3" }));
    await ready();
    await abrir("Dónde se releva");
    expect(screen.getByRole("combobox", { name: /Dispositivo/ }).textContent).toContain("Refugio Norte");

    await elegir(/Fase/, "Espacio público");
    fireEvent.change(await screen.findByLabelText(/Área operativa/), { target: { value: "Plaza" } });
    expect(screen.queryByRole("combobox", { name: /Dispositivo/ })).toBeNull();
    expect(summary("Dónde se releva").getAttribute("aria-expanded")).toBe("true");

    await elegir(/Fase/, "Dispositivo de alojamiento");
    await waitFor(() => expect(screen.queryByLabelText(/Área operativa/)).toBeNull());
    expect((await screen.findByRole("combobox", { name: /Dispositivo/ })).textContent).not.toContain("Refugio Norte");
    expect(summary("Dónde se releva").getAttribute("aria-expanded")).toBe("true");

    await elegir(/Fase/, "Espacio público");
    expect((await screen.findByLabelText(/Área operativa/) as HTMLInputElement).value).toBe("");
  });

  it("confirms before leaving to create a device", async () => {
    const go = assign();
    crear(formulario({}, { fase: "dispositivo_alojamiento" }));
    await ready();
    await abrir("Dónde se releva");
    fireEvent.click(screen.getByRole("button", { name: "Dar de alta un dispositivo" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("¿Salir de Planificar relevamiento?")).not.toBeNull();
    expect(within(dialog).getByText("Para dar de alta un dispositivo tenés que salir de la planificación, y lo que cargaste no se guarda. Al terminar el alta, volvés a Planificar relevamiento para cargarla de nuevo y elegir el dispositivo.")).not.toBeNull();
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Salir y dar de alta" }));
    expect(go).toHaveBeenCalledWith("/dispositivos/crear/?origen=datacalle");
  });

  it("hides the device creation without permission", async () => {
    crear(formulario({ can_add_dispositivo: false }, { fase: "dispositivo_alojamiento" }));
    await ready();
    await abrir("Dónde se releva");

    expect(screen.queryByRole("button", { name: "Dar de alta un dispositivo" })).toBeNull();
  });

  it("notifies the created device and removes only that parameter", async () => {
    crear(formulario(), "?dispositivo_creado=Refugio%20Sur&x=1");
    await ready();

    expect(await screen.findByText("Dispositivo Refugio Sur creado. Volvé a cargar la planificación para elegirlo.")).not.toBeNull();
    expect(window.location.search).toBe("?x=1");
  });

  it("shows a single province as fixed", async () => {
    crear(formulario({ fields: formulario({}, { provincia: "1" }).fields.map((f) => (f.name === "provincia" ? { ...f, disabled: true, help_text: "Tu alcance territorial es esta provincia." } : f)) }));
    await ready();
    await abrir("Dónde se releva");

    const field = screen.getByLabelText(/Provincia/) as HTMLInputElement;
    expect(field.value).toBe("Córdoba");
    expect(field.disabled).toBe(true);
    expect(screen.getByText("Tu alcance territorial es esta provincia.")).not.toBeNull();
    expect(screen.queryByRole("combobox", { name: /Provincia/ })).toBeNull();
  });

  it("changes the province directly when nothing depends on it and reloads the cascades", async () => {
    const load = vi.spyOn(lookups, "load").mockResolvedValue([{ id: 7, nombre: "Capital" }]);
    crear(formulario());
    await ready();
    await abrir("Dónde se releva");
    await elegir(/Provincia/, "Córdoba");

    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(load.mock.calls.map((c) => c[0])).toEqual([
      "/ajax/load-municipios/?provincia_id=1",
      "/api/web/dispositivos/datacalle/opciones/dispositivos/?provincia_id=1",
      "/api/web/dispositivos/datacalle/opciones/relevadores/?provincia_id=1",
    ]));
    await elegir(/Municipio/, "Capital");
    expect(load).toHaveBeenLastCalledWith("/ajax/load-localidades/?municipio_id=7");
  });

  it("asks before changing the province and clears the dependents on confirm", async () => {
    vi.spyOn(lookups, "load").mockResolvedValue([{ id: 6, nombre: "Otro" }]);
    crear(formulario({}, { ...completo, fase: "dispositivo_alojamiento", dispositivo: "3" }));
    await ready();
    await abrir("Dónde se releva", "Equipo");
    expect(screen.getByRole("combobox", { name: /Dispositivo/ }).textContent).toContain("Refugio Norte");
    await elegir(/Provincia/, "Salta");

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("¿Cambiar la provincia a Salta?")).not.toBeNull();
    expect(within(dialog).getByText("Se borran el municipio, las localidades y el equipo que elegiste, porque dependen de la provincia. La denominación, la fase y las fechas se conservan.")).not.toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cambiar provincia" }));

    await waitFor(() => expect(screen.getByRole("combobox", { name: /Provincia/ }).textContent).toContain("Salta"));
    expect(screen.getByRole("combobox", { name: /Dispositivo/ }).textContent).not.toContain("Refugio Norte");
    expect(screen.getByRole("combobox", { name: /Equipo/ }).closest(".MuiAutocomplete-root")?.textContent).not.toContain("Ana Campo");
    expect((screen.getByLabelText(/Denominación/) as HTMLInputElement).value).toBe("Operativo invierno");
  });

  it("keeps the old province when the change is cancelled", async () => {
    crear(formulario({}, completo));
    await ready();
    await abrir("Dónde se releva");
    await abrir("Equipo");
    await elegir(/Provincia/, "Salta");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("combobox", { name: /Provincia/ }).textContent).toContain("Córdoba");
  });

  it("plans the relevamiento: posts the form, flashes and navigates", async () => {
    const go = assign();
    crear(formulario({}, completo));
    webPost.mockResolvedValueOnce({ status: 201, data: { id: ID, url: `/datacalle/relevamientos/${ID}/` } });
    await ready();
    guardar();

    await waitFor(() => expect(go).toHaveBeenCalledWith(`/datacalle/relevamientos/${ID}/`));
    expect(webPost.mock.calls[0][0]).toBe(`${API}crear/`);
    const sent = body();
    expect([sent.get("denominacion"), sent.get("provincia"), sent.get("fase"), sent.get("area_operativa"), sent.get("fecha_inicio"), sent.get("fecha_fin"), sent.getAll("equipo")])
      .toEqual(["Operativo invierno", "1", "espacio_publico", "Plaza", "2026-09-15", "2026-09-17", ["5"]]);
    expect(sent.get("csrfmiddlewaretoken")).toBe("synthetic-csrf-token");
    expect(JSON.parse(window.sessionStorage.getItem("sisoc.situacionCalle.flash") ?? "null"))
      .toEqual({ severity: "success", message: "Relevamiento Operativo invierno planificado: el equipo ya lo ve en SISOC Mobile" });
  });

  it("edits the relevamiento: posts to the edit endpoint with its own flash", async () => {
    const go = assign();
    setup(`/datacalle/relevamientos/${ID}/editar/`, formulario({ titulo: "Editar relevamiento" }, completo));
    webPost.mockResolvedValueOnce({ status: 200, data: { id: ID, url: `/datacalle/relevamientos/${ID}/` } });
    await ready("Editar relevamiento");
    guardar("Guardar cambios");

    await waitFor(() => expect(go).toHaveBeenCalledWith(`/datacalle/relevamientos/${ID}/`));
    expect(webPost.mock.calls[0][0]).toBe(`${API}${ID}/editar/`);
    expect(JSON.parse(window.sessionStorage.getItem("sisoc.situacionCalle.flash") ?? "null"))
      .toEqual({ severity: "success", message: "Cambios guardados: el equipo los ve en SISOC Mobile" });
  });

  it("never retries an uncertain save", async () => {
    const go = assign();
    crear(formulario({}, completo));
    webPost.mockRejectedValueOnce(Object.assign(new Error("timeout"), { response: { status: 504, data: { uncertain: true } } }));
    await ready();
    guardar();

    expect((await screen.findByRole("alert")).textContent).toContain("No se pudo confirmar el resultado.");
    expect((screen.getByRole("button", { name: "Planificar relevamiento" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByRole("button", { name: "Planificar relevamiento" }).closest("form")!);
    expect(webPost).toHaveBeenCalledTimes(1);
    expect(go).not.toHaveBeenCalled();
  });
});
