import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../App";
import { navigation } from "./cdfFrame";
import { findRoute } from "./index";
import { readyContext, setViewport } from "./testFixtures";

const { webGet } = vi.hoisted(() => ({ webGet: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: vi.fn() })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const BASE = "/centrodefamilia/beneficiarios/carga-masiva/";
const loteUrls = (id: number, pendiente: boolean) => ({
  detail: `${BASE}${id}/`, archivo: `${BASE}${id}/archivo/`, ediciones: `${BASE}${id}/ediciones/`,
  eliminar: pendiente ? `${BASE}${id}/eliminar/` : null, comprobante: pendiente ? null : `${BASE}${id}/comprobante/`,
});
const lote = (id: number, estado: "pendiente" | "confirmado", over: Record<string, unknown> = {}) => ({
  id, nombre_archivo: `lote_${id}.xlsx`, estado, estado_display: estado === "pendiente" ? "Pendiente" : "Confirmado",
  fecha_subida: "03/12/2026 11:03", subido_por: "ana", fecha_confirmacion: estado === "confirmado" ? "03/12/2026 12:00" : null,
  confirmado_por: estado === "confirmado" ? "zoe" : null, fecha_deshecho: null, deshecho_por: null,
  total_filas: 3, total_validas: 1, total_advertencias: 1, total_errores: 1, urls: loteUrls(id, estado === "pendiente"), ...over,
});
const paginado = { page: 1, pages: 1, count: 2, has_next: false, has_previous: false };
const lista = (over: Record<string, unknown> = {}) => ({
  ...paginado, max_filas: 500, max_mb: 10, dias_retencion: 90, results: [lote(2, "pendiente"), lote(1, "confirmado")],
  urls: { list: BASE, plantilla: `${BASE}plantilla/`, subir: `${BASE}subir/`, beneficiarios: "/centrodefamilia/beneficiarios/beneficiarios/" },
  messages: [], ...over,
});
const fila = (id: number, estado: "valida" | "advertencia" | "error", over: Record<string, unknown> = {}) => ({
  id, numero_fila: id + 1, estado, quitada: false, preinscripto: `Perez, Ana ${id}`, cuil: "20417583506", titular: "Gomez, Luz",
  titular_cuil: "27353243816", vinculo: "Tutor/Tutora",
  errores: estado === "error" ? [{ columna: "CUIL preinscripto", mensaje: "El CUIL no está en el padrón de beneficiarios." }] : [],
  advertencias: estado !== "valida" ? [{ columna: "Altura", mensaje: "Debe ser un número entero. Se cargará sin este dato." }] : [],
  resultado: null, urls: { editar: `${BASE}2/filas/${id}/editar/`, quitar: `${BASE}2/filas/${id}/quitar/` }, ...over,
});
const resumen = { preinscriptos_crear: 2, preinscriptos_reactivar: 0, titulares_crear: 1, titulares_actualizar: 1, titulares_reactivar: 0, rechazadas: 1 };
const detalle = (over: Record<string, unknown> = {}) => ({
  ...lote(2, "pendiente"), ...paginado, count: 3, renaper_pendientes: 0, total_quitadas: 0, filtro_estado: "",
  filtros: [{ valor: "valida", etiqueta: "Válida", cantidad: 1 }, { valor: "advertencia", etiqueta: "Válida con advertencias", cantidad: 1 },
    { valor: "error", etiqueta: "Con error", cantidad: 1 }, { valor: "quitada", etiqueta: "Quitadas", cantidad: 0 }],
  filas: [fila(1, "error"), fila(2, "advertencia"), fila(3, "valida")],
  puede_confirmar: true, motivo_no_confirmar: null, puede_deshacer: false, motivo_no_deshacer: null, resumen,
  urls: { ...loteUrls(2, true), list: BASE, errores: `${BASE}2/errores/`, confirmar: `${BASE}2/confirmar/`, deshacer: null, renaper: `${BASE}2/renaper/` },
  messages: [], ...over,
});
const campo = (clave: string, encabezado: string, over: Record<string, unknown> = {}) => ({
  clave, encabezado, obligatoria: true, descripcion: "", largo_maximo: null, valor: "", errores: [], advertencias: [],
  control: "texto", opciones: [], seleccionadas: [], no_reconocidas: [], sugerencias: [], ...over,
});
const edicionFila = (over: Record<string, unknown> = {}) => ({
  id: 1, numero_fila: 2, estado: "error", preinscripto: "Perez, Ana", cuil: "20417583506", otras_con_error: 2, carga: { id: 2, nombre_archivo: "lote_2.xlsx" },
  observaciones: [
    { nivel: "error", columna: "CUIL preinscripto", clave: "cuil", mensaje: "El CUIL no está en el padrón de beneficiarios." },
    { nivel: "advertencia", columna: "Altura", clave: "altura", mensaje: "Debe ser un número entero. Se cargará sin este dato." },
  ],
  secciones: [
    { grupo: "preinscripto", titulo: "Datos personales", campos: [
      campo("cuil", "CUIL preinscripto", { valor: "20417583506", control: "numero", errores: ["El CUIL no está en el padrón de beneficiarios."] }),
      campo("genero", "Sexo preinscripto", { valor: "m", control: "select", opciones: [{ valor: "F", etiqueta: "F" }, { valor: "m", etiqueta: "M" }, { valor: "X", etiqueta: "X" }] }),
      campo("fecha_nacimiento", "Fecha de nacimiento preinscripto", { valor: "02/03/2018", control: "fecha" }),
    ] },
    { grupo: "preinscripto", titulo: "Educación y actividades", campos: [
      campo("actividad_preferida", "Actividad preferida", { valor: "deporte; Coro", control: "multiple", descripcion: "Una o más, separadas por ;",
        opciones: [{ valor: "Deporte", etiqueta: "Deporte" }, { valor: "Arte", etiqueta: "Arte" }], seleccionadas: ["Deporte"], no_reconocidas: ["Coro"] }),
      campo("altura", "Altura", { obligatoria: false, valor: "ss", control: "numero", advertencias: ["Debe ser un número entero. Se cargará sin este dato."] }),
    ] },
    { grupo: "titular", titulo: "Datos personales y vínculo", campos: [campo("titular_cuil", "CUIL titular", { valor: "27353243816", control: "numero" })] },
  ],
  urls: { guardar: `${BASE}2/filas/1/editar/`, quitar: `${BASE}2/filas/1/quitar/`, detalle: `${BASE}2/` },
  messages: [], ...over,
});

function serve(endpoint: string, page: unknown) {
  webGet.mockImplementation((url: string) => (url === "web/session/" ? Promise.resolve({ data: readyContext, status: 200 })
    : url === endpoint ? Promise.resolve({ data: page, status: 200 }) : Promise.reject(new Error(url))));
}
function setup(path: string) {
  window.history.replaceState({}, "", path);
  return render(<App />);
}
const hidden = (form: Element, name: string) => form.querySelector<HTMLInputElement>(`input[type=hidden][name="${name}"]`)?.value;

beforeEach(() => {
  vi.clearAllMocks();
  setViewport(false);
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CDF carga masiva routes", () => {
  it("owns the four screens and leaves every POST and download native", () => {
    for (const [path, params] of [
      [BASE, { screen: "list" }],
      [`${BASE}7/`, { screen: "detail", id: "7" }],
      [`${BASE}7/filas/3/editar/`, { screen: "fila", id: "7", fila: "3" }],
      [`${BASE}7/ediciones/`, { screen: "ediciones", id: "7" }],
    ] as const) {
      expect(findRoute(path)?.route.name).toBe("cdf-carga-masiva");
      expect(findRoute(path)?.params).toEqual(params);
    }
    for (const path of [`${BASE}plantilla/`, `${BASE}subir/`, `${BASE}7/confirmar/`, `${BASE}7/eliminar/`, `${BASE}7/deshacer/`, `${BASE}7/renaper/`,
      `${BASE}7/errores/`, `${BASE}7/comprobante/`, `${BASE}7/archivo/`, `${BASE}7/filas/3/quitar/`, `${BASE}0/`]) {
      expect(findRoute(path)?.route.name).not.toBe("cdf-carga-masiva");
    }
  });

  it("guides the upload in three steps and only enables it with a valid .xlsx", async () => {
    serve("web/cdf/carga-masiva/", lista());
    setup(BASE);
    await screen.findByRole("heading", { name: "Carga masiva de preinscriptos" });
    expect(screen.getByRole("link", { name: /Descargar plantilla/ }).getAttribute("href")).toBe(`${BASE}plantilla/`);
    const form = document.querySelector(`form[action="${BASE}subir/"]`) as HTMLFormElement;
    expect(form.getAttribute("enctype")).toBe("multipart/form-data");
    expect(hidden(form, "csrfmiddlewaretoken")).toBe("synthetic-csrf-token");
    const subir = within(form).getByRole("button", { name: "Subir y validar" });
    expect(subir).toHaveProperty("disabled", true);
    const input = form.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "datos.csv")] } });
    expect(screen.getByRole("alert").textContent).toContain(".xlsx");
    expect(subir).toHaveProperty("disabled", true);
    fireEvent.change(input, { target: { files: [new File(["x"], "datos.xlsx")] } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(subir).toHaveProperty("disabled", false);
    expect(form.textContent).toContain("datos.xlsx");
  });

  it("shows the history with one main action per batch and the rest in a menu", async () => {
    serve("web/cdf/carga-masiva/", lista());
    setup(BASE);
    await screen.findByText("lote_2.xlsx");
    expect(Array.from(document.querySelectorAll("thead th")).map((th) => th.textContent)).toEqual(
      ["Archivo", "Estado", "Resultado de la validación", "Confirmación", "Acciones"]);
    const [pendiente, confirmado] = Array.from(document.querySelectorAll("tbody tr")) as HTMLElement[];
    expect(within(pendiente).getByRole("link", { name: "Revisar" }).getAttribute("href")).toBe(`${BASE}2/`);
    expect(within(pendiente).getByText("Sin confirmar")).toBeTruthy();
    expect(within(confirmado).getByRole("link", { name: "Ver lote" })).toBeTruthy();
    expect(within(pendiente).queryByRole("link", { name: /Archivo original/ })).toBeNull();
    fireEvent.click(within(pendiente).getByRole("button", { name: "Más" }));
    expect(within(pendiente).getByRole("link", { name: /Archivo original/ }).getAttribute("href")).toBe(`${BASE}2/archivo/`);
    fireEvent.click(within(pendiente).getByRole("button", { name: /Eliminar/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("¿Eliminar el lote «lote_2.xlsx»?");
    expect(dialog.querySelector("form")?.getAttribute("action")).toBe(`${BASE}2/eliminar/`);
  });

  it("shows an empty history state", async () => {
    serve("web/cdf/carga-masiva/", lista({ results: [], count: 0 }));
    setup(BASE);
    expect(await screen.findByText("Todavía no se subió ningún lote")).toBeTruthy();
  });

  it("turns the totals into filters and confirms with the summary", async () => {
    serve("web/cdf/carga-masiva/2/", detalle());
    setup(`${BASE}2/`);
    await screen.findByRole("heading", { name: "lote_2.xlsx" });
    const filtros = within(screen.getByRole("navigation", { name: "Filtrar filas por estado" })).getAllByRole("link");
    expect(filtros.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Todas3", "?"], ["Válidas1", "?estado=valida"], ["Con advertencias1", "?estado=advertencia"], ["Con error1", "?estado=error"],
    ]);
    expect(filtros[0].getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("note").textContent).toContain("1 fila tiene error");
    const filas = Array.from(document.querySelectorAll("tbody tr")) as HTMLElement[];
    expect(within(filas[0]).getByRole("link", { name: /Corregir/ }).getAttribute("href")).toBe(`${BASE}2/filas/1/editar/`);
    expect(within(filas[1]).getByRole("link", { name: /Editar/ })).toBeTruthy();
    expect(filas[0].querySelector(".is-error")?.textContent).toContain("El CUIL no está en el padrón");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar carga" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Preinscriptos a crear2");
    expect(dialog.textContent).toContain("Se rechaza 1 fila con error");
    const form = dialog.querySelector("form") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe(`${BASE}2/confirmar/`);
    expect(hidden(form, "csrfmiddlewaretoken")).toBe("synthetic-csrf-token");
  });

  it("explains why the batch cannot be confirmed yet and runs the RENAPER check", async () => {
    vi.spyOn(navigation, "assign").mockImplementation(() => undefined);
    (fetch as unknown as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ pendientes: 1, consultadas: 1, fallas: 0 }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ pendientes: 0, consultadas: 1, fallas: 0 }) });
    serve("web/cdf/carga-masiva/2/", detalle({ renaper_pendientes: 2, puede_confirmar: false, resumen: null,
      motivo_no_confirmar: "Falta terminar la verificación con RENAPER" }));
    setup(`${BASE}2/`);
    const confirmar = await screen.findByRole("button", { name: "Confirmar carga" });
    expect(confirmar).toHaveProperty("disabled", true);
    expect(screen.getByText("Falta terminar la verificación con RENAPER").id).toBe(confirmar.getAttribute("aria-describedby"));
    await waitFor(() => expect(navigation.assign).toHaveBeenCalledWith(`${BASE}2/`));
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}2/renaper/`);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-CSRFToken": "synthetic-csrf-token" });
  });

  it("stops the RENAPER check and offers a retry when it does not answer", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, json: async () => ({ pendientes: 2, consultadas: 2, fallas: 2 }) });
    serve("web/cdf/carga-masiva/2/", detalle({ renaper_pendientes: 2, puede_confirmar: false, resumen: null,
      motivo_no_confirmar: "Falta terminar la verificación con RENAPER" }));
    setup(`${BASE}2/`);
    expect(await screen.findByText("RENAPER no está respondiendo. Puede reintentar en unos minutos.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("offers the receipt and explains why a confirmed batch cannot be undone", async () => {
    serve("web/cdf/carga-masiva/1/", detalle({ ...lote(1, "confirmado"), puede_confirmar: false, resumen: null, puede_deshacer: false,
      motivo_no_deshacer: "Solo se puede deshacer el último lote cargado.",
      filas: [fila(1, "error", { resultado: { texto: "Rechazada", url: null }, urls: { editar: null, quitar: null } }),
        fila(2, "valida", { resultado: { texto: "Creado", url: "/centrodefamilia/beneficiarios/beneficiarios/9/" }, urls: { editar: null, quitar: null } })],
      urls: { ...loteUrls(1, false), list: BASE, errores: null, confirmar: null, deshacer: `${BASE}1/deshacer/`, renaper: null } }));
    setup(`${BASE}1/`);
    await screen.findByRole("heading", { name: "lote_1.xlsx" });
    expect(screen.getByRole("link", { name: /Descargar comprobante/ }).getAttribute("href")).toBe(`${BASE}1/comprobante/`);
    expect(screen.getByRole("button", { name: /Deshacer carga/ })).toHaveProperty("disabled", true);
    expect(screen.getByRole("note").textContent).toContain("Solo se puede deshacer el último lote cargado.");
    expect(screen.queryByRole("button", { name: "Confirmar carga" })).toBeNull();
    expect(screen.getByText("Rechazada", { selector: "span.cdf-pill" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Creado" }).getAttribute("href")).toBe("/centrodefamilia/beneficiarios/beneficiarios/9/");
  });

  it("edits a row with the fields to fix first, the rest folded and lists for fixed values", async () => {
    serve("web/cdf/carga-masiva/2/filas/1/", edicionFila());
    setup(`${BASE}2/filas/1/editar/`);
    await screen.findByRole("heading", { name: "Fila 2 · Perez, Ana" });
    const form = document.querySelector(`form[action="${BASE}2/filas/1/editar/"]`) as HTMLFormElement;
    expect(hidden(form, "csrfmiddlewaretoken")).toBe("synthetic-csrf-token");
    // Fields with problems come first (errors before warnings), each exactly once in the form.
    const corregir = screen.getByRole("region", { name: /Campos a corregir/ });
    expect(Array.from(corregir.querySelectorAll(".cdf-cm-campo label")).map((l) => l.textContent?.replace(" (obligatorio)", "")))
      .toEqual(["CUIL preinscripto *", "Altura"]);
    expect(within(corregir).getByText("1 error")).toBeTruthy();
    expect(within(corregir).getByText("1 advertencia")).toBeTruthy();
    expect(form.querySelectorAll('[name="cuil"]')).toHaveLength(1);
    const cuil = screen.getByLabelText(/CUIL preinscripto/) as HTMLInputElement;
    expect(cuil.getAttribute("aria-invalid")).toBe("true");
    expect(cuil.className).toContain("is-invalid");
    const altura = screen.getByLabelText(/Altura/) as HTMLInputElement;
    expect(altura.className).toContain("cdf-cm-warn");
    expect(altura.className).not.toContain("is-invalid");
    // The other sections start folded and still submit their fields.
    const [personales] = screen.getAllByRole("button", { name: /Datos personales/ });
    expect(personales.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(personales.getAttribute("aria-controls") as string)?.hidden).toBe(true);
    expect(personales.textContent).toContain("2 de 2 con dato");
    fireEvent.click(personales);
    expect(personales.getAttribute("aria-expanded")).toBe("true");
    const sexo = screen.getByLabelText(/Sexo preinscripto/) as HTMLSelectElement;
    expect(sexo.tagName).toBe("SELECT");
    expect(sexo.value).toBe("m");
    expect((screen.getByLabelText(/Fecha de nacimiento/) as HTMLInputElement).placeholder).toBe("dd/mm/aaaa");
    // Untouched, the multi-option cell keeps the stored text; after a change, the chosen options.
    expect(hidden(form, "actividad_preferida")).toBe("deporte; Coro");
    expect(form.textContent).toContain("No reconocido en el archivo: Coro");
    // Unsaved changes are counted and show the value of the file.
    expect(screen.getByRole("status").textContent).toBe("Sin cambios");
    fireEvent.change(cuil, { target: { value: "20111111112" } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1 cambio sin guardar"));
    expect(corregir.querySelector(".cdf-cm-original")?.textContent).toBe("Modificado. En el archivo: 20417583506");
    fireEvent.click(screen.getByRole("button", { name: /Educación y actividades/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Arte" }));
    expect(hidden(form, "actividad_preferida")).toBe("Deporte;Arte");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 cambios sin guardar"));
    const salir = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(salir);
    expect(salir.defaultPrevented).toBe(true);
    expect(screen.getByRole("link", { name: "Cancelar" }).getAttribute("href")).toBe(`${BASE}2/`);
    // «Guardar y seguir» is a second submit of the same native form.
    const seguir = screen.getByRole("button", { name: /Guardar y seguir con la próxima/ }) as HTMLButtonElement;
    expect([seguir.type, seguir.form]).toEqual(["submit", form]);
    expect(seguir.title).toBe("Quedan 2 otras filas con error");
    fireEvent.click(screen.getByRole("button", { name: /Quitar fila/ }));
    expect((await screen.findByRole("dialog")).querySelector("form")?.getAttribute("action")).toBe(`${BASE}2/filas/1/quitar/`);
  });

  it.each([
    [/Guardar y seguir con la próxima/, "1"],
    [/Guardar y revalidar/, null],
  ])("sends «siguiente» only from «Guardar y seguir» (%s)", async (boton, esperado) => {
    serve("web/cdf/carga-masiva/2/filas/1/", edicionFila());
    setup(`${BASE}2/filas/1/editar/`);
    await screen.findByRole("heading", { name: "Fila 2 · Perez, Ana" });
    const form = document.querySelector<HTMLFormElement>(`form[action="${BASE}2/filas/1/editar/"]`)!;
    form.addEventListener("submit", (e) => e.preventDefault());
    fireEvent.click(screen.getByRole("button", { name: boton }));
    // The clicked button is disabled while saving, so the browser would drop its own name/value.
    await waitFor(() => expect(screen.getByRole("button", { name: /Guardando/ })).toHaveProperty("disabled", true));
    expect(new FormData(form).get("siguiente")).toBe(esperado);
  });

  it("offers «Guardar y seguir» only when another row has errors", async () => {
    serve("web/cdf/carga-masiva/2/filas/1/", edicionFila({ otras_con_error: 0 }));
    setup(`${BASE}2/filas/1/editar/`);
    await screen.findByRole("heading", { name: "Fila 2 · Perez, Ana" });
    expect(screen.queryByRole("button", { name: /Guardar y seguir/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Guardar y revalidar/ }).className).toContain("cdf-btn--primary");
  });

  it("goes back to the batch when the row can no longer be edited", async () => {
    vi.spyOn(navigation, "assign").mockImplementation(() => undefined);
    serve("web/cdf/carga-masiva/2/filas/1/", { redirect: `${BASE}2/` });
    setup(`${BASE}2/filas/1/editar/`);
    await waitFor(() => expect(navigation.assign).toHaveBeenCalledWith(`${BASE}2/`));
  });

  it("lists the edit log with an empty state", async () => {
    serve("web/cdf/carga-masiva/2/ediciones/", { ...paginado, count: 1, id: 2, nombre_archivo: "lote_2.xlsx",
      results: [{ fecha: "03/12/2026 11:10:05", usuario: "ana", numero_fila: 2, columna: "Altura", valor_anterior: "ss", valor_nuevo: "120" }],
      urls: { detalle: `${BASE}2/` }, messages: [] });
    setup(`${BASE}2/ediciones/`);
    await screen.findByRole("heading", { name: "lote_2.xlsx", level: 1 });
    expect(Array.from(document.querySelectorAll("tbody td")).map((td) => td.textContent)).toEqual(
      ["03/12/2026 11:10:05", "ana", "2", "Altura", "ss", "120"]);
    cleanup();
    serve("web/cdf/carga-masiva/2/ediciones/", { ...paginado, count: 0, id: 2, nombre_archivo: "lote_2.xlsx", results: [], urls: { detalle: `${BASE}2/` }, messages: [] });
    setup(`${BASE}2/ediciones/`);
    expect(await screen.findByText("El lote no tiene ediciones")).toBeTruthy();
  });
});
