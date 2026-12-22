import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../App";
import { findRoute } from "./index";
import { geography } from "./dispositivoForm";
import { navigation } from "./cdfFrame";
import { readyContext, setViewport } from "./testFixtures";

const SECTIONS = ["Identificación", "Características", "Población", "Ingreso", "Servicios", "Registro", "Infraestructura", "Articulación", "Documentos"];

const { webGet, webPost } = vi.hoisted(() => ({ webGet: vi.fn(), webPost: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: webPost })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const empty = { value: "", label: "---------" };
const field = (name: string, label: string, over: Record<string, unknown> = {}) => ({
  name, label, required: false, help_text: "", attrs: {}, errors: [], widget: "text", value: "", ...over,
});
const select = (name: string, label: string, choices: [string, string][], over: Record<string, unknown> = {}) =>
  field(name, label, { widget: "select", choices: [empty, ...choices.map(([value, text]) => ({ value, label: text }))], ...over });
const SI_NO: [string, string][] = [["si", "Sí"], ["no", "No"]];

const fields = (over: Record<string, Record<string, unknown>> = {}) => [
  field("nombre_institucion", "Nombre completo de la institución", { required: true, attrs: { maxlength: "255" } }),
  select("tipo_gestion", "Tipo de gestión del dispositivo", [["estatal", "Estatal"], ["otra", "Otra"]], { required: true, help_text: "Refiere al tipo de institución." }),
  field("tipo_gestion_otra", "Tipo gestión otra"),
  field("razon_social", "Razón social"),
  field("cuit_institucion", "CUIT de la institución", { required: true, attrs: { maxlength: "11", inputmode: "numeric", pattern: "\\d{11}" }, help_text: "Debe ingresar los 11 dígitos sin puntos ni guiones" }),
  field("calle", "Calle", { required: true }),
  field("altura", "Altura", { required: true }),
  select("provincia", "Provincia", [["1", "Buenos Aires"], ["2", "Cordoba"]], { required: true }),
  select("municipio", "Municipio", [], { required: true }),
  select("localidad", "Localidad", []),
  field("latitud", "Latitud", { widget: "number", attrs: { step: "0.000001" } }),
  field("longitud", "Longitud", { widget: "number", attrs: { step: "0.000001" } }),
  field("telefono_prefijo", "Prefijo", { required: true, attrs: { inputmode: "numeric", maxlength: "10" } }),
  field("telefono_numero", "Teléfono", { required: true }),
  field("correo_electronico", "Correo electrónico", { widget: "email" }),
  field("responsable_nombre_completo", "Nombre completo del responsable del dispositivo", { required: true }),
  field("responsable_dni", "DNI del responsable del dispositivo", { required: true }),
  select("tipo_dispositivo", "Tipo de dispositivo", [["refugio", "Refugio"], ["otro", "Otro"]], { required: true }),
  field("tipo_dispositivo_otro", "Tipo dispositivo otro"),
  select("modalidad_funcionamiento", "Modalidad de funcionamiento", [["permanente", "Permanente"]], { required: true }),
  select("capacidad_total_plazas", "Capacidad total de plazas", [["0_15", "0 a 15 plazas"]], { required: true }),
  field("poblacion_destinataria_otro", "Poblacion otro"),
  select("tiempo_permanencia_promedio", "Tiempo promedio de permanencia", [["otro", "Otro"]]),
  field("tiempo_permanencia_otro", "Tiempo otro"),
  field("modalidad_ingreso_otro", "Modalidad ingreso otro"),
  field("documentacion_ingreso_otro", "Documentacion ingreso otro"),
  field("requisitos_ingreso_otro", "Requisitos otro"),
  field("servicios_brindados_otro", "Servicios otro"),
  select("ofrece_actividades_formativas", "Ofrece actividades formativas", SI_NO),
  field("tipos_actividades_formativas_otro", "Actividades otro"),
  select("actividades_certificacion_oficial", "Certificación oficial", SI_NO),
  select("registra_informacion_personas", "Registra información", SI_NO),
  select("modo_registro", "Modo de registro", [["otro", "Otro"]]),
  field("modo_registro_otro", "Modo registro otro"),
  field("tipo_informacion_registrada_otro", "Info otro"),
  field("infraestructura_disponible_otro", "Infra otro"),
  field("infraestructura_accesibilidad_otro", "Accesibilidad otro"),
  field("principales_limitaciones", "Principales limitaciones", { widget: "textarea" }),
  field("necesidades_prioritarias", "Necesidades prioritarias", { widget: "textarea" }),
  field("articulaciones_institucionales_otro", "Articulaciones otro"),
  field("observaciones_adicionales", "Observaciones adicionales", { widget: "textarea", help_text: "Puede utilizar este espacio." }),
].map((f) => ({ ...f, ...over[f.name as string] }));

const MULTIPLES = ["dias_atencion", "horarios_funcionamiento", "poblacion_destinataria", "franja_etaria_destinataria", "modalidad_ingreso", "documentacion_ingreso",
  "requisitos_ingreso", "servicios_brindados", "tipos_actividades_formativas", "tipo_informacion_registrada", "infraestructura_disponible", "infraestructura_accesibilidad",
  "articulaciones_institucionales"];
const multiples = (checked: Record<string, string[]> = {}) => Object.fromEntries(MULTIPLES.map((name) => [name, {
  name, label: `Grupo ${name}`, required: false, help_text: "", errors: [],
  options: [["uno", "Uno"], ["otro", "Otro"]].map(([value, label], i) => ({ id: `id_${name}_${i}`, value, label, checked: (checked[name] ?? []).includes(value) })),
}]));
const slot = (name: string, saved: unknown = null) => ({ name, accept: ".pdf,.jpg,.jpeg,.png", saved });
const archivos = (saved: Record<string, unknown> = {}) => ["documentacion_dispositivo", "documentacion_dispositivo_adicional_1", "documentacion_dispositivo_adicional_2",
  "documentacion_dispositivo_adicional_3", "documentacion_dispositivo_adicional_4"].map((name) => slot(name, saved[name] ?? null));

const form = (over: Record<string, unknown> = {}, fieldOver: Record<string, Record<string, unknown>> = {}, rest: { checked?: Record<string, string[]>; saved?: Record<string, unknown> } = {}) => ({
  is_edit: false, has_errors: false, fields: fields(fieldOver), multiples: multiples(rest.checked), files: archivos(rest.saved),
  breadcrumb: [{ text: "Dispositivos", url: "/dispositivos/" }, { text: "Nuevo dispositivo", url: null }],
  urls: { listar: "/dispositivos/", municipios: "/ajax/load-municipios/", localidades: "/ajax/load-localidades/", address_preview: "/dispositivos/ubicacion/previsualizar/", saved_location: "" },
  messages: [], ...over,
});

function serve(data: unknown, status = 200) {
  webGet.mockImplementation((url: string) => {
    if (url === "web/session/") return Promise.resolve({ data: readyContext, status: 200 });
    return Promise.resolve({ data, status });
  });
}
const setup = (path = "/dispositivos/crear") => {
  window.history.replaceState({}, "", path);
  return render(<App />);
};
const input = (name: string) => document.getElementById(`id_${name}`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(input(name), { target: { value } });
const wrapper = (name: string) => document.getElementById(`wrapper-${name}`) as HTMLElement;
const posted = () => webPost.mock.calls[0][1] as FormData;
const tab = (name: string) => screen.getByRole("tab", { name });
const progress = () => Array.from(screen.getByRole("status", { name: "Progreso" }).children).map((line) => line.textContent);
const fileInput = (i: number) => document.querySelectorAll<HTMLInputElement>("[data-testid='file-field-input']")[i];
const pdf = () => new File(["%PDF"], "plan.pdf", { type: "application/pdf" });
const rejected = (over: Record<string, unknown> = {}, fieldOver: Record<string, Record<string, unknown>> = {}) => ({ status: 400, data: form({ has_errors: true, ...over }, fieldOver) });
const error = (message: string) => ({ errors: [{ message, code: "invalid" }] });
const idle = (): void => undefined;

const opened = () => screen.findByRole("heading", { name: "1. Identificación" });

beforeEach(() => {
  vi.clearAllMocks();
  setViewport(false);
  window.scrollTo = vi.fn();
  geography.load = vi.fn(() => Promise.resolve([]));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("Dispositivos form", () => {
  it("owns only the native create and edit paths, with no trailing slash", () => {
    expect(findRoute("/dispositivos/crear")?.route.name).toBe("dispositivo-form");
    expect(findRoute("/dispositivos/7/editar")?.params).toEqual({ id: "7" });
    for (const other of ["/dispositivos/crear/", "/dispositivos/07/editar", "/dispositivos/7/editar/", "/dispositivos/7/eliminar", "/dispositivos/7/ubicacion/"]) {
      expect(findRoute(other)?.route.name).not.toBe("dispositivo-form");
    }
  });

  it("loads the form from the matching endpoint with the header, the nine tabs and the actions", async () => {
    serve(form());
    setup();
    await opened();
    expect(webGet).toHaveBeenCalledWith("web/dispositivos/crear/", expect.anything());
    await waitFor(() => expect(document.title).toBe("SISOC - Nuevo dispositivo"));
    expect(screen.getByRole("heading", { level: 1, name: "Agregar dispositivo" })).toBeTruthy();
    expect(screen.getByText("Situación de calle · los campos con * son obligatorios")).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(SECTIONS);
    expect(screen.getByText("Contanos qué institución gestiona el dispositivo, dónde está y quién es responsable.")).toBeTruthy();
    expect(screen.getByText("INSTITUCIÓN", { exact: false, selector: "h3" })).toBeTruthy();
    expect(screen.getByLabelText(/Nombre completo de la institución/).hasAttribute("required")).toBe(true);
    expect(input("cuit_institucion").getAttribute("maxlength")).toBe("11");
    expect(screen.getByText("Debe ingresar los 11 dígitos sin puntos ni guiones")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardar dispositivo" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancelar" }).getAttribute("href")).toBe("/dispositivos/");
    expect(document.getElementById("dispositivoForm")?.hasAttribute("novalidate")).toBe(true);
  });

  it("renders the nine tabs scrollable with arrows only when they overflow, and without the Volver button", async () => {
    serve(form());
    setup();
    await opened();
    expect(document.querySelector(".MuiTabs-scrollableX")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(9);
    expect(screen.queryByRole("link", { name: "Volver" })).toBeNull();
  });

  it("labels every tab and panel for assistive technology", async () => {
    serve(form());
    setup();
    await opened();
    for (const [i, name] of SECTIONS.entries()) {
      const t = tab(name);
      const panel = document.getElementById(t.getAttribute("aria-controls") as string) as HTMLElement;
      expect(panel.getAttribute("role")).toBe("tabpanel");
      expect(panel.getAttribute("aria-labelledby")).toBe(t.id);
      expect(panel.hidden).toBe(i !== 0);
    }
    expect(tab("Identificación").getAttribute("aria-selected")).toBe("true");
  });

  it("switches panels and still posts the values typed in the panels that are not showing", async () => {
    serve(form());
    webPost.mockResolvedValue({ status: 200, data: { ok: true, redirect: "/dispositivos/7/" } });
    vi.spyOn(navigation, "assign").mockImplementation(idle);
    setup();
    await opened();
    type("nombre_institucion", "Hogar");
    fireEvent.click(tab("Servicios"));
    expect(screen.getByRole("heading", { name: "5. Servicios" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "1. Identificación" })).toBeNull();
    expect(input("nombre_institucion").value).toBe("Hogar");
    fireEvent.click(document.getElementById("id_servicios_brindados_0") as HTMLInputElement);
    fireEvent.click(tab("Identificación"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    await waitFor(() => expect(webPost).toHaveBeenCalledTimes(1));
    expect(posted().get("nombre_institucion")).toBe("Hogar");
    expect(posted().getAll("servicios_brindados")).toEqual(["uno"]);
  });

  it("loads the edit form of the device, with the saved documents and its legajo as the way out", async () => {
    serve(form({ is_edit: true, breadcrumb: [{ text: "Dispositivos", url: "/dispositivos/" }, { text: "Hogar", url: "/dispositivos/7" }, { text: "Editar", url: null }] },
      { nombre_institucion: { value: "Hogar" } },
      { saved: { documentacion_dispositivo: { full_name: "dispositivos/documentacion/x.pdf", label: "x.pdf", url: "/media/x.pdf", pdf: true } } }));
    setup("/dispositivos/7/editar");
    await opened();
    expect(webGet).toHaveBeenCalledWith("web/dispositivos/7/editar/", expect.anything());
    expect(screen.getByRole("heading", { level: 1, name: "Editar dispositivo" })).toBeTruthy();
    expect(input("nombre_institucion").value).toBe("Hogar");
    fireEvent.click(tab("Documentos"));
    expect(screen.getByRole("link", { name: "x.pdf" }).getAttribute("href")).toBe("/media/x.pdf");
    expect(screen.getByRole("link", { name: "Cancelar" }).getAttribute("href")).toBe("/dispositivos/7");
  });

  it("shows the Progreso card with the pending sections and refreshes it only on a tab change", async () => {
    serve(form());
    setup();
    await opened();
    expect(screen.getByRole("heading", { name: "Progreso" })).toBeTruthy();
    expect(progress()).toEqual([
      "Obligatorias pendientes: Identificación y Características.",
      "Opcionales sin completar: Población, Ingreso, Servicios, Registro, Infraestructura, Articulación y Documentos.",
    ]);
    type("nombre_institucion", "Hogar");
    fireEvent.click(document.getElementById("id_poblacion_destinataria_0") as HTMLInputElement);
    expect(progress()[0]).toBe("Obligatorias pendientes: Identificación y Características.");
    expect(progress()).toHaveLength(2);
    fireEvent.click(tab("Población"));
    expect(progress()).toEqual([
      "Obligatorias pendientes: Identificación y Características.",
      "Opcionales sin completar: Ingreso, Servicios, Registro, Infraestructura, Articulación y Documentos.",
    ]);
  });

  it("announces that the nine sections are complete when every rule holds", async () => {
    serve(form({}, {
      nombre_institucion: { value: "Hogar" }, tipo_gestion: { value: "estatal" }, cuit_institucion: { value: "20123456789" }, calle: { value: "Calle" }, altura: { value: "1" },
      provincia: { value: "1" }, municipio: { value: "5", choices: [empty, { value: "5", label: "La Plata" }] }, telefono_prefijo: { value: "221" }, telefono_numero: { value: "123" },
      responsable_nombre_completo: { value: "Ana" }, responsable_dni: { value: "123" }, tipo_dispositivo: { value: "refugio" }, modalidad_funcionamiento: { value: "permanente" },
      capacidad_total_plazas: { value: "0_15" }, observaciones_adicionales: { value: "x" },
    }, { checked: Object.fromEntries(MULTIPLES.map((m) => [m, ["uno"]])) }));
    setup();
    await opened();
    expect(progress()).toEqual(["Las 9 secciones están completas."]);
  });

  it("shows the 'otro' fields only for their trigger and clears the text when it stops showing", async () => {
    serve(form());
    setup();
    await opened();
    expect(wrapper("tipo_gestion_otra").hidden).toBe(true);
    type("tipo_gestion", "otra");
    await waitFor(() => expect(wrapper("tipo_gestion_otra").hidden).toBe(false));
    type("tipo_gestion_otra", "Cooperativa");
    type("tipo_gestion", "estatal");
    await waitFor(() => expect(wrapper("tipo_gestion_otra").hidden).toBe(true));
    expect(input("tipo_gestion_otra").value).toBe("");

    expect(wrapper("modalidad_ingreso_otro").hidden).toBe(true);
    fireEvent.click(document.getElementById("id_modalidad_ingreso_1") as HTMLInputElement);
    await waitFor(() => expect(wrapper("modalidad_ingreso_otro").hidden).toBe(false));
    type("modalidad_ingreso_otro", "Por red");
    fireEvent.click(document.getElementById("id_modalidad_ingreso_1") as HTMLInputElement);
    await waitFor(() => expect(wrapper("modalidad_ingreso_otro").hidden).toBe(true));
    expect(input("modalidad_ingreso_otro").value).toBe("");

    expect(document.getElementById("actividades-detalle")?.hidden).toBe(true);
    type("ofrece_actividades_formativas", "si");
    await waitFor(() => expect(document.getElementById("actividades-detalle")?.hidden).toBe(false));
    type("registra_informacion_personas", "si");
    await waitFor(() => expect(document.getElementById("registro-detalle")?.hidden).toBe(false));
  });

  it("starts with the 'otro' fields the server drew as visible", async () => {
    serve(form({}, { tipo_dispositivo: { value: "otro" } }, { checked: { poblacion_destinataria: ["otro"] } }));
    setup();
    await opened();
    expect(wrapper("tipo_dispositivo_otro").hidden).toBe(false);
    expect(wrapper("poblacion_destinataria_otro").hidden).toBe(false);
  });

  it("keeps only digits in the numeric inputs", async () => {
    serve(form());
    setup();
    await opened();
    fireEvent.input(input("cuit_institucion"), { target: { value: "20-12a" } });
    expect(input("cuit_institucion").value).toBe("2012");
  });

  it("reloads the municipios of a province and clears the dependent lists", async () => {
    serve(form({}, { localidad: { choices: [empty, { value: "9", label: "Tolosa" }] } }));
    geography.load = vi.fn(() => Promise.resolve([{ id: 5, nombre: "La Plata" }]));
    setup();
    await opened();
    fireEvent.change(input("provincia"), { target: { value: "1" } });
    await waitFor(() => expect(Array.from(input("municipio").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["---------", "La Plata"]));
    expect(geography.load).toHaveBeenCalledWith("/ajax/load-municipios/?provincia_id=1");
    expect(Array.from(input("localidad").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["---------"]);
    geography.load = vi.fn(() => Promise.resolve([{ id: 8, nombre: "Tolosa" }]));
    fireEvent.change(input("municipio"), { target: { value: "5" } });
    await waitFor(() => expect(Array.from(input("localidad").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["---------", "Tolosa"]));
    expect(geography.load).toHaveBeenCalledWith("/ajax/load-localidades/?municipio_id=5");
  });

  it("keeps the province, municipio and localidad a person picks (the browser fires input before change, #3066)", async () => {
    serve(form());
    geography.load = vi.fn((url: string) => Promise.resolve(url.includes("municipio_id") ? [{ id: 8, nombre: "Tolosa" }] : [{ id: 5, nombre: "La Plata" }]));
    setup();
    await opened();
    // A real pick: the browser sets the value, then dispatches `input` and only afterwards `change`.
    const elegir = (name: string, value: string) => {
      const select = input(name);
      select.value = value;
      fireEvent.input(select);
      fireEvent.change(select);
    };
    elegir("provincia", "1");
    expect(input("provincia").value).toBe("1");
    expect(geography.load).toHaveBeenCalledWith("/ajax/load-municipios/?provincia_id=1");
    await waitFor(() => expect(Array.from(input("municipio").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["---------", "La Plata"]));
    elegir("municipio", "5");
    expect(input("municipio").value).toBe("5");
    await waitFor(() => expect(Array.from(input("localidad").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["---------", "Tolosa"]));
    elegir("localidad", "8");
    expect(input("localidad").value).toBe("8");
    expect(input("provincia").value).toBe("1");
  });

  it("reports a localidades load that fails in the map status", async () => {
    serve(form({}, { municipio: { choices: [empty, { value: "5", label: "La Plata" }] } }));
    geography.load = vi.fn(() => Promise.reject(new Error("x")));
    setup();
    await opened();
    fireEvent.change(input("municipio"), { target: { value: "5" } });
    await waitFor(() => expect(document.getElementById("dispositivo-mapa-estado")?.textContent).toBe("No se pudieron cargar las localidades. Volvé a seleccionar el municipio para reintentar."));
  });

  it("previews the location in Google Maps from the coordinates or the address, and asks for what is missing", async () => {
    serve(form());
    setup();
    await opened();
    const estado = () => document.getElementById("dispositivo-mapa-estado")?.textContent;
    const ubicar = () => fireEvent.click(screen.getByRole("button", { name: "Ubicar en el mapa" }));
    expect(estado()).toBe("Ubicá el dispositivo para ver el punto en la vista previa de Google Maps. Para corregirlo, cambiá la dirección o la latitud y la longitud.");
    expect(document.getElementById("dispositivo-mapa")).toBeNull();
    ubicar();
    expect(estado()).toBe("Completá provincia, municipio, calle y altura para previsualizar el domicilio.");
    type("latitud", "95");
    type("longitud", "-58");
    ubicar();
    expect(estado()).toBe("Completá ambas coordenadas válidas: latitud entre -90 y 90 y longitud entre -180 y 180.");
    type("latitud", "-34.9");
    ubicar();
    expect(estado()).toBe("Ubicación previsualizada. Guardá el dispositivo para confirmar los datos.");
    expect(document.getElementById("dispositivo-mapa")?.getAttribute("src")).toBe("https://www.google.com/maps?q=-34.9%2C-58&output=embed");
    expect(document.querySelector("[data-pin-editor]")).toBeNull();
  });

  it("adds document slots one at a time, shows the chosen file and marks a saved one for removal", async () => {
    serve(form({}, {}, { saved: { documentacion_dispositivo: { full_name: "dispositivos/documentacion/x.pdf", label: "x.pdf", url: "/media/x.pdf", pdf: true } } }));
    setup();
    await opened();
    fireEvent.click(tab("Documentos"));
    const slots = () => Array.from(document.querySelectorAll<HTMLElement>("[data-field]")).filter((s) => !s.hidden);
    expect(slots()).toHaveLength(1);
    for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByRole("button", { name: "Añadir archivo" }));
    expect(slots()).toHaveLength(5);
    expect(screen.queryByRole("button", { name: "Añadir archivo" })).toBeNull();

    fireEvent.change(fileInput(1), { target: { files: [pdf()] } });
    expect(screen.getByDisplayValue("plan.pdf")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Quitar archivo" }));
    expect(screen.queryByDisplayValue("plan.pdf")).toBeNull();

    const clear = document.getElementById("documentacion_dispositivo-clear_id") as HTMLInputElement;
    expect(clear.checked).toBe(false);
    fireEvent.click(clear);
    expect(clear.checked).toBe(true);
  });

  it("posts the native fields once as multipart and goes to the legajo", async () => {
    serve(form());
    webPost.mockResolvedValue({ status: 200, data: { ok: true, redirect: "/dispositivos/7/" } });
    const assign = vi.spyOn(navigation, "assign").mockImplementation(idle);
    setup();
    await opened();
    type("nombre_institucion", "Hogar");
    fireEvent.click(tab("Características"));
    fireEvent.click(document.getElementById("id_dias_atencion_0") as HTMLInputElement);
    fireEvent.click(tab("Documentos"));
    fireEvent.change(fileInput(0), { target: { files: [pdf()] } });
    const send = screen.getByRole("button", { name: "Guardar dispositivo" });
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dispositivos/7/"));
    expect(webPost).toHaveBeenCalledTimes(1);
    expect(webPost.mock.calls[0][0]).toBe("web/dispositivos/crear/");
    expect(posted()).toBeInstanceOf(FormData);
    expect(posted().get("nombre_institucion")).toBe("Hogar");
    expect(posted().getAll("dias_atencion")).toEqual(["uno"]);
    expect((posted().get("documentacion_dispositivo") as File).name).toBe("plan.pdf");
    expect(posted().has("csrfmiddlewaretoken")).toBe(false);
  });

  it("redraws a rejected form with its errors, 'Revisá N campos', the first tab with errors, the typed values and the page at the top", async () => {
    serve(form());
    webPost.mockResolvedValue(rejected({}, {
      nombre_institucion: error("Este campo es requerido."), calle: { value: "Calle 1" }, tipo_dispositivo: error("Elegí una opción."),
    }));
    setup();
    await opened();
    type("calle", "Calle 1");
    fireEvent.click(tab("Servicios"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    expect(await screen.findByText("Revisá 2 campos")).toBeTruthy();
    await waitFor(() => expect(tab("Identificación").getAttribute("aria-selected")).toBe("true"));
    expect(screen.getByText("Este campo es requerido.")).toBeTruthy();
    expect(input("nombre_institucion").getAttribute("aria-invalid")).toBe("true");
    expect(input("calle").value).toBe("Calle 1");
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    await waitFor(() => expect(progress()[0]).toBe("Con errores: Identificación y Características."));
    expect((screen.getByRole("button", { name: "Guardar dispositivo" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("counts one field as 'Revisá 1 campo' and opens the tab of a field that is not in the first section", async () => {
    serve(form());
    webPost.mockResolvedValue(rejected({}, { tipo_dispositivo: error("Elegí una opción.") }));
    setup();
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    expect(await screen.findByText("Revisá 1 campo")).toBeTruthy();
    await waitFor(() => expect(tab("Características").getAttribute("aria-selected")).toBe("true"));
    fireEvent.change(input("tipo_dispositivo"), { target: { value: "refugio" } });
    await waitFor(() => expect(screen.queryByText("Revisá 1 campo")).toBeNull());
  });

  it("keeps the chosen documents when the save is rejected", async () => {
    serve(form());
    webPost.mockResolvedValue(rejected({}, { nombre_institucion: error("Este campo es requerido.") }));
    setup();
    await opened();
    fireEvent.click(tab("Documentos"));
    fireEvent.change(fileInput(0), { target: { files: [pdf()] } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    await screen.findByText("Revisá 1 campo");
    expect(screen.getByDisplayValue("plan.pdf")).toBeTruthy();
    webPost.mockResolvedValue({ status: 200, data: { ok: true, redirect: "/dispositivos/7/" } });
    vi.spyOn(navigation, "assign").mockImplementation(idle);
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    await waitFor(() => expect(webPost).toHaveBeenCalledTimes(2));
    expect((webPost.mock.calls[1][1] as FormData).get("documentacion_dispositivo")).toBeInstanceOf(File);
  });

  it("shows the CUIT message of the server under the field", async () => {
    serve(form());
    webPost.mockResolvedValue(rejected({}, { cuit_institucion: error("Tiene que tener 11 dígitos. Escribiste 9") }));
    setup();
    await opened();
    type("cuit_institucion", "123456789");
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    expect(await screen.findByText("Tiene que tener 11 dígitos. Escribiste 9")).toBeTruthy();
    expect(input("cuit_institucion").getAttribute("aria-invalid")).toBe("true");
    expect(input("cuit_institucion").value).toBe("123456789");
  });

  it("shows the messages of a rejected save as snackbars", async () => {
    serve(form());
    webPost.mockResolvedValue(rejected({ messages: [{ message: "No se pudo guardar el dispositivo.", level: "error" }] }, { nombre_institucion: error("Obligatorio.") }));
    setup();
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    expect(await screen.findByText("No se pudo guardar el dispositivo.")).toBeTruthy();
  });

  it("from Planificar relevamiento shows the info alert, posts with ?origen=datacalle and follows the redirect", async () => {
    serve(form());
    const destino = "/datacalle/relevamientos/crear/?dispositivo_creado=Hogar";
    webPost.mockResolvedValue({ status: 200, data: { ok: true, redirect: destino } });
    const assign = vi.spyOn(navigation, "assign").mockImplementation(idle);
    setup("/dispositivos/crear?origen=datacalle");
    await opened();
    expect(screen.getByText("Estás dando de alta un dispositivo desde Planificar relevamiento. Lo que cargaste en la planificación no se guardó: al guardar, volvés a Planificar relevamiento para cargarla de nuevo y elegir el dispositivo.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancelar" }).getAttribute("href")).toBe("/datacalle/relevamientos/crear/");
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith(destino));
    expect(webPost.mock.calls[0][0]).toBe("web/dispositivos/crear/?origen=datacalle");
  });

  it("without the origin the create screen shows no info alert and posts to the plain endpoint", async () => {
    serve(form());
    webPost.mockResolvedValue({ status: 200, data: { ok: true, redirect: "/dispositivos/7/" } });
    vi.spyOn(navigation, "assign").mockImplementation(idle);
    setup();
    await opened();
    expect(screen.queryByText(/Estás dando de alta un dispositivo desde Planificar relevamiento/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    await waitFor(() => expect(webPost).toHaveBeenCalled());
    expect(webPost.mock.calls[0][0]).toBe("web/dispositivos/crear/");
  });

  it("ignores the origin on the edit screen", async () => {
    serve(form({ is_edit: true }));
    setup("/dispositivos/7/editar?origen=datacalle");
    await opened();
    expect(screen.queryByText(/Estás dando de alta un dispositivo desde Planificar relevamiento/)).toBeNull();
  });

  it("reports an unconfirmed result without resubmitting", async () => {
    serve(form());
    webPost.mockRejectedValueOnce(new Error("network"));
    setup();
    await opened();
    fireEvent.click(screen.getByRole("button", { name: "Guardar dispositivo" }));
    await screen.findByText("No se pudo confirmar el resultado. Verificá el estado antes de reintentar.");
    expect(webPost).toHaveBeenCalledTimes(1);
  });

  it("shows the not-found and error states of the load", async () => {
    serve({ detail: "No encontrado." }, 404);
    setup("/dispositivos/9/editar");
    expect(await screen.findByText("No se encontró la página.")).toBeTruthy();
    cleanup();
    serve({ fields: [] });
    setup();
    expect(await screen.findByText("No se pudo cargar la página.")).toBeTruthy();
  });
});
