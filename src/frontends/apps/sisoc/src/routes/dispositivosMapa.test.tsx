import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../App";
import { resetLeafletForTests } from "./dispositivosMapa";
import { readyContext, setViewport } from "./testFixtures";

const { webGet } = vi.hoisted(() => ({ webGet: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const filtersConfig = { fields: [{ name: "nombre_institucion", label: "Institución", type: "text" }], operators: {} };
const favorites = { section: "dispositivos", url: "/ajax/filtros-favoritos/", detail_url_template: "/ajax/filtros-favoritos/0/" };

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
  resetLeafletForTests();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as unknown as { L?: unknown }).L;
  document.querySelectorAll("script[src*='leaflet']").forEach((s) => s.remove());
});

const device = (id: number, over: Record<string, unknown> = {}) => ({
  id, name: `Dispositivo ${id}`, type: "Refugio", province_id: 1, province: "Buenos Aires", representative: "Ana", phone: "221 1",
  address: `Calle ${id} 100, La Plata, Buenos Aires`, detail_url: `/dispositivos/${id}/`, location_url: `/api/web/dispositivos/${id}/ubicacion/`,
  location: null, municipio: "La Plata", street: `Calle ${id} 100`, plazas: "0 a 15 plazas", estado: "activo", estado_display: "Activo", ...over,
});
const mapa = (devices: unknown[], over: Record<string, unknown> = {}) => ({
  titulo: "Buscar Dispositivos", devices, provinces: [{ id: 1, nombre: "Buenos Aires" }], filters_config: filtersConfig, favorites,
  location_filters: [], initial_device: "", urls: { list: "/dispositivos/mapa/", reset: "/dispositivos/mapa/" }, messages: [], ...over,
});

function fakeLeaflet() {
  const markers: { title: string; popup: HTMLElement | null; open: number }[] = [];
  const layers = new Set<unknown>();
  const map = { setView: vi.fn(() => map), fitBounds: vi.fn(), on: vi.fn(), closePopup: vi.fn(), remove: vi.fn() };
  const group = {
    addTo: () => group, getLayers: () => [...layers], getBounds: () => "bounds",
    hasLayer: (l: unknown) => layers.has(l), addLayer: (l: unknown) => layers.add(l), removeLayer: (l: unknown) => layers.delete(l),
  };
  const L = {
    map: vi.fn(() => map), tileLayer: vi.fn(() => ({ addTo: vi.fn() })), featureGroup: () => group, divIcon: vi.fn(() => "icon"),
    marker: vi.fn((_c: unknown, o: { title: string }) => {
      const entry = { title: o.title, popup: null as HTMLElement | null, open: 0 };
      markers.push(entry);
      const marker = {
        getLatLng: () => _c, openPopup: () => { entry.open += 1; }, on: vi.fn(),
        bindPopup: (e: HTMLElement) => { entry.popup = e; return marker; },
        addTo: () => { layers.add(marker); return marker; },
      };
      return marker;
    }),
  };
  (window as unknown as { L: unknown }).L = L;
  return { L, map, markers, layers };
}

function respond(statuses: Record<string, { status: number; body: unknown }>) {
  const fetchMock = vi.fn((url: string) => {
    const hit = statuses[url];
    if (!hit) return Promise.reject(new Error("network"));
    return Promise.resolve({ ok: hit.status === 200, json: () => Promise.resolve(hit.body) });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}


const tabla = () => screen.getByRole("table", { name: "Dispositivos en el mapa" });
const filas = () => within(tabla()).getAllByRole("row").slice(1);
const celdas = (row: HTMLElement) => within(row).getAllByRole("cell").map((c) => c.textContent);
const status = () => document.getElementById("map-status")?.textContent;

describe("Mapa de dispositivos", () => {
  it("reports the failure text and keeps the table when Leaflet does not load", async () => {
    serve({ "web/dispositivos/mapa/": { data: mapa([device(1), device(2, { representative: "" })]) } });
    setup("/dispositivos/mapa/");
    await screen.findByRole("heading", { name: "Mapa de dispositivos" });
    expect(screen.getByText("Dónde están los dispositivos ubicados. Los que no tienen ubicación no aparecen en el mapa.")).toBeTruthy();
    await waitFor(() => expect(status()).toBe("2 dispositivos para cargar."));
    const script = await waitFor(() => {
      const found = document.querySelector("script[src*='leaflet']") as HTMLScriptElement | null;
      expect(found).not.toBeNull();
      return found as HTMLScriptElement;
    });
    expect(script.integrity).toBe("sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH");
    act(() => { script.dispatchEvent(new Event("error")); });
    await waitFor(() => expect(status()).toBe("No se pudo cargar el mapa. Consultá las direcciones en la tabla."));
    expect(screen.getByRole("button", { name: "Ver todos" }).hasAttribute("disabled")).toBe(true);
    expect(filas()).toHaveLength(2);
    expect(screen.getByTitle("Mapa de dispositivos")).toBeTruthy();
    expect(within(tabla()).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Institución", "Tipo", "Jurisdicción", "Estado", "Ubicación", "Acciones"]);
    expect(celdas(filas()[0]).slice(0, 5)).toEqual(["Dispositivo 1Ana", "Refugio", "Buenos Aires · La PlataCalle 1 100", "Activo", "Pendiente"]);
    expect(celdas(filas()[1])[0]).toBe("Dispositivo 2—");
    expect(within(filas()[0]).getByRole("button", { name: "Ver en mapa Dispositivo 1" }).hasAttribute("disabled")).toBe(true);
    expect(within(filas()[0]).getByRole("link", { name: "Ver dispositivo Dispositivo 1" }).getAttribute("href")).toBe("/dispositivos/1/");
  });

  it("uses saved locations first, looks the rest up in order and stops after unavailable", async () => {
    const { markers, map } = fakeLeaflet();
    const fetchMock = respond({
      "/api/web/dispositivos/2/ubicacion/": { status: 200, body: { status: "ambiguous" } },
      "/api/web/dispositivos/3/ubicacion/": { status: 503, body: { status: "unavailable" } },
    });
    serve({ "web/dispositivos/mapa/": { data: mapa([device(2), device(3), device(4), device(1, { location: { status: "located", lat: -34, lon: -58 } })]) } });
    setup("/dispositivos/mapa/");
    await waitFor(() => expect(status()).toBe(
      "1 ubicados · 1 guardados · 3 sin ubicar · 4/4 revisados. No se pudo consultar el servicio de ubicación. Volvé a intentar recargando la página."));
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/web/dispositivos/2/ubicacion/", "/api/web/dispositivos/3/ubicacion/"]);
    const byName = (n: number) => celdas(filas().find((r) => within(r).queryByText(`Dispositivo ${n}`))!)[4];
    expect([1, 2, 3, 4].map(byName)).toEqual(["Ubicado", "Dirección ambigua", "Servicio no disponible", "Servicio no disponible"]);
    expect(markers.map((m) => m.title)).toEqual(["Dispositivo 1"]);
    expect([...(markers[0].popup as HTMLElement).children].map((e) => e.textContent)).toEqual([
      "Dispositivo 1", "Refugio", "Plazas: 0 a 15 plazas", "Calle 1 100, La Plata, Buenos Aires", "Ver dispositivo"]);
    expect(((markers[0].popup as HTMLElement).querySelector("a") as HTMLAnchorElement).getAttribute("href")).toBe("/dispositivos/1/");
    const ver = (n: number) => screen.getByRole("button", { name: `Ver en mapa Dispositivo ${n}` }) as HTMLButtonElement;
    expect(ver(1).disabled).toBe(false);
    expect(ver(2).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Ver todos" }).hasAttribute("disabled")).toBe(false);
    expect(map.fitBounds).toHaveBeenCalled();
    fireEvent.click(ver(1));
    await waitFor(() => expect(document.querySelector("[data-device-row='1']")?.getAttribute("data-selected")).toBe("true"));
    expect(document.querySelector("[data-device-row='2']")?.getAttribute("data-selected")).toBe("false");
    expect(map.setView).toHaveBeenLastCalledWith([-34, -58], 16);
    expect(markers[0].open).toBe(1);
  });

  it("omits Plazas in the popup when the device has none", async () => {
    const { markers } = fakeLeaflet();
    respond({});
    serve({ "web/dispositivos/mapa/": { data: mapa([device(1, { plazas: null, location: { status: "located", lat: -34, lon: -58 } })]) } });
    setup("/dispositivos/mapa/");
    await waitFor(() => expect(markers).toHaveLength(1));
    expect([...(markers[0].popup as HTMLElement).children].map((e) => e.textContent)).toEqual(["Dispositivo 1", "Refugio", "Calle 1 100, La Plata, Buenos Aires", "Ver dispositivo"]);
  });

  it("applies the location-state filters on the client and paginates by 15", async () => {
    fakeLeaflet();
    respond({});
    const located = { status: "located", lat: -34, lon: -58 };
    const devices = Array.from({ length: 17 }, (_, i) => device(i + 1, { location: i < 16 ? located : { status: "not_found" } }));
    serve({ "web/dispositivos/mapa/": { data: mapa(devices, { location_filters: [{ field: "estado_ubicacion", op: "eq", value: "located" }], initial_device: 16 }) } });
    setup("/dispositivos/mapa/");
    await waitFor(() => expect(status()).toBe("16 ubicados · 17 guardados · 1 sin ubicar · 17/17 revisados"));
    // The initial device is on page 2: its page is shown and its row selected.
    await waitFor(() => expect(document.querySelector("[data-device-row='16']")?.getAttribute("data-selected")).toBe("true"));
    expect(screen.getByText("16–16 de 16")).toBeTruthy();
    expect(screen.queryByText("Dispositivo 17")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Página anterior" }));
    await waitFor(() => expect(screen.getByText("1–15 de 16")).toBeTruthy());
    expect(filas()).toHaveLength(15);
  });

  it("shows the client empty row when no device matches the state filter", async () => {
    fakeLeaflet();
    respond({});
    serve({ "web/dispositivos/mapa/": { data: mapa([device(1, { location: { status: "not_found" } })], { location_filters: [{ field: "estado_ubicacion", op: "eq", value: "located" }] }) } });
    setup("/dispositivos/mapa/");
    await screen.findByText("No hay dispositivos que coincidan con la provincia y el estado seleccionados.");
  });

  it("explains an empty server result", async () => {
    fakeLeaflet();
    respond({});
    serve({ "web/dispositivos/mapa/": { data: mapa([]) } });
    setup("/dispositivos/mapa/");
    await waitFor(() => expect(status()).toBe("No hay dispositivos para mostrar con los filtros seleccionados."));
    expect(screen.getByText("No hay dispositivos que coincidan con los criterios de búsqueda.")).toBeTruthy();
  });

  it("requests the busqueda from the server and keeps the legacy filters param", async () => {
    fakeLeaflet();
    respond({});
    serve({
      "web/dispositivos/mapa/?filters=x": { data: mapa([device(1)]) },
      "web/dispositivos/mapa/?filters=x&busqueda=hogar": { data: mapa([device(9, { name: "Hogar Nueve" })]) },
    });
    setup("/dispositivos/mapa/?filters=x");
    await screen.findByText("Dispositivo 1");
    const input = screen.getByRole("textbox", { name: "Institución" });
    fireEvent.change(input, { target: { value: "hogar" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByText("Hogar Nueve");
    expect(webGet).toHaveBeenCalledWith("web/dispositivos/mapa/?filters=x&busqueda=hogar", expect.anything());
    expect(window.location.search).toBe("?filters=x&busqueda=hogar");
  });

  it("shows the payload messages as snackbars", async () => {
    fakeLeaflet();
    respond({});
    serve({ "web/dispositivos/mapa/": { data: mapa([], { messages: [{ message: "Listado actualizado.", level: "success" }] }) } });
    setup("/dispositivos/mapa/");
    await screen.findByText("Listado actualizado.");
  });
});
