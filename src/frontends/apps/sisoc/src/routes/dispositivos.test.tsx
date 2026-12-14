import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../App";
import { findRoute } from "./index";
import { readyContext, setViewport } from "./testFixtures";

const { webGet, webPost } = vi.hoisted(() => ({ webGet: vi.fn(), webPost: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: webPost })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const fila = (id: number, over: Record<string, unknown> = {}) => ({
  id, nombre_institucion: `Dispositivo ${id}`, tipo_dispositivo_display: "Refugio", provincia: "Buenos Aires", municipio: "La Plata",
  tipo_gestion_display: "Religiosa", modalidad_funcionamiento_display: "Permanente (todo el año)", domicilio: "Calle 1 100", plazas: "0 a 15 plazas",
  estado: "activo", estado_display: "Activo", puede_dar_de_baja: true, motivo_baja_bloqueada: null,
  urls: {
    detail: `/dispositivos/${id}/`, edit: `/dispositivos/${id}/editar`, delete: `/dispositivos/${id}/eliminar`,
    dar_de_baja: `/api/web/dispositivos/${id}/dar-de-baja/`, reactivar: `/api/web/dispositivos/${id}/reactivar/`,
  },
  ...over,
});
const filtersConfig = { fields: [{ name: "nombre_institucion", label: "Institución", type: "text" }], operators: {} };
const favorites = { section: "dispositivos", url: "/ajax/filtros-favoritos/", detail_url_template: "/ajax/filtros-favoritos/0/" };
const lista = (over: Record<string, unknown> = {}) => ({
  count: 20, page: 1, page_size: 15, pages: 2, filters: { busqueda: "", filters: "", estado: "" }, results: [fila(2), fila(1)],
  resumen: { total: 20, por_estado: [{ valor: "activo", etiqueta: "Activo", total: 17 }, { valor: "baja", etiqueta: "Baja", total: 3 }] },
  is_paginated: true, has_next: true, has_previous: false, page_range: [1, 2], query_prefix: "filters=x&",
  titulo: "Buscar Dispositivos", filters_config: filtersConfig, favorites, add_url: "/dispositivos/crear", map_url: "/dispositivos/mapa/?busqueda=x",
  urls: { list: "/dispositivos/", reset: "/dispositivos/" }, can_change: true, can_delete: false, can_dar_de_baja: true, messages: [],
  ...over,
});
const SECCIONES = ["Identificación del dispositivo", "Características", "Población", "Ingreso", "Servicios", "Registro", "Infraestructura", "Articulaciones", "Observaciones y documentación"];
const ficha = (over: Record<string, unknown> = {}) => ({
  id: 7, nombre_institucion: "Refugio Siete",
  meta: { tipo: "Refugio", provincia: "Buenos Aires", municipio: "La Plata", actualizado: "10/11/2026", plazas: "0 a 15 plazas" },
  domicilio: "Calle 1 100",
  estado: "activo", estado_display: "Activo", fecha_baja: null, puede_dar_de_baja: true, motivo_baja_bloqueada: null, can_dar_de_baja: true,
  ubicacion: { status: "located", label: "Ubicado" },
  urls: { dar_de_baja: "/api/web/dispositivos/7/dar-de-baja/", reactivar: "/api/web/dispositivos/7/reactivar/", ubicacion: "/api/web/dispositivos/7/ubicacion/" },
  can_change: true, edit_url: "/dispositivos/7/editar",
  breadcrumb: [{ text: "Dispositivos", url: "/dispositivos/" }, { text: "Refugio Siete", url: null }],
  show_map: true, mapa_query: "Calle%201%2C%20La%20Plata",
  detalle_secciones: SECCIONES.map((titulo, i) => (i === 0 ? { titulo, icono: "fas fa-building", items: [
    { label: "Nombre de la institución", value: "Refugio Siete", kind: "text", wide: false },
    { label: "Razón social", value: "-", kind: "text", wide: false },
    { label: "Días de atención", value: ["Lunes", "Martes"], kind: "list", wide: false },
    { label: "Horarios", value: [], kind: "list", wide: false },
  ] } : i === 8 ? { titulo, icono: "fas fa-file-alt", items: [
    { label: "Observaciones adicionales", value: "Nota", kind: "text", wide: true },
    { label: "Documentación del dispositivo", value: { name: "acta.pdf", url: "/media/acta.pdf" }, kind: "file", wide: false },
    { label: "Documentación adicional 2", value: null, kind: "file", wide: false },
  ] } : { titulo, icono: "fas fa-circle", items: [{ label: `Dato ${i + 1}`, value: `Valor ${i + 1}`, kind: "text", wide: false }] })),
  messages: [],
  ...over,
});

type Hit = { data: unknown; status?: number };
function serve(routes: Record<string, Hit>) {
  webGet.mockImplementation((url: string) => {
    if (url === "web/session/") return Promise.resolve({ data: readyContext, status: 200 });
    const hit = routes[url];
    return hit ? Promise.resolve({ data: hit.data, status: hit.status ?? 200 }) : Promise.reject(new Error(`unexpected ${url}`));
  });
}
function setup(path: string) {
  window.history.replaceState({}, "", path);
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  document.title = "SISOC";
  setViewport(false);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Dispositivos list and legajo", () => {
  it("owns only the native list, legajo and map paths", () => {
    expect(findRoute("/dispositivos/")?.route.name).toBe("dispositivos");
    expect(findRoute("/dispositivos/7/")?.params).toEqual({ id: "7" });
    expect(findRoute("/dispositivos/mapa/")?.params).toEqual({ mapa: true });
    for (const other of ["/dispositivos", "/dispositivos/crear", "/dispositivos/7/editar", "/dispositivos/07/", "/dispositivos/7/ubicacion/"]) {
      expect(findRoute(other)?.route.name).not.toBe("dispositivos");
    }
  });

  it("loads the list with the same query and renders the Dispositivo rows", async () => {
    serve({ "web/dispositivos/listado/?busqueda=x": { data: lista() } });
    setup("/dispositivos/?busqueda=x");
    await screen.findByRole("heading", { name: "Dispositivos" });
    await waitFor(() => expect(document.title).toBe("SISOC - Dispositivos"));
    expect(screen.getByText(/Lugares de alojamiento y atención para personas en situación de calle/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mapa de dispositivos" }).getAttribute("href")).toBe("/dispositivos/mapa/?busqueda=x");
    expect(screen.getByRole("link", { name: "Agregar dispositivo" }).getAttribute("href")).toBe("/dispositivos/crear");
    const tabla = screen.getByRole("table", { name: "Dispositivos" });
    expect(within(tabla).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Institución", "Tipo", "Jurisdicción", "Plazas", "Estado", "Acciones"]);
    const filas = within(tabla).getAllByRole("row").slice(1);
    expect(filas).toHaveLength(2);
    const celdas = within(filas[0]).getAllByRole("cell").map((c) => c.textContent);
    expect(celdas.slice(0, 5)).toEqual(["Dispositivo 2Gestión religiosa", "RefugioPermanente", "Buenos Aires · La PlataCalle 1 100", "0 a 15 plazas", "Activo"]);
    expect(screen.getByText("20 dispositivos")).toBeTruthy();
    expect(within(filas[0]).getByRole("link", { name: "Ver en mapa Dispositivo 2" }).getAttribute("href")).toBe("/dispositivos/mapa/?busqueda=x&dispositivo=2");
    expect(within(filas[0]).getByRole("link", { name: "Ver dispositivo Dispositivo 2" }).getAttribute("href")).toBe("/dispositivos/2/");
    expect(within(filas[0]).getByRole("link", { name: "Editar dispositivo Dispositivo 2" }).getAttribute("href")).toBe("/dispositivos/2/editar");
    expect(within(filas[0]).getByRole("button", { name: "Dar de baja Dispositivo 2" })).toBeTruthy();
    expect(within(filas[0]).queryByText("Eliminar")).toBeNull();
  });

  it("shows missing values as a dash, counts on the chips and the empty state", async () => {
    serve({ "web/dispositivos/listado/": { data: lista({ results: [fila(3, { plazas: null, domicilio: null })], count: 1, is_paginated: false }) } });
    setup("/dispositivos/");
    await screen.findByText("1 dispositivo");
    const celdas = within(screen.getAllByRole("row")[1]).getAllByRole("cell").map((c) => c.textContent);
    expect(celdas[2]).toBe("Buenos Aires · La Plata");
    expect(celdas[3]).toBe("—");
    expect(screen.getByRole("button", { name: /Todos.*20/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Activos.*17/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Baja.*3/ })).toBeTruthy();
    cleanup();
    serve({ "web/dispositivos/listado/": { data: lista({ results: [], count: 0, is_paginated: false, add_url: null, map_url: null, can_change: false, can_dar_de_baja: false }) } });
    setup("/dispositivos/");
    await screen.findByText("No hay dispositivos que coincidan con la búsqueda.");
    expect(screen.queryByRole("link", { name: "Agregar dispositivo" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Mapa de dispositivos" })).toBeNull();
  });

  it("requests the estado, the busqueda and the page from the server", async () => {
    serve({
      "web/dispositivos/listado/": { data: lista() },
      "web/dispositivos/listado/?estado=baja": { data: lista({ results: [fila(5, { estado: "baja", estado_display: "Baja" })], count: 3 }) },
      "web/dispositivos/listado/?estado=baja&busqueda=hogar": { data: lista({ results: [fila(8)], count: 40 }) },
      "web/dispositivos/listado/?estado=baja&busqueda=hogar&page=2": { data: lista({ results: [], count: 0, page: 2 }) },
    });
    setup("/dispositivos/");
    await screen.findByText("20 dispositivos");
    fireEvent.click(screen.getByRole("button", { name: /Baja.*3/ }));
    await screen.findByText("Dispositivo 5");
    expect(window.location.search).toBe("?estado=baja");
    const input = screen.getByRole("textbox", { name: "Institución" });
    fireEvent.change(input, { target: { value: "hogar" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(webGet).toHaveBeenCalledWith("web/dispositivos/listado/?estado=baja&busqueda=hogar"));
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    await waitFor(() => expect(webGet).toHaveBeenCalledWith("web/dispositivos/listado/?estado=baja&busqueda=hogar&page=2"));
  });

  it("explains a blocked baja with its reason and hides actions without permissions", async () => {
    const motivo = "Tiene 2 operativos de DataCalle.";
    serve({ "web/dispositivos/listado/": { data: lista({ results: [fila(4, { puede_dar_de_baja: false, motivo_baja_bloqueada: motivo })] }) } });
    setup("/dispositivos/");
    const boton = await screen.findByRole("button", { name: "Dar de baja Dispositivo 4" });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    expect(boton.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.getElementById(boton.getAttribute("aria-describedby") as string)?.textContent).toBe(motivo);
    fireEvent.mouseOver(boton.parentElement as HTMLElement);
    expect(await screen.findByRole("tooltip")).toBeTruthy();
    cleanup();
    serve({ "web/dispositivos/listado/": { data: lista({ can_change: false, can_dar_de_baja: false }) } });
    setup("/dispositivos/");
    await screen.findByText("Dispositivo 2");
    expect(screen.queryByRole("link", { name: /Editar dispositivo/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Dar de baja/ })).toBeNull();
  });

  it("confirms dar de baja in a dialog, posts once, notifies and refetches", async () => {
    serve({ "web/dispositivos/listado/": { data: lista() } });
    webPost.mockResolvedValue({ status: 200, data: { ok: true, message: "Dispositivo 2 dado de baja. Lo podés reactivar desde el listado o desde su legajo", level: "success" } });
    setup("/dispositivos/");
    fireEvent.click(await screen.findByRole("button", { name: "Dar de baja Dispositivo 2" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("¿Dar de baja el dispositivo Dispositivo 2?")).toBeTruthy();
    expect(within(dialogo).getByText("Refugio · Buenos Aires · La Plata. Pasa a Baja: se conserva con todos sus datos, pero no se puede elegir para operativos nuevos. Lo podés reactivar cuando quieras.")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Dar de baja" }));
    expect(await screen.findByText("Dispositivo 2 dado de baja. Lo podés reactivar desde el listado o desde su legajo")).toBeTruthy();
    expect(webPost).toHaveBeenCalledTimes(1);
    expect(webPost.mock.calls[0][0]).toBe("/api/web/dispositivos/2/dar-de-baja/");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(webGet.mock.calls.filter(([u]) => u === "web/dispositivos/listado/").length).toBeGreaterThanOrEqual(2);
  });

  it("reactivates without a dialog and reports a 409 as an error", async () => {
    serve({ "web/dispositivos/listado/": { data: lista({ results: [fila(6, { estado: "baja", estado_display: "Baja" })] }) } });
    webPost.mockResolvedValueOnce({ status: 200, data: { ok: true, message: "Dispositivo 6 reactivado: ya se puede elegir para operativos nuevos", level: "success" } });
    setup("/dispositivos/");
    fireEvent.click(await screen.findByRole("button", { name: "Reactivar Dispositivo 6" }));
    expect(await screen.findByText("Dispositivo 6 reactivado: ya se puede elegir para operativos nuevos")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(webPost.mock.calls[0][0]).toBe("/api/web/dispositivos/6/reactivar/");
    cleanup();
    serve({ "web/dispositivos/listado/": { data: lista({ results: [fila(7)] }) } });
    webPost.mockResolvedValueOnce({ status: 409, data: { detail: "x", motivo_baja_bloqueada: "Tiene operativos de DataCalle." } });
    setup("/dispositivos/");
    fireEvent.click(await screen.findByRole("button", { name: "Dar de baja Dispositivo 7" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Dar de baja" }));
    expect(await screen.findByText("Tiene operativos de DataCalle.")).toBeTruthy();
  });

  it("renders the forbidden screen and the not found state from the API", async () => {
    serve({ "web/dispositivos/listado/": { data: { detail: "x" }, status: 403 } });
    setup("/dispositivos/");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Dispositivos" })).toBeNull());
    await waitFor(() => expect(webGet).toHaveBeenCalledTimes(2));
    cleanup();
    serve({ "web/dispositivos/9/": { data: { detail: "No encontrado." }, status: 404 } });
    setup("/dispositivos/9/");
    expect(await screen.findByText("No se encontró la página.")).toBeTruthy();
  });

  it("renders the legajo header, chips, collapsed sections, fields, files and the map", async () => {
    serve({ "web/dispositivos/7/": { data: ficha() } });
    setup("/dispositivos/7/");
    await screen.findByRole("heading", { level: 1, name: "Refugio Siete" });
    await waitFor(() => expect(document.title).toBe("SISOC - Refugio Siete"));
    expect(screen.getByText("Refugio · Buenos Aires · La Plata · actualizado el 10/11/2026")).toBeTruthy();
    expect(screen.getByText("Activo")).toBeTruthy();
    expect(screen.getByText("Ubicado")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Editar" }).getAttribute("href")).toBe("/dispositivos/7/editar");
    expect(screen.getByRole("heading", { level: 2, name: "Secciones del legajo" })).toBeTruthy();
    expect(screen.getByText("Los datos del dispositivo en 9 secciones. Tocá una para abrirla.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Ubicación en el mapa" })).toBeTruthy();
    expect(screen.getByText("Calle 1 100, La Plata, Buenos Aires")).toBeTruthy();
    expect(screen.getByTitle("Ubicación del dispositivo").getAttribute("src")).toBe("https://www.google.com/maps?q=Calle%201%2C%20La%20Plata&output=embed");
    const titulos = ["1. Identificación", "2. Características", "3. Población destinataria", "4. Modalidad de ingreso", "5. Servicios",
      "6. Registro de personas", "7. Infraestructura", "8. Articulaciones", "9. Observaciones y documentación"];
    const botones = titulos.map((t) => screen.getByRole("button", { name: t }));
    expect(botones.map((b) => b.getAttribute("aria-expanded"))).toEqual(titulos.map(() => "false"));
    fireEvent.click(botones[0]);
    await waitFor(() => expect(botones[0].getAttribute("aria-expanded")).toBe("true"));
    expect(screen.getByText("Refugio Siete", { selector: "dd" })).toBeTruthy();
    expect(screen.getAllByText("—", { selector: "dd" })).toHaveLength(3); // sections stay mounted while collapsed
    expect(screen.getByText("Lunes")).toBeTruthy();
    fireEvent.click(botones[8]);
    const acta = await screen.findByRole("link", { name: "Documentación del dispositivo: acta.pdf (se abre en una nueva pestaña)" });
    expect(acta.getAttribute("href")).toBe("/media/acta.pdf");
    expect(acta.getAttribute("target")).toBe("_blank");
    expect(webGet).not.toHaveBeenCalledWith("/api/web/dispositivos/7/ubicacion/", expect.anything());
  });

  it("shows the saved messages as snackbars", async () => {
    serve({ "web/dispositivos/7/": { data: ficha({ messages: [{ message: "Dispositivo Hermanas del Corazón de Jesús guardado", level: "success" }] }) } });
    setup("/dispositivos/7/");
    expect(await screen.findByText("Dispositivo Hermanas del Corazón de Jesús guardado")).toBeTruthy();
  });

  it("omits the map card and the edit button without their permissions", async () => {
    serve({ "web/dispositivos/7/": { data: ficha({ show_map: false, mapa_query: null, can_change: false, can_dar_de_baja: false, meta: { tipo: null, provincia: "Buenos Aires", municipio: null, actualizado: null, plazas: null } }) } });
    setup("/dispositivos/7/");
    await screen.findByRole("heading", { level: 1, name: "Refugio Siete" });
    expect(screen.queryByTitle("Ubicación del dispositivo")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Ubicación en el mapa" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dar de baja" })).toBeNull();
    expect(screen.getByText("Buenos Aires")).toBeTruthy();
  });

  it("explains an ambiguous address with an alert and a placeholder instead of the map", async () => {
    serve({ "web/dispositivos/7/": { data: ficha({ ubicacion: { status: "ambiguous", label: "Dirección ambigua" } }) } });
    setup("/dispositivos/7/");
    await screen.findByRole("heading", { level: 1, name: "Refugio Siete" });
    expect(screen.getAllByText("Dirección ambigua").length).toBeGreaterThan(0);
    expect(screen.getByText("Revisá la ubicación: la dirección es ambigua")).toBeTruthy();
    expect(screen.getByText(/Calle 1 100 coincide con más de un lugar, así que el dispositivo no aparece en el mapa\. Editá la dirección o cargá la latitud y la longitud\./)).toBeTruthy();
    expect(screen.getByText("Sin punto en el mapa: la dirección es ambigua")).toBeTruthy();
    expect(screen.queryByTitle("Ubicación del dispositivo")).toBeNull();
  });

  it("looks the location up once when it is pending and uses the answer", async () => {
    serve({ "web/dispositivos/7/": { data: ficha({ ubicacion: { status: "pending", label: null } }) } });
    const base = webGet.getMockImplementation() as (url: string) => Promise<unknown>;
    webGet.mockImplementation((url: string) => (url === "/api/web/dispositivos/7/ubicacion/"
      ? Promise.resolve({ status: 503, data: { status: "unavailable" } }) : base(url)));
    setup("/dispositivos/7/");
    expect(await screen.findByText("Sin punto en el mapa: el servicio no está disponible")).toBeTruthy();
    expect(screen.getByText("No se pudo consultar la ubicación: el servicio de Georef no está disponible. Probá de nuevo más tarde.")).toBeTruthy();
    expect(webGet.mock.calls.filter(([u]) => u === "/api/web/dispositivos/7/ubicacion/")).toHaveLength(1);
  });

  it("explains a blocked baja with an alert and a disabled button with its reason", async () => {
    const motivo = "Tiene 2 operativos de DataCalle.";
    serve({ "web/dispositivos/7/": { data: ficha({ puede_dar_de_baja: false, motivo_baja_bloqueada: motivo }) } });
    setup("/dispositivos/7/");
    const boton = await screen.findByRole("button", { name: "Dar de baja" });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
    expect(document.getElementById(boton.getAttribute("aria-describedby") as string)?.textContent).toBe(motivo);
    expect(screen.getAllByText(motivo).length).toBeGreaterThanOrEqual(2);
    fireEvent.mouseOver(boton.parentElement as HTMLElement);
    expect((await screen.findByRole("tooltip")).textContent).toBe(motivo);
  });

  it("confirms dar de baja in a dialog, posts once, notifies and refetches the legajo", async () => {
    serve({ "web/dispositivos/7/": { data: ficha() } });
    webPost.mockResolvedValue({ status: 200, data: { ok: true, message: "Refugio Siete dado de baja. Lo podés reactivar desde el listado o desde su legajo", level: "success" } });
    setup("/dispositivos/7/");
    fireEvent.click(await screen.findByRole("button", { name: "Dar de baja" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("¿Dar de baja el dispositivo Refugio Siete?")).toBeTruthy();
    serve({ "web/dispositivos/7/": { data: ficha({ estado: "baja", estado_display: "Baja", fecha_baja: "14/12/2026" }) } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Dar de baja" }));
    expect(await screen.findByText("Refugio Siete dado de baja. Lo podés reactivar desde el listado o desde su legajo")).toBeTruthy();
    expect(webPost).toHaveBeenCalledTimes(1);
    expect(webPost.mock.calls[0][0]).toBe("/api/web/dispositivos/7/dar-de-baja/");
    expect(await screen.findByText("Dado de baja el 14/12/2026. Conserva todos sus datos, pero no se puede elegir para operativos nuevos.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the En Baja alert and reactivates without a dialog", async () => {
    serve({ "web/dispositivos/7/": { data: ficha({ estado: "baja", estado_display: "Baja", fecha_baja: "14/12/2026" }) } });
    webPost.mockResolvedValue({ status: 200, data: { ok: true, message: "Refugio Siete reactivado: ya se puede elegir para operativos nuevos", level: "success" } });
    setup("/dispositivos/7/");
    expect(await screen.findByText("Dado de baja el 14/12/2026. Conserva todos sus datos, pero no se puede elegir para operativos nuevos.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dar de baja" })).toBeNull();
    serve({ "web/dispositivos/7/": { data: ficha() } });
    fireEvent.click(screen.getByRole("button", { name: "Reactivar" }));
    expect(await screen.findByText("Refugio Siete reactivado: ya se puede elegir para operativos nuevos")).toBeTruthy();
    expect(webPost.mock.calls[0][0]).toBe("/api/web/dispositivos/7/reactivar/");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reactivar" })).toBeNull());
    expect(screen.getByRole("button", { name: "Dar de baja" })).toBeTruthy();
  });
});
