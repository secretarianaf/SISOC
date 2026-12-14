import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../App";
import { findRoute } from "./index";
import { FLASH_KEY, formValid, organizacionesNavigation } from "./organizacionesForm";
import { bajaValid } from "./organizacionesBaja";
import { readyContext, setViewport } from "./testFixtures";

const { webGet, webPost } = vi.hoisted(() => ({ webGet: vi.fn(), webPost: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: webPost })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const API = "web/comedores/organizaciones/";
const field = (name: string, label: string, over: Record<string, unknown> = {}) => ({
  name, label, type: "text", required: false, help: "", value: "", options: null, errors: [], attrs: {}, ...over,
});
const sel = (name: string, label: string, options: [string, string][], value = "") =>
  field(name, label, { type: "select", value, options: options.map(([v, l]) => ({ value: v, label: l })) });
function form(over: Record<string, unknown> = {}, fieldOver: Record<string, Record<string, unknown>> = {}) {
  const base = [
    field("nombre", "Nombre", { required: true, attrs: { maxlength: "255" } }),
    field("cuit", "Cuit", { attrs: { maxlength: "11" } }),
    sel("tipo_entidad", "Tipo entidad", [["", "---------"], ["1", "Asociación civil"], ["2", "Cooperativa"]]),
    sel("subtipo_entidad", "Subtipo entidad", []),
    field("telefono", "Telefono", { type: "number" }),
    field("email", "Email", { type: "email" }),
    sel("provincia", "Provincia", [["", "---------"], ["7", "Provincia sintética"]]),
    sel("municipio", "Municipio", []),
    sel("localidad", "Localidad", []),
    field("partido", "Partido"), field("domicilio", "Domicilio"),
    field("fecha_vencimiento", "Fecha de vencimiento", { type: "date" }),
    field("sin_vencimiento", "Sin vencimiento", { type: "checkbox", value: false }),
    field("programas", "Programas", { type: "multiple", value: [], options: [{ value: "1", label: "Alimentar Comunidad" }, { value: "2", label: "Abordaje Comunitario - Línea Secos" }] }),
    field("proyectos_lineas", "Proyectos", { type: "hidden", value: "[]" }),
    field("asignaciones_territoriales", "Asignaciones", { type: "hidden", value: "null" }),
    field("deleted_at", "Deleted at"), field("territoriales_abordaje_comunitario", "Territoriales", { type: "multiple", value: null, options: [] }),
    field("cuil_duplicado_confirmado", "", { type: "hidden" }), field("cuil_duplicado_confirmado_valor", "", { type: "hidden" }),
  ].map((f) => ({ ...f, ...(fieldOver[f.name] ?? {}) }));
  return {
    organizacion_id: null, fields: base, non_field_errors: [],
    data: { abordaje: [{ id: 2, nombre: "Abordaje Comunitario - Línea Secos" }], territoriales: [{ id: 5, nombre: "Tere Territorial" }], proyectos: [], inactivos: {},
      regiones: [{ id: 1, nombre: "NOA" }, { id: 2, nombre: "NEA" }],
      subzonas: [{ id: 10, nombre: "Salta capital", region_id: 1 }, { id: 11, nombre: "Corrientes", region_id: 2 }, { id: 12, nombre: "Suelta", region_id: null }],
      inactivos_region: {}, region_anterior: { region: null, subzona: null } },
    tipo_entidad_actual: null,
    urls: { cancel: "/organizaciones/listar", subtipos: "/api/web/comedores/organizaciones/subtipos/", cuil: "/api/web/comedores/organizaciones/cuil/" },
    ...over,
  };
}
const payload = (f = form()) => ({ form: f, messages: [] });

function serve(data: unknown, status = 200) {
  webGet.mockImplementation((url: string) => Promise.resolve(url === "web/session/" ? { data: readyContext, status: 200 } : { data, status }));
}
function setup(path: string) {
  window.history.replaceState({}, "", path);
  return render(<App />);
}
const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  document.title = "SISOC";
  document.body.className = "layout-fixed sidebar-expand-lg sidebar-mini bg-body-tertiary dark-mode";
  setViewport(false);
  window.sessionStorage.clear();
  fetchMock.mockImplementation((url: string) => Promise.resolve({ json: () => Promise.resolve(url.includes("/cuil/") ? { organizaciones: [] } : []) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Organizaciones ABM routes", () => {
  it("owns the native create, edit and delete paths without trailing slash", () => {
    for (const path of ["/organizaciones/crear", "/organizaciones/editar/8", "/organizaciones/eliminar/8"]) expect(findRoute(path)?.route.name).toBe("comedores-organizaciones");
    for (const other of ["/organizaciones/crear/", "/organizaciones/editar/0", "/organizaciones/subtipos-entidad/ajax/", "/organizaciones/eliminar/x"]) expect(findRoute(other)?.route.name).not.toBe("comedores-organizaciones");
  });

  it("renders the native sections, saves one POST and keeps the Django message for the next screen", async () => {
    const assign = vi.spyOn(organizacionesNavigation, "assign").mockImplementation(() => undefined);
    serve(payload());
    webPost.mockResolvedValue({ status: 201, data: { redirect: "/organizaciones/detalle/9", messages: [{ message: "Listo", level: "success" }] } });
    setup("/organizaciones/crear");
    await screen.findByRole("heading", { level: 3, name: "Información Básica" });
    expect(webGet).toHaveBeenCalledWith(`${API}formulario/`, expect.anything());
    expect(["Información Básica", "Contacto", "Ubicación y Domicilio", "Vigencia", "Programas"].every((t) => screen.getByRole("heading", { level: 3, name: t }))).toBe(true);
    expect(document.getElementById("abordaje-card")!.className).toContain("d-none");
    expect(document.getElementById("completedSections")?.textContent).toBe("0");
    fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: "Org <Nueva>" } });
    fireEvent.change(screen.getByLabelText("Provincia"), { target: { value: "7" } });
    fireEvent.click(screen.getByLabelText("Sin vencimiento"));
    fireEvent.click(screen.getByLabelText("Abordaje Comunitario - Línea Secos"));
    await waitFor(() => expect(document.getElementById("abordaje-card")!.className).not.toContain("d-none"));
    fireEvent.change(screen.getByLabelText("Nuevo código de proyecto"), { target: { value: "PRY-1" } });
    fireEvent.click(screen.getByRole("button", { name: /Agregar proyecto/ }));

    fireEvent.change(screen.getByLabelText("Agregar territorial/supervisor al proyecto PRY-1"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar organización" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/organizaciones/detalle/9"));
    const [url, body] = webPost.mock.calls[0] as [string, URLSearchParams];
    expect(url).toBe(`${API}crear/`);
    expect(body.get("nombre")).toBe("Org <Nueva>");
    expect([...body.keys()]).not.toContain("deleted_at");
    expect([...body.keys()]).not.toContain("territoriales_abordaje_comunitario");
    expect([body.get("provincia"), body.get("sin_vencimiento"), body.getAll("programas")]).toEqual(["7", "on", ["2"]]);
    expect(JSON.parse(body.get("proyectos_lineas")!)).toEqual([{ codigo: "PRY-1", linea: 2, region: null, subzona: null }]);
    expect(JSON.parse(body.get("asignaciones_territoriales")!)).toEqual([{ proyecto: "PRY-1", territorial: 5 }]);
    expect(JSON.parse(window.sessionStorage.getItem(FLASH_KEY)!)).toEqual([{ message: "Listo", level: "success" }]);
  });

  it("shows the Django errors verbatim on 400 and keeps what the user typed", async () => {
    serve(payload());
    const invalid = form({}, { cuit: { value: "123", errors: ["Ingresá un CUIT de 11 dígitos, solo con números y sin espacios."] }, nombre: { value: "Tipeado" } });
    invalid.non_field_errors = ["Error global"] as never;
    webPost.mockResolvedValue({ status: 400, data: { errors: {}, non_field_errors: ["Error global"], form: invalid } });
    setup("/organizaciones/crear");
    await screen.findByLabelText(/^Nombre/);
    fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: "Tipeado" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar organización" }));
    expect(await screen.findByText("Ingresá un CUIT de 11 dígitos, solo con números y sin espacios.")).toBeTruthy();
    expect(screen.getByText("Error global")).toBeTruthy();
    expect((screen.getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe("Tipeado");
    expect(screen.getByLabelText("Cuit").className).toContain("is-invalid");
  });

  it("asks to confirm a duplicated CUIT before saving", async () => {
    serve(payload());
    fetchMock.mockImplementation((url: string) => Promise.resolve({ json: () => Promise.resolve(url.includes("/cuil/")
      ? { organizaciones: [{ id: 3, nombre: "Dueña", tipo_entidad: "", subtipo_entidad: "", telefono: "", email: "", domicilio: "", provincia: "", municipio: "", localidad: "" }] } : []) }));
    webPost.mockResolvedValue({ status: 201, data: { redirect: "/organizaciones/detalle/9", messages: [] } });
    vi.spyOn(organizacionesNavigation, "assign").mockImplementation(() => undefined);
    setup("/organizaciones/crear");
    await screen.findByLabelText(/^Nombre/);
    fireEvent.change(screen.getByLabelText(/^Nombre/), { target: { value: "Org" } });
    fireEvent.change(screen.getByLabelText("Cuit"), { target: { value: "20111111112" } });
    expect(await screen.findByText("Dueña")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/web/comedores/organizaciones/cuil/?cuil=20111111112", expect.anything());
    const save = screen.getByRole("button", { name: "Guardar organización" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Revisé la información y confirmo la creación del nuevo registro"));
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(webPost).toHaveBeenCalled());
    const body = webPost.mock.calls[0][1] as URLSearchParams;
    expect([body.get("cuil_duplicado_confirmado"), body.get("cuil_duplicado_confirmado_valor")]).toEqual(["on", "20111111112"]);
  });

  it("confirms a tipo de entidad change on edit before posting to the edit endpoint", async () => {
    serve(payload(form({ organizacion_id: 8, tipo_entidad_actual: 1, urls: { ...form().urls, cancel: "/organizaciones/detalle/8" } }, { tipo_entidad: { value: "1" }, nombre: { value: "Vieja" } })));
    webPost.mockResolvedValue({ status: 200, data: { redirect: "/organizaciones/detalle/8", messages: [] } });
    vi.spyOn(organizacionesNavigation, "assign").mockImplementation(() => undefined);
    setup("/organizaciones/editar/8");
    await screen.findByLabelText(/^Nombre/);
    expect(webGet).toHaveBeenCalledWith(`${API}8/formulario/`, expect.anything());
    fireEvent.change(screen.getByLabelText("Tipo entidad"), { target: { value: "2" } });
    expect(screen.getByText(/Al cambiar el Tipo de Entidad se reiniciará/).closest("#tipo-entidad-warning")!.className).not.toContain("d-none");
    fireEvent.click(screen.getByRole("button", { name: "Guardar organización" }));
    const modal = await screen.findByRole("dialog");
    expect(within(modal).getByRole("heading", { name: /Confirmar cambio de Tipo de Entidad/ })).toBeTruthy();
    expect(webPost).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole("button", { name: "Confirmar cambio" }));
    await waitFor(() => expect(webPost).toHaveBeenCalled());
    expect(webPost.mock.calls[0][0]).toBe(`${API}8/editar/`);
  });

  it("validates the payloads", () => {
    expect(formValid(payload())).toBe(true);
    expect(formValid({ ...payload(), messages: [{ message: 1 }] })).toBe(false);
    expect(formValid(payload(form({ urls: { cancel: "https://evil.example/", subtipos: "/a/", cuil: "/b/" } })))).toBe(false);
    expect(bajaValid({ id: 1, nombre: "N", cascade_preview: null, motivo: null, urls: { cancel: "/a", list: "/b" }, messages: [] })).toBe(true);
    expect(bajaValid({ id: "1" })).toBe(false);
  });
});

describe("Organizaciones form: proyectos con región y subzona/aglomerado", () => {
  const saved = [{ id: 31, codigo: "PRY-A", linea: 2, region: 1, subzona: 10, convenio: true }, { id: 32, codigo: "PRY-B", linea: 2, region: null, subzona: null, convenio: false }];
  const editable = (data: Record<string, unknown> = {}) => {
    const base = form({ organizacion_id: 8 }, { programas: { value: ["2"] }, nombre: { value: "Org" } });
    base.data = { ...base.data, ...data } as never;
    return payload(base);
  };
  const open = async (data = editable()) => {
    serve(data);
    setup("/organizaciones/editar/8");
    await screen.findByLabelText("Nuevo código de proyecto");
  };
  const options = (select: HTMLElement) => [...(select as HTMLSelectElement).options].map((o) => o.textContent);
  const nuevoRegion = () => document.getElementById("nuevo-region-proyecto") as HTMLSelectElement;
  const nuevoSubzona = () => document.getElementById("nuevo-subzona-proyecto") as HTMLSelectElement;

  it("lists the native columns and no longer has a region at organization level", async () => {
    await open();
    expect(within(document.getElementById("proyectos-listado")!.closest("table")!).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Código de Proyecto", "Línea", "Región", "Subzona/Aglomerado", "Territoriales/Supervisores", "Convenio", "Quitar"]);
    expect(screen.getByText("Proyectos con su línea, región, subzona/aglomerado y territoriales/supervisores")).toBeTruthy();
    expect(document.querySelector("label[for=nuevo-region-proyecto]")!.textContent).toBe("Región");
    expect(document.querySelector("label[for=nuevo-subzona-proyecto]")!.textContent).toBe("Subzona/Aglomerado");
    expect(document.getElementById("id_region_abordaje")).toBeNull();
    expect(screen.getByText(/Cada proyecto pertenece a una línea de Abordaje Comunitario y tiene su región y subzona\/aglomerado\./).textContent).toContain('usá "Editar código" (guardá antes los demás cambios de la organización, como al cargar el convenio).');
  });

  it("filters each row subzona by its región, resets it when the región changes and posts both", async () => {
    vi.spyOn(organizacionesNavigation, "assign").mockImplementation(() => undefined);
    webPost.mockResolvedValue({ status: 200, data: { redirect: "/organizaciones/detalle/8", messages: [] } });
    await open(editable({ proyectos: saved }));
    const region = screen.getByLabelText("Región del proyecto PRY-A") as HTMLSelectElement;
    const subzona = screen.getByLabelText("Subzona/Aglomerado del proyecto PRY-A") as HTMLSelectElement;
    expect(options(region)).toEqual(["Sin región", "NOA", "NEA"]);
    expect([region.value, subzona.value]).toEqual(["1", "10"]);
    expect(options(subzona)).toEqual(["Sin subzona/aglomerado", "Salta capital"]);
    expect((screen.getByLabelText("Subzona/Aglomerado del proyecto PRY-B") as HTMLSelectElement).disabled).toBe(true);
    fireEvent.change(region, { target: { value: "2" } });
    expect(options(screen.getByLabelText("Subzona/Aglomerado del proyecto PRY-A"))).toEqual(["Sin subzona/aglomerado", "Corrientes"]);
    expect((screen.getByLabelText("Subzona/Aglomerado del proyecto PRY-A") as HTMLSelectElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Subzona/Aglomerado del proyecto PRY-A"), { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar organización" }));
    await waitFor(() => expect(webPost).toHaveBeenCalled());
    const body = webPost.mock.calls[0][1] as URLSearchParams;
    expect(JSON.parse(body.get("proyectos_lineas")!)).toEqual([{ codigo: "PRY-A", linea: 2, region: 2, subzona: 11 }, { codigo: "PRY-B", linea: 2, region: null, subzona: null }]);
    expect([...body.keys()]).not.toContain("region_abordaje");
    expect([...body.keys()]).not.toContain("subzona_abordaje");
  });

  it("shows the previous organization region, proposes it for a new project and resets it after adding", async () => {
    await open(editable({ region_anterior: { region: 1, subzona: 10 } }));
    expect(screen.getByRole("note").textContent).toBe("Región anterior de la organización: NOA / Salta capital. Ahora la región y la subzona/aglomerado se cargan en cada proyecto; este dato se propone al agregar un proyecto nuevo.");
    expect([nuevoRegion().value, nuevoSubzona().value]).toEqual(["1", "10"]);
    fireEvent.change(nuevoRegion(), { target: { value: "2" } });
    expect(nuevoSubzona().value).toBe("");
    fireEvent.change(screen.getByLabelText("Nuevo código de proyecto"), { target: { value: "PRY-N" } });
    fireEvent.click(screen.getByRole("button", { name: /Agregar proyecto/ }));
    expect((screen.getByLabelText("Región del proyecto PRY-N") as HTMLSelectElement).value).toBe("2");
    expect([nuevoRegion().value, nuevoSubzona().value]).toEqual(["1", "10"]);
  });

  it("brings a removed project back with its saved región and rejects duplicates ignoring case", async () => {
    await open(editable({ proyectos: saved, inactivos_region: { "PRY-Z": { region: 2, subzona: 11 } } }));
    fireEvent.change(screen.getByLabelText("Nuevo código de proyecto"), { target: { value: "pry-a" } });
    fireEvent.click(screen.getByRole("button", { name: /Agregar proyecto/ }));
    expect(document.getElementById("nuevo-codigo-proyecto-error")!.textContent).toBe("El proyecto ya fue agregado.");
    fireEvent.change(screen.getByLabelText("Nuevo código de proyecto"), { target: { value: "PRY-Z" } });
    fireEvent.click(screen.getByRole("button", { name: /Agregar proyecto/ }));
    expect((screen.getByLabelText("Región del proyecto PRY-Z") as HTMLSelectElement).value).toBe("2");
    expect((screen.getByLabelText("Subzona/Aglomerado del proyecto PRY-Z") as HTMLSelectElement).value).toBe("11");
  });

  it("links saved projects to their native código and convenio screens", async () => {
    await open(editable({ proyectos: saved }));
    expect(screen.getByRole("link", { name: "Editar código del proyecto PRY-A" }).getAttribute("href")).toBe("/organizaciones/proyectos/31/codigo/");
    expect(screen.getByRole("link", { name: "Editar convenio" }).getAttribute("href")).toBe("/organizaciones/proyectos/31/convenio/");
  });

  it("renames an unsaved project inline keeping its región and validating the new code", async () => {
    await open(editable({ proyectos: saved }));
    fireEvent.change(screen.getByLabelText("Nuevo código de proyecto"), { target: { value: "PRY-N" } });
    fireEvent.click(screen.getByRole("button", { name: /Agregar proyecto/ }));
    fireEvent.change(screen.getByLabelText("Región del proyecto PRY-N"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Editar código del proyecto PRY-N" }));
    const input = screen.getByLabelText("Código corregido del proyecto PRY-N") as HTMLInputElement;
    expect(input.value).toBe("PRY-N");
    for (const [value, message] of [["  ", "Ingresá un código de proyecto."], ["A,B", "El código no puede tener comas."], ["pry-a", "El proyecto ya fue agregado."]]) {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
      expect(within(input.closest("td")!).getByRole("alert").textContent).toBe(message);
    }
    fireEvent.change(input, { target: { value: " PRY-M " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByLabelText("Región del proyecto PRY-N")).toBeNull();
    expect((screen.getByLabelText("Región del proyecto PRY-M") as HTMLSelectElement).value).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Editar código del proyecto PRY-M" }));
    fireEvent.keyDown(screen.getByLabelText("Código corregido del proyecto PRY-M"), { key: "Escape" });
    expect(screen.queryByLabelText("Código corregido del proyecto PRY-M")).toBeNull();
    expect(screen.getByRole("button", { name: "Editar código del proyecto PRY-M" })).toBeTruthy();
  });
});

describe("Organizaciones baja route", () => {
  const baja = (over: Record<string, unknown> = {}) => ({
    id: 8, nombre: "Para baja", motivo: null, urls: { cancel: "/organizaciones/detalle/8", list: "/organizaciones/listar" }, messages: [],
    cascade_preview: { total_afectados: 2, total_baja_logica: 2, desglose_por_modelo: [{ modelo: "Organización", cantidad: 1, modo: "baja_logica", ejemplos: ["Para baja"] }, { modelo: "Firmante", cantidad: 1, modo: "baja_logica", ejemplos: [] }] },
    ...over,
  });

  it("shows the cascade preview and deletes through the native view", async () => {
    const assign = vi.spyOn(organizacionesNavigation, "assign").mockImplementation(() => undefined);
    serve(baja());
    webPost.mockResolvedValue({ status: 200, data: { redirect: "/organizaciones/listar", messages: [{ message: "La organización Para baja fue dada de baja correctamente.", level: "success" }] } });
    setup("/organizaciones/eliminar/8");
    expect(await screen.findByText("PARA BAJA")).toBeTruthy();
    expect(webGet).toHaveBeenCalledWith(`${API}8/baja/`, expect.anything());
    await waitFor(() => expect(document.title).toBe("SISOC - Organizacion - Para baja"));
    expect(screen.getByText("Total de registros afectados:").parentElement?.textContent).toBe("Total de registros afectados: 2");
    expect(screen.getByRole("link", { name: "Cancelar" }).getAttribute("href")).toBe("/organizaciones/detalle/8");
    expect(screen.getAllByRole("row").map((r) => r.textContent)).toContain("Firmante1Baja lógica-");
    fireEvent.click(screen.getByRole("button", { name: "Dar de baja Organización" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/organizaciones/listar"));
    expect(webPost.mock.calls[0][0]).toBe(`${API}8/baja/`);
    expect(JSON.parse(window.sessionStorage.getItem(FLASH_KEY)!)[0].message).toBe("La organización Para baja fue dada de baja correctamente.");
  });

  it("keeps the page and shows the native reason when the baja is blocked", async () => {
    const reason = "No se puede dar de baja la organización: tiene 1 proyecto(s) (PRY-9). Darla de baja borraría esos proyectos y sus datos.";
    serve(baja({ motivo: reason }));
    webPost.mockResolvedValue({ status: 409, data: { error: reason, messages: [{ message: reason, level: "error" }] } });
    const assign = vi.spyOn(organizacionesNavigation, "assign").mockImplementation(() => undefined);
    setup("/organizaciones/eliminar/8");
    fireEvent.click(await screen.findByRole("button", { name: "Dar de baja Organización" }));
    expect(await screen.findByText(reason)).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });
});
