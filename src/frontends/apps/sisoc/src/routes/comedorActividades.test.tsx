import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../App";
import { findRoute } from "./index";
import { actividadesNavigation, dataValid } from "./comedorActividades";
import { readyContext, setViewport } from "./testFixtures";

const { webGet, webPost } = vi.hoisted(() => ({ webGet: vi.fn(), webPost: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: webPost })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const API = "web/comedores/actividades-espacio/comedor/";
const comedor = { id: 3, nombre: "Comedor Sintético", url: "/comedores/3" };
const blankGroup = { key: "0", dias: [] as string[], hora_inicio: "", hora_fin: "", errors: {} as Record<string, string> };
const data = (over: Record<string, unknown> = {}) => ({
  comedor, edit_mode: false,
  fields: {
    categoria: { label: "Categoría", required: true, value: "", errors: [], options: [{ value: "", label: "Seleccionar" }, { value: "Cocina", label: "Cocina" }, { value: "Deporte", label: "Deporte" }] },
    catalogo_actividad: { label: "Actividad", required: true, value: "", errors: [] },
    nombre_fantasia: { label: "Nombre de fantasía", required: false, value: "", errors: [], max_length: 150 },
    cantidad_personas: { label: "Número de personas", required: true, value: "", errors: [], min: "0" },
    vigencia_actividad_meses: { label: "Vigencia en meses", required: true, value: "", errors: [], min: "0" },
    responsable_actividad: { label: "Responsable", required: false, value: "", errors: [], max_length: 255 },
  },
  non_field_errors: [],
  activity_options: [{ id: 11, categoria: "Cocina", actividad: "Taller de cocina" }, { id: 12, categoria: "Cocina", actividad: "Panadería" }, { id: 21, categoria: "Deporte", actividad: "Futbol" }],
  days: [{ id: 1, nombre: "Lunes" }, { id: 2, nombre: "Martes" }],
  schedule_groups: [blankGroup], messages: [], urls: { comedor: "/comedores/3", volver: "/comedores/3#legajo-actividades-pnud" }, ...over,
});

function serve(body: unknown) {
  webGet.mockImplementation((url: string) => Promise.resolve(url === "web/session/" ? { data: readyContext, status: 200 } : { data: body, status: 200 }));
}
function setup(url: string) {
  window.history.replaceState({}, "", url);
  return render(<App />);
}
const el = (id: string) => document.getElementById(id) as HTMLInputElement;
const posted = () => Array.from((webPost.mock.calls[0][1] as URLSearchParams).entries());

beforeEach(() => {
  vi.clearAllMocks();
  document.title = "SISOC";
  document.body.className = "layout-fixed sidebar-expand-lg sidebar-mini bg-body-tertiary dark-mode";
  setViewport(false);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Comedor activities", () => {
  it("owns the two native URLs (trailing slash) and validates its payload", () => {
    for (const path of ["/comedores/3/actividades/crear/", "/comedores/3/actividades/8/editar/"]) {
      expect(findRoute(path)?.route.name, path).toBe("comedores-actividades");
    }
    expect(findRoute("/comedores/3/actividades/crear")?.route.name).not.toBe("comedores-actividades");
    expect(dataValid(data())).toBe(true);
    expect(dataValid(data({ schedule_groups: [] }))).toBe(false);
    expect(dataValid(data({ schedule_groups: [{ ...blankGroup, key: "bad key!" }] }))).toBe(false);
    expect(dataValid(data({ schedule_groups: [{ ...blankGroup, dias: [1] }] }))).toBe(false);
    expect(dataValid(data({ fields: { ...data().fields, nombre_fantasia: undefined } }))).toBe(false);
    expect(dataValid(data({ fields: { ...data().fields, cantidad_personas: { label: "x", required: false, value: "", errors: [] } } }))).toBe(false);
    expect(dataValid(data({ urls: { comedor: "/c", volver: "https://x.example" } }))).toBe(false);
    expect(dataValid(data({ days: [{ id: "x", nombre: "Lunes" }] }))).toBe(false);
  });

  it("renders the create page like the template: single heading, sections, fields and one empty schedule group", async () => {
    serve(data());
    setup("/comedores/3/actividades/crear/");
    expect(await screen.findByText("Agregar actividad del espacio")).toBeTruthy();
    expect(screen.getAllByText("Agregar actividad del espacio")).toHaveLength(1);
    expect(webGet).toHaveBeenCalledWith(`${API}3/crear/`, expect.anything());
    await waitFor(() => expect(document.title).toBe("SISOC - Agregar actividad"));
    expect(Array.from(document.querySelectorAll(".breadcrumb-item")).map((li) => li.textContent)).toEqual(["Comedor", "Agregar actividad"]);
    expect(document.querySelector(".card")).toBeNull();
    expect(Array.from(document.querySelectorAll("link[rel=stylesheet]")).map((l) => l.getAttribute("href"))).toEqual(expect.arrayContaining([
      "/static/custom/css/comedorFormModerno.css", "/static/custom/css/convenioPnud.css", "/static/custom/css/actividadEspacioPwa.css"]));
    expect(document.querySelector(".row.comedor-form.actividad-form .col-12 form.w-100")).toBeTruthy();
    expect(Array.from(document.querySelectorAll(".section-title")).map((h) => h.textContent)).toEqual(["Datos de la actividad", "Días y horarios"]);
    expect(screen.getByText("Actividad del catálogo, vigencia y responsable")).toBeTruthy();
    expect(screen.getByText("Marcá los días que comparten el mismo horario")).toBeTruthy();
    expect(screen.getByText("Espacio comunitario").nextElementSibling?.textContent).toBe("Comedor Sintético");
    expect(document.querySelector('label[for="id_categoria"]')?.textContent).toBe("Categoría*");
    expect(document.querySelector('label[for="id_catalogo_actividad"]')?.textContent).toBe("Actividad*");
    expect(document.querySelector('label[for="id_nombre_fantasia"]')?.textContent).toBe("Nombre de fantasía");
    expect(el("id_nombre_fantasia").maxLength).toBe(150);
    expect(document.querySelector('label[for="id_cantidad_personas"]')?.textContent).toBe("Número de personas*");
    expect(document.querySelector('label[for="id_vigencia_actividad_meses"]')?.textContent).toBe("Vigencia en meses*");
    expect(["categoria", "catalogo_actividad", "nombre_fantasia", "cantidad_personas", "vigencia_actividad_meses", "responsable_actividad"].map((f) => el(`id_${f}`).required)).toEqual([true, true, false, true, true, false]);
    expect(el("id_cantidad_personas").min).toBe("0");
    expect(el("id_cantidad_personas").step).toBe("1");
    expect(el("id_cantidad_personas").closest(".convenio-campo--cantidad")).toBeTruthy();
    expect(el("id_catalogo_actividad").closest(".convenio-campo")).toBeTruthy();
    expect(el("id_catalogo_actividad").disabled).toBe(true);
    expect(document.querySelector(".horario-ayuda")?.textContent).toContain('Para un día con otro horario, usá "Nuevo horario".');
    expect(document.querySelectorAll(".schedule-row")).toHaveLength(1);
    expect(Array.from(document.querySelectorAll(".dia-chip")).map((l) => l.textContent)).toEqual(["Lunes", "Martes"]);
    expect(el("dia-0-1").name).toBe("schedule_dias_0");
    expect(document.querySelector('label.dia-chip[for="dia-0-1"]')).toBeTruthy();
    expect(document.querySelector('label[for="hora-inicio-0"]')?.textContent).toBe("Hora inicio");
    expect(document.querySelector('label[for="hora-fin-0"]')?.textContent).toBe("Hora fin");
    expect((document.querySelector(".remove-schedule-row") as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector(".remove-schedule-row")?.textContent).toContain("Quitar horario");
    expect(document.querySelector(".sticky-actions a.btn-secondary")?.getAttribute("href")).toBe("/comedores/3#legajo-actividades-pnud");
    expect(screen.getByRole("button", { name: /Guardar actividad/ }).className).toContain("btn-success");
  });

  it("collapses and expands the sections with click, Enter and Space", async () => {
    serve(data());
    setup("/comedores/3/actividades/crear/");
    await screen.findByText("Agregar actividad del espacio");
    const header = document.querySelector('[aria-controls="section-actividad"]') as HTMLElement;
    const body = el("section-actividad");
    expect(header.getAttribute("role")).toBe("button");
    expect(header.tabIndex).toBe(0);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(body.className).toBe("section-body collapse show");
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(header.className).toContain("collapsed");
    expect(body.className).toBe("section-body collapse");
    fireEvent.keyDown(header, { key: "Enter" });
    expect(body.className).toBe("section-body collapse show");
    fireEvent.keyDown(header, { key: " " });
    expect(body.className).toBe("section-body collapse");
    fireEvent.keyDown(header, { key: "a" });
    expect(body.className).toBe("section-body collapse");
    expect(el("section-horarios").className).toBe("section-body collapse show");
  });

  it("filters the activities by category like the template script and clears the choice on change", async () => {
    serve(data());
    setup("/comedores/3/actividades/crear/");
    await screen.findByText("Agregar actividad del espacio");
    fireEvent.change(el("id_categoria"), { target: { value: "Cocina" } });
    expect(el("id_catalogo_actividad").disabled).toBe(false);
    expect(Array.from(el("id_catalogo_actividad").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["Seleccionar", "Taller de cocina", "Panadería"]);
    fireEvent.change(el("id_catalogo_actividad"), { target: { value: "12" } });
    expect(el("id_catalogo_actividad").value).toBe("12");
    fireEvent.change(el("id_categoria"), { target: { value: "Deporte" } });
    expect(el("id_catalogo_actividad").value).toBe("");
    expect(Array.from(el("id_catalogo_actividad").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["Seleccionar", "Futbol"]);
    fireEvent.change(el("id_categoria"), { target: { value: "" } });
    expect(el("id_catalogo_actividad").disabled).toBe(true);
  });

  it("adds and removes schedule groups with unique keys, keeping at least one", async () => {
    serve(data({ schedule_groups: [{ ...blankGroup, key: "n1" }] }));
    setup("/comedores/3/actividades/crear/");
    await screen.findByText("Agregar actividad del espacio");
    fireEvent.click(screen.getByRole("button", { name: /Nuevo horario/ }));
    fireEvent.click(screen.getByRole("button", { name: /Nuevo horario/ }));
    expect(document.querySelectorAll(".schedule-row")).toHaveLength(3);
    // "n1" is taken by the server group: the new ones skip it.
    expect(Array.from(document.querySelectorAll<HTMLInputElement>('input[name^="schedule_dias_"][value="1"]')).map((i) => i.name)).toEqual(["schedule_dias_n1", "schedule_dias_n2", "schedule_dias_n3"]);
    await waitFor(() => expect(document.activeElement).toBe(el("dia-n3-1")));
    expect(Array.from(document.querySelectorAll<HTMLButtonElement>(".remove-schedule-row")).every((b) => !b.disabled)).toBe(true);
    fireEvent.change(el("hora-inicio-n2"), { target: { value: "10:00" } });
    fireEvent.click(document.querySelectorAll<HTMLButtonElement>(".remove-schedule-row")[0]);
    expect(document.querySelectorAll(".schedule-row")).toHaveLength(2);
    expect(el("hora-inicio-n2").value).toBe("10:00");
    fireEvent.click(document.querySelectorAll<HTMLButtonElement>(".remove-schedule-row")[0]);
    expect(document.querySelectorAll(".schedule-row")).toHaveLength(1);
    expect((document.querySelector(".remove-schedule-row") as HTMLButtonElement).disabled).toBe(true);
  });

  it("posts the grouped schedule fields once (two groups, cleared nombre de fantasía) and follows the redirect", async () => {
    serve(data({ fields: { ...data().fields, nombre_fantasia: { label: "Nombre de fantasía", required: false, value: "Los Pibes", errors: [], max_length: 150 } } }));
    const assign = vi.spyOn(actividadesNavigation, "assign").mockImplementation(() => undefined);
    webPost.mockResolvedValue({ data: { ok: true, redirect: "/comedores/3#legajo-actividades-pnud" }, status: 200 });
    setup("/comedores/3/actividades/crear/");
    await screen.findByText("Agregar actividad del espacio");
    fireEvent.change(el("id_categoria"), { target: { value: "Cocina" } });
    fireEvent.change(el("id_catalogo_actividad"), { target: { value: "11" } });
    fireEvent.change(el("id_nombre_fantasia"), { target: { value: "" } });
    fireEvent.change(el("id_cantidad_personas"), { target: { value: "25" } });
    fireEvent.change(el("id_vigencia_actividad_meses"), { target: { value: "6" } });
    fireEvent.change(el("id_responsable_actividad"), { target: { value: "Luis" } });
    fireEvent.click(screen.getByRole("button", { name: /Nuevo horario/ }));
    // Group "0": both days; group "n1": Martes only. Checked in reverse order to prove the day order.
    fireEvent.click(el("dia-0-2")); fireEvent.click(el("dia-0-1")); fireEvent.click(el("dia-n1-2"));
    fireEvent.change(el("hora-inicio-0"), { target: { value: "09:00" } }); fireEvent.change(el("hora-fin-0"), { target: { value: "10:00" } });
    fireEvent.change(el("hora-inicio-n1"), { target: { value: "14:00" } }); fireEvent.change(el("hora-fin-n1"), { target: { value: "15:30" } });
    const guardar = screen.getByRole("button", { name: /Guardar actividad/ });
    fireEvent.click(guardar);
    fireEvent.click(guardar);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/comedores/3#legajo-actividades-pnud"));
    expect(webPost).toHaveBeenCalledTimes(1);
    expect(webPost.mock.calls[0][0]).toBe(`${API}3/crear/`);
    expect(posted()).toEqual([
      ["categoria", "Cocina"], ["catalogo_actividad", "11"], ["nombre_fantasia", ""], ["cantidad_personas", "25"], ["vigencia_actividad_meses", "6"],
      ["schedule_grupo", "0"], ["schedule_dias_0", "1"], ["schedule_dias_0", "2"], ["schedule_grupo", "n1"], ["schedule_dias_n1", "2"],
      ["schedule_hora_inicio", "09:00"], ["schedule_hora_inicio", "14:00"], ["schedule_hora_fin", "10:00"], ["schedule_hora_fin", "15:30"], ["responsable_actividad", "Luis"],
    ]);
    expect(posted().some(([k]) => k === "schedule_dia_actividad")).toBe(false);
  });

  it("shows field, row and form errors plus the messages after a rejected POST and never navigates", async () => {
    serve(data());
    const assign = vi.spyOn(actividadesNavigation, "assign").mockImplementation(() => undefined);
    const rejected = data({
      fields: { ...data().fields, catalogo_actividad: { label: "Actividad", required: true, value: "", errors: ["Este campo es requerido."] }, responsable_actividad: { label: "Responsable", required: false, value: "Luis", errors: [], max_length: 255 } },
      non_field_errors: ["Completa todos los dias y horarios con formato HH:MM."],
      schedule_groups: [{ key: "0", dias: ["1"], hora_inicio: "xx", hora_fin: "11:00", errors: { hora_inicio: "Hora inicio debe tener formato HH:MM.", dias: "Selecciona al menos un día." } }],
      messages: [{ message: "Revise el formulario.", tags: "warning" }],
    });
    webPost.mockResolvedValueOnce({ data: rejected, status: 400 });
    setup("/comedores/3/actividades/crear/");
    await screen.findByText("Agregar actividad del espacio");
    fireEvent.click(screen.getByRole("button", { name: /Guardar actividad/ }));
    expect(await screen.findByText("Completa todos los dias y horarios con formato HH:MM.")).toBeTruthy();
    expect(document.querySelector(".alert-danger ul.errorlist.nonfield li")?.textContent).toBe("Completa todos los dias y horarios con formato HH:MM.");
    expect(screen.getByText("Este campo es requerido.")).toBeTruthy();
    expect(el("id_catalogo_actividad").className).toContain("is-invalid");
    expect(el("id_catalogo_actividad").getAttribute("aria-describedby")).toBe("id_catalogo_actividad_error");
    expect(Array.from(document.querySelectorAll(".schedule-row .invalid-feedback.d-block")).map((e) => e.textContent)).toEqual(["Selecciona al menos un día.", "Hora inicio debe tener formato HH:MM."]);
    expect(el("dia-0-1").checked).toBe(true);
    expect(el("id_responsable_actividad").value).toBe("Luis");
    expect(screen.getAllByText("Revise el formulario.")).toHaveLength(2);
    expect(assign).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: /Guardar actividad/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("renders the edit page with the stored row and the category-bound activity, and posts to the edit endpoint", async () => {
    serve(data({
      edit_mode: true,
      fields: {
        ...data().fields,
        categoria: { ...data().fields.categoria, value: "Cocina" },
        catalogo_actividad: { label: "Actividad", required: true, value: "12", errors: [] },
        vigencia_actividad_meses: { label: "Vigencia en meses", required: true, value: "3", errors: [], min: "0" },
        nombre_fantasia: { label: "Nombre de fantasía", required: false, value: "Los Pibes", errors: [], max_length: 150 },
        cantidad_personas: { label: "Número de personas", required: true, value: "25", errors: [], min: "0" },
      },
      schedule_groups: [{ key: "0", dias: ["2"], hora_inicio: "08:30", hora_fin: "10:00", errors: {} }],
    }));
    const assign = vi.spyOn(actividadesNavigation, "assign").mockImplementation(() => undefined);
    webPost.mockResolvedValue({ data: { ok: true, redirect: "/comedores/3#legajo-actividades-pnud" }, status: 200 });
    setup("/comedores/3/actividades/8/editar/");
    expect(await screen.findByText("Editar actividad del espacio")).toBeTruthy();
    expect(webGet).toHaveBeenCalledWith(`${API}3/8/editar/`, expect.anything());
    await waitFor(() => expect(document.title).toBe("SISOC - Editar actividad"));
    expect(el("id_catalogo_actividad").value).toBe("12");
    expect(el("id_vigencia_actividad_meses").value).toBe("3");
    expect(el("id_nombre_fantasia").value).toBe("Los Pibes");
    expect(el("id_cantidad_personas").value).toBe("25");
    expect(el("dia-0-1").checked).toBe(false);
    expect(el("dia-0-2").checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Actualizar actividad/ }));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(webPost.mock.calls[0][0]).toBe(`${API}3/8/editar/`);
    expect(posted().filter(([k]) => k === "schedule_hora_inicio")).toEqual([["schedule_hora_inicio", "08:30"]]);
    expect(posted().filter(([k]) => k === "schedule_dias_0")).toEqual([["schedule_dias_0", "2"]]);
    expect(posted().slice(0, 4)).toEqual([["categoria", "Cocina"], ["catalogo_actividad", "12"], ["nombre_fantasia", "Los Pibes"], ["cantidad_personas", "25"]]);
  });

  it("drops a server-rendered activity that does not belong to the category, like the script", async () => {
    serve(data({ fields: { ...data().fields, categoria: { ...data().fields.categoria, value: "Deporte" }, catalogo_actividad: { label: "Actividad", required: true, value: "11", errors: [] } } }));
    setup("/comedores/3/actividades/crear/");
    await screen.findByText("Agregar actividad del espacio");
    expect(el("id_catalogo_actividad").value).toBe("");
  });

  it("reports a forbidden post and does not retry", async () => {
    serve(data());
    webPost.mockResolvedValueOnce({ data: { detail: "Usted no tiene permiso para realizar esta acción." }, status: 403 });
    setup("/comedores/3/actividades/crear/");
    await screen.findByText("Agregar actividad del espacio");
    fireEvent.click(screen.getByRole("button", { name: /Guardar actividad/ }));
    expect(await screen.findByText("Usted no tiene permiso para realizar esta acción.")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Guardar actividad/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(webPost).toHaveBeenCalledTimes(1);
  });
});
