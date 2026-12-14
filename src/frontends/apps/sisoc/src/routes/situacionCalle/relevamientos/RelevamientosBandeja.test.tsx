import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../../../App";
import { navigation } from "../../cdfFrame";
import { readyContext, setViewport } from "../../testFixtures";
import { resetFlashForTests, setFlash } from "./flash";

const { webGet } = vi.hoisted(() => ({ webGet: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: vi.fn() })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const API = "web/dispositivos/datacalle/relevamientos/";
const ID = "0b6d8f3e-1c2a-4f5b-9d7e-123456789abc";
const fila = (n: number, over: Record<string, unknown> = {}) => ({
  id: `${ID.slice(0, -1)}${n}`, denominacion: `Operativo ${n}`, fase: "espacio_publico", fase_display: "Espacio público", area_operativa: "Plaza Central",
  provincia: "Córdoba", municipio: "Capital", localidades: ["Centro", "Alberdi"], periodo: { inicio: "15/09/2026", fin: "17/09/2026" },
  dias: 3, equipo: 2, estado: "planificado", estado_display: "Planificado",
  urls: { detail: `/datacalle/relevamientos/${n}/`, edit: `/datacalle/relevamientos/${n}/editar/` }, ...over,
});
const lista = (over: Record<string, unknown> = {}) => ({
  count: 7, page: 1, page_size: 15, pages: 1, filters: { busqueda: "", estado: "", fase: "" },
  results: [
    fila(1),
    fila(2, { estado: "finalizado", estado_display: "Finalizado", dias: 1, equipo: 1, area_operativa: "", municipio: null, localidades: [], provincia: "" , fase_display: "Dispositivo de alojamiento" }),
    fila(3, { estado: "en_curso", estado_display: "En curso" }),
  ],
  resumen: { total: 7, por_estado: [{ valor: "planificado", etiqueta: "Planificado", total: 2 }, { valor: "en_curso", etiqueta: "En curso", total: 1 }, { valor: "finalizado", etiqueta: "Finalizado", total: 4 }] },
  fases: [{ value: "espacio_publico", label: "Espacio público" }, { value: "dispositivo_alojamiento", label: "Dispositivo de alojamiento" }],
  add_url: "/datacalle/relevamientos/crear/", can_change: true, sin_provincia: false, messages: [], ...over,
});

function setup(search = "", data: unknown = lista()) {
  webGet.mockImplementation((url: string) => {
    if (url === "web/session/") return Promise.resolve({ data: readyContext, status: 200 });
    if (url === `${API}${search}`) return Promise.resolve({ data, status: 200 });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  window.history.replaceState({}, "", `/datacalle/relevamientos/${search}`);
  return render(<App />);
}
const assign = () => vi.spyOn(navigation, "assign").mockImplementation(() => undefined);
const row = (name: string) => within(screen.getByRole("table", { name: "Relevamientos" })).getByText(name).closest("tr") as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  resetFlashForTests();
  setViewport(false);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Bandeja de relevamientos", () => {
  it("renders the header, columns and row content", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "Relevamientos DataCalle" })).toBeTruthy();
    expect(screen.getByText(/Cada operativo le llega como tarea al equipo asignado en SISOC Mobile\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Planificar relevamiento" }).getAttribute("href")).toBe("/datacalle/relevamientos/crear/");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Operativo", "Jurisdicción", "Fechas", "Equipo", "Estado", "Acciones"]);
    const first = row("Operativo 1");
    for (const t of ["Espacio público · Plaza Central", "Córdoba", "Capital · Centro · Alberdi", "15/09/2026 → 17/09/2026", "3 días", "2 personas", "Planificado"]) {
      expect(within(first).getByText(t), t).toBeTruthy();
    }
    const second = row("Operativo 2");
    expect(within(second).getByText("Dispositivo de alojamiento")).toBeTruthy();
    expect(within(second).getByText("1 día")).toBeTruthy();
    expect(within(second).getByText("1 persona")).toBeTruthy();
    expect(within(second).getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.getByText("7 relevamientos")).toBeTruthy();
    expect(screen.getByText(/1–7 de 7/)).toBeTruthy();
  });

  it("labels Ver and Editar and hides Editar when finalizado or without permission", async () => {
    setup();
    await screen.findByRole("table", { name: "Relevamientos" });
    const first = row("Operativo 1");
    expect(within(first).getByRole("link", { name: "Ver relevamiento Operativo 1" }).getAttribute("href")).toBe("/datacalle/relevamientos/1/");
    expect(within(first).getByRole("link", { name: "Editar relevamiento Operativo 1" }).getAttribute("href")).toBe("/datacalle/relevamientos/1/editar/");
    expect(within(row("Operativo 2")).queryByRole("link", { name: /Editar relevamiento/ })).toBeNull();
    expect(within(row("Operativo 2")).getByRole("link", { name: "Ver relevamiento Operativo 2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Eliminar/ })).toBeNull();
    cleanup();
    setup("", lista({ can_change: false, add_url: null }));
    await screen.findByRole("table", { name: "Relevamientos" });
    expect(screen.queryByRole("link", { name: /Editar relevamiento/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Planificar relevamiento" })).toBeNull();
  });

  it("shows state chips with counts and navigates by estado", async () => {
    setup();
    const go = assign();
    const group = await screen.findByRole("group", { name: "Estado" });
    for (const t of ["Todos · 7", "Planificado · 2", "En curso · 1", "Finalizado · 4"]) expect(within(group).getByText(t)).toBeTruthy();
    fireEvent.click(within(group).getByText("Planificado · 2"));
    expect(go).toHaveBeenCalledWith("/datacalle/relevamientos/?estado=planificado");
  });

  it("searches by Denominación and adds the Fase filter, resetting the page", async () => {
    setup("?page=2&estado=en_curso", lista({ page: 2, filters: { busqueda: "", estado: "en_curso", fase: "" } }));
    const go = assign();
    fireEvent.change(await screen.findByPlaceholderText("Escribí el nombre del operativo"), { target: { value: "invierno" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar filtro" }));
    expect(go).toHaveBeenLastCalledWith("/datacalle/relevamientos/?estado=en_curso&busqueda=invierno");
    fireEvent.mouseDown(screen.getByLabelText("Filtrar por"));
    fireEvent.click(await screen.findByRole("option", { name: "Fase" }));
    fireEvent.mouseDown(screen.getByLabelText("Fase"));
    fireEvent.click(await screen.findByRole("option", { name: "Dispositivo de alojamiento" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar filtro" }));
    expect(go).toHaveBeenLastCalledWith("/datacalle/relevamientos/?estado=en_curso&fase=dispositivo_alojamiento");
  });

  it("shows applied filters and clears them", async () => {
    setup("?busqueda=plaza&fase=espacio_publico", lista({ filters: { busqueda: "plaza", estado: "", fase: "espacio_publico" } }));
    const go = assign();
    const applied = await screen.findByRole("group", { name: "Filtros aplicados" });
    expect(within(applied).getByText(/plaza/)).toBeTruthy();
    expect(within(applied).getByText(/Espacio público/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(go).toHaveBeenCalledWith("/datacalle/relevamientos/");
  });

  it("paginates with ?page= keeping the filters", async () => {
    setup("?estado=finalizado", lista({ count: 20, filters: { busqueda: "", estado: "finalizado", fase: "" } }));
    const go = assign();
    expect(await screen.findByText(/1–15 de 20/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));
    expect(go).toHaveBeenCalledWith("/datacalle/relevamientos/?estado=finalizado&page=2");
  });

  it("shows Sin resultados and clears the active filters from it", async () => {
    setup("?busqueda=zzz", lista({ count: 0, results: [], filters: { busqueda: "zzz", estado: "", fase: "" } }));
    const go = assign();
    expect(await screen.findByRole("heading", { name: "Sin resultados" })).toBeTruthy();
    expect(screen.getByText("0 relevamientos")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    const panel = screen.getByRole("status");
    fireEvent.click(within(panel).getByRole("button", { name: "Limpiar filtros" }));
    expect(go).toHaveBeenCalledWith("/datacalle/relevamientos/");
  });

  it("shows Sin provincia asignada without table, filters or Planificar", async () => {
    setup("", lista({ sin_provincia: true, count: 0, results: [] }));
    expect(await screen.findByRole("heading", { name: "Sin provincia asignada" })).toBeTruthy();
    expect(screen.getByText(/administración/)).toBeTruthy();
    expect(screen.getByText(/Usuarios/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button", { name: "Agregar filtro" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Planificar relevamiento" })).toBeNull();
  });

  it("notifies the flash and ignores the server messages when a flash exists", async () => {
    setFlash({ message: "Relevamiento Operativo 9 eliminado con sus 3 casos. Está en la papelera.", severity: "success" });
    setup("", lista({ messages: [{ message: "Mensaje del servidor", level: "success" }] }));
    expect(await screen.findByText("Relevamiento Operativo 9 eliminado con sus 3 casos. Está en la papelera.")).toBeTruthy();
    expect(screen.queryByText("Mensaje del servidor")).toBeNull();
  });

  it("notifies the server messages when there is no flash", async () => {
    setup("", lista({ messages: [{ message: "Mensaje del servidor", level: "warning" }] }));
    await waitFor(() => expect(screen.getAllByText("Mensaje del servidor")).toHaveLength(1));
  });
});
