import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ComedoresSection, comedoresSectionValid, ProyectosConvenioSection, proyectosConvenioSectionValid, type ComedoresSection as Comedores, type ProyectosConvenioRow as Row, type ProyectosConvenioSection as ProyectosConvenio } from "./organizacionLegajoDatos";

afterEach(cleanup);

describe("Legajo Proyectos y Convenio section", () => {
  const convenioDatos = {
    number: "CV-1", date: "15/01/2026", months: 12, total: "$1.000",
    components: [{ label: "Componente alimentario", amount: "$850" }, { label: "Componente gastos generales", amount: "$0" }],
    imprevistos: "-",
  };
  const rowsBase = (): Row[] => [
    { project: { id: 1, code: "A-1", region: null, subzona: "-", territorials: [] }, convenio: null, summary: null, url: "/organizaciones/proyectos/1/convenio/" },
    { project: { id: 2, code: "B-2", region: "NOA", subzona: "Salta capital", territorials: ["Territ, Uno (pt.uno)", "otro.t"] }, convenio: convenioDatos,
      summary: { suma: "$850", total: "$1.000", diferencia: "$150", coincide: false }, url: "/organizaciones/proyectos/2/convenio/" },
    { project: { id: 3, code: "C-3", region: "NEA", subzona: "-", territorials: [] }, convenio: convenioDatos,
      summary: { suma: "$1.000", total: "$1.000", diferencia: "$0", coincide: true }, url: null },
  ];
  const seccion = (over: Partial<ProyectosConvenio> = {}): ProyectosConvenio => ({
    kind: "proyectos_convenio", title: "Proyectos y Convenio · Línea Secos", color: "secos", can_manage: true, edit_url: "/organizaciones/editar/8#abordaje-card",
    allows_convenio: true, is_tradicional: false, total: 3, rows: rowsBase(), legacy_region: null, territorials_sin_proyecto: [], ...over,
  });
  const fila = (code: string) => screen.getByLabelText(`Proyecto ${code}: ver datos de convenio`).closest("details") as HTMLElement;

  it("renders the title with its total, the column header and the summary of each project", () => {
    render(<ProyectosConvenioSection section={seccion()} />);
    expect(screen.getByRole("heading", { level: 5 }).textContent).toBe("Proyectos y Convenio · Línea Secos 3 Total");
    expect(screen.getByRole("link", { name: "Editar proyectos" }).getAttribute("href")).toBe("/organizaciones/editar/8#abordaje-card");
    const columnas = document.querySelector(".proyecto-columnas") as HTMLElement;
    expect(columnas.getAttribute("aria-hidden")).toBe("true");
    expect([...columnas.children].map((c) => c.textContent)).toEqual(["Código de Proyecto", "Región", "Subzona/Aglomerado", "Territoriales/Supervisores", "Convenio", ""]);
    const sinConvenio = fila("A-1");
    expect(sinConvenio.className).toBe("convenio-paquete proyecto-fila");
    expect(within(sinConvenio).getByText("Sin región").className).toContain("badge-pendiente");
    expect(within(sinConvenio).getByText("Sin territorial/supervisor").className).toContain("badge-pendiente");
    expect(within(sinConvenio).getByText("Sin cargar").className).toContain("badge-pendiente");
    const revisar = fila("B-2");
    expect(within(revisar).getByText("NOA")).toBeTruthy();
    expect(within(revisar).getByText("Salta capital")).toBeTruthy();
    expect(within(revisar).getByText("Territ, Uno (pt.uno)").className).toBe("badge-territorial");
    expect(within(revisar).getByText("Convenio CV-1 · revisar montos").className).toBe("badge-status por-vencer");
    expect(within(fila("C-3")).getByText("Convenio CV-1").className).toBe("badge-status vigente");
    expect(within(sinConvenio).getByLabelText("Proyecto A-1: ver datos de convenio").querySelector(".proyecto-flecha")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText(/Cada proyecto pertenece a una sola línea y tiene su región, subzona\/aglomerado, territoriales\/supervisores y convenio\. Tocá un proyecto para ver su convenio\./)).toBeTruthy();
  });

  it("shows the convenio body, the empty text and the edit button only when allowed", () => {
    render(<ProyectosConvenioSection section={seccion()} />);
    expect(within(fila("A-1")).getByText("El proyecto todavía no tiene convenio cargado.")).toBeTruthy();
    expect(within(fila("A-1")).getByRole("link", { name: "Cargar convenio", hidden: true }).getAttribute("href")).toBe("/organizaciones/proyectos/1/convenio/");
    expect(within(fila("B-2")).getByRole("link", { name: "Editar convenio", hidden: true }).getAttribute("href")).toBe("/organizaciones/proyectos/2/convenio/");
    expect(within(fila("B-2")).getByText("Componente alimentario")).toBeTruthy();
    expect(within(fila("B-2")).getByText("Suma: $850 · Monto total: $1.000 · Diferencia: $150.", { exact: false })).toBeTruthy();
    expect(within(fila("B-2")).getByText("Imprevistos no aplica: es solo para Línea Tradicional.")).toBeTruthy();
    expect(within(fila("C-3")).getByText("✔ La suma de componentes coincide con el monto total del convenio.")).toBeTruthy();
    expect(within(fila("C-3")).queryByRole("link", { hidden: true })).toBeNull();
  });

  it("without a line it says so and never offers the convenio", () => {
    render(<ProyectosConvenioSection section={seccion({ title: "Proyectos", color: "otro", allows_convenio: false, total: 1, rows: [{ ...rowsBase()[0], url: null }] })} />);
    expect(within(fila("A-1")).getByText("Sin línea").className).toBe("texto-vacio");
    expect(within(fila("A-1")).getByText("El convenio se carga cuando el proyecto tiene una línea de Abordaje Comunitario.")).toBeTruthy();
    expect(within(fila("A-1")).queryByRole("link", { hidden: true })).toBeNull();
  });

  it("shows the empty state with the previous region and the old territoriales", () => {
    render(<ProyectosConvenioSection section={seccion({ rows: [], total: 0, legacy_region: { region: "NOA", subzona: "-" }, territorials_sin_proyecto: ["Pérez, Ana (ana.t)", "solo.usuario"] })} />);
    expect(document.querySelector(".proyectos-tabla")).toBeNull();
    expect(screen.getByText(/No hay proyectos activos\./).textContent).toBe("No hay proyectos activos. Región anterior de la organización: NOA / -.");
    const aviso = screen.getByRole("note");
    expect(aviso.className).toBe("aviso-legajo mt-3 mb-0");
    expect(aviso.textContent).toContain("Territoriales/Supervisores anteriores sin proyecto: asignados a la organización antes de que fueran por proyecto. Asignalos a un proyecto o quitalos en Editar organización.");
    expect(within(aviso).getByText("Pérez, Ana (ana.t)").className).toBe("badge-territorial");
    expect(screen.queryByText("Datos de Región")).toBeNull();
  });

  it("has no edit link without management and validates the payload", () => {
    render(<ProyectosConvenioSection section={seccion({ can_manage: false, edit_url: null })} />);
    expect(screen.queryByRole("link", { name: "Editar proyectos" })).toBeNull();
    expect(proyectosConvenioSectionValid(seccion())).toBe(true);
    expect(proyectosConvenioSectionValid({ ...seccion(), rows: [{ project: { id: 1 } }] })).toBe(false);
    expect(proyectosConvenioSectionValid({ ...seccion(), legacy_region: { region: 1 } })).toBe(false);
    expect(proyectosConvenioSectionValid({ ...seccion(), allows_convenio: "si" })).toBe(false);
    expect(proyectosConvenioSectionValid({ ...seccion(), edit_url: "https://evil.example/" })).toBe(false);
    expect(proyectosConvenioSectionValid({ ...seccion(), kind: "proyectos" })).toBe(false);
  });
});

describe("Legajo comedores section", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: 1, name: "Comedor Uno", url: "/comedores/1", caritas: false, type: "Comedor", code: "COD-7", program: "Alimentar", province: "Prov", municipality: "Muni", locality: "Loc",
    address: "Mitre 120", referent: "Ana Pérez", validation: "ok", ...over,
  });
  const comedores = (over: Partial<Comedores> = {}): Comedores => ({
    kind: "comedores", title: "Comedores", color: "sin", show_code: true, show_program: true, total: 3,
    rows: [row(), row({ id: 2, name: "Dos", caritas: true, code: null, referent: null, validation: "no" }), row({ id: 3, name: "Tres", validation: "pending" })], ...over,
  } as Comedores);

  it("renders the table with the optional columns, badges and links", () => {
    render(<ComedoresSection section={comedores()} />);
    expect(screen.getByRole("heading", { level: 5 }).textContent).toBe("Comedores 3 Total");
    expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual(
      ["Nombre", "Tipo", "Código de Proyecto", "Programa", "Ubicación", "Dirección", "Referente", "¿Fue Validado?", "Acciones"]);
    expect(screen.getByRole("link", { name: "Comedor Uno" }).getAttribute("href")).toBe("/comedores/1");
    expect(screen.getAllByRole("link", { name: /Ver/ })).toHaveLength(3);
    expect(screen.getAllByText("COD-7")[0].className).toContain("bg-primary");
    expect(screen.getByText(/CARITAS/).className).toContain("badge-caritas");
    expect(screen.getAllByText("Muni / Loc", { selector: ".small-ubicacion-sub" })).toHaveLength(3);
    expect(screen.getByText(/^Validado$/).className).toContain("badge-ok");
    expect(screen.getByText(/No Validado/).className).toContain("badge-no");
    expect(screen.getByText(/Pendiente/).className).toContain("badge-pendiente");
  });

  it("drops the optional columns, shows the empty text and validates the payload", () => {
    const { unmount } = render(<ComedoresSection section={comedores({ show_code: false, show_program: false })} />);
    expect(screen.getAllByRole("columnheader")).toHaveLength(7);
    unmount();
    render(<ComedoresSection section={comedores({ rows: [], total: 0 })} />);
    expect(screen.getByText("No hay comedores asociados en este programa.")).toBeTruthy();
    expect(comedoresSectionValid(comedores())).toBe(true);
    expect(comedoresSectionValid({ ...comedores(), rows: [row({ validation: "x" })] })).toBe(false);
    expect(comedoresSectionValid({ ...comedores(), rows: [row({ url: "https://evil.example/" })] })).toBe(false);
  });
});
