import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import { accionesFila } from "../componentes/bandeja/accionesFila";

const obtenerSesion = vi.fn();
const listar = vi.fn();
const eliminar = vi.fn();
const recepcionar = vi.fn();
const conteos = vi.fn();
const exportar = vi.fn();
const descargarBlob = vi.hoisted(() => vi.fn());

vi.mock("@sisoc/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sisoc/api")>()),
  descargarBlob,
}));

vi.mock("../api", () => ({
  api: {
    sesion: { obtener: (...a: unknown[]) => obtenerSesion(...a) },
    expedientes: {
      listar: (...a: unknown[]) => listar(...a),
      conteos: (...a: unknown[]) => conteos(...a),
      exportar: (...a: unknown[]) => exportar(...a),
      eliminar: (...a: unknown[]) => eliminar(...a),
      recepcionar: (...a: unknown[]) => recepcionar(...a),
      confirmarEnvio: vi.fn(),
      descargarExcelMasivo: vi.fn(),
      tecnicos: vi.fn().mockResolvedValue([]),
      asignaciones: vi.fn().mockResolvedValue([]),
      asignarTecnico: vi.fn(),
    },
  },
}));

import { ExpedienteListPage } from "../pages/ExpedienteListPage";

const exp = (id: number, estado: string, extra: object = {}) => ({
  id,
  numero_expediente: `EX-${id}`,
  estado,
  provincia: "Corrientes",
  legajos_total: 26,
  fecha_creacion: "2026-10-07T10:00:00Z",
  ...extra,
});

const FILAS = [exp(290, "EN_ESPERA"), exp(291, "CONFIRMACION_DE_ENVIO", { tiene_novedad: true }), exp(292, "ASIGNADO")];

function montar(rol: "provincia" | "coordinacion" | "tecnico") {
  obtenerSesion.mockResolvedValue({ id: 1, nombre: "Ana", rol: rol, provincia: null, accesos: {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DsThemeProvider>
          <SnackbarProvider>
            <ExpedienteListPage />
          </SnackbarProvider>
        </DsThemeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const fila = async (id: number) => {
  const accion = await screen.findByRole("button", { name: `Ver expediente ${id}` });
  return accion.closest("tr") as HTMLElement;
};

beforeEach(() => {
  conteos.mockResolvedValue({
    total: 3,
    por_estado: { CONFIRMACION_DE_ENVIO: 1, ASIGNADO: 1 },
  });
  exportar.mockResolvedValue(new Blob(["x"]));
  listar.mockImplementation(async (p?: { estado?: string }) => {
    const results = p?.estado ? FILAS.filter((f) => f.estado === p.estado) : FILAS;
    return { count: results.length, next: null, previous: null, results };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("bandeja de expedientes", () => {
  it("muestra novedades solo en los expedientes que las tienen", async () => {
    montar("coordinacion");
    expect(within(await fila(291)).getByText("Novedad")).toBeInTheDocument();
    expect(within(await fila(290)).queryByText("Novedad")).not.toBeInTheDocument();
  });

  it("los chips salen de UNA consulta de conteos, sin pedir una lista por estado", async () => {
    montar("coordinacion");
    expect(await screen.findByRole("button", { name: "Asignado · 1" })).toBeInTheDocument();
    expect(conteos).toHaveBeenCalledTimes(1);
    expect(conteos).toHaveBeenCalledWith({ numero_expediente: undefined, id: undefined });
    // Solo la lista de la página: ninguna lista extra por cada estado del chip.
    expect(listar.mock.calls.every(([p]) => p?.estado === undefined)).toBe(true);
  });

  it("el filtro por defecto es ID y se manda como número", async () => {
    montar("provincia");
    await fila(290);
    const campo = screen.getByRole("textbox", { name: "ID" });
    fireEvent.change(campo, { target: { value: "294" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    await waitFor(() => expect(listar).toHaveBeenCalledWith(expect.objectContaining({ id: 294, page: 1 })));
  });

  it("un ID que no es número no se aplica y avisa", async () => {
    montar("provincia");
    await fila(290);
    const campo = screen.getByRole("textbox", { name: "ID" });
    fireEvent.change(campo, { target: { value: "abc" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(await screen.findByText("El ID tiene que ser un número, por ejemplo 294.")).toBeInTheDocument();
    expect(listar.mock.calls.every(([p]) => p?.id === undefined)).toBe(true);
  });

  it("muestra Equipo técnico y el resumen de subsanación bajo el estado", async () => {
    listar.mockResolvedValue({
      count: 3,
      next: null,
      previous: null,
      results: [
        exp(290, "ASIGNADO", { equipo_tecnico: ["Laura Méndez"], legajos_a_subsanar: 2, legajos_subsanados: 0 }),
        exp(291, "ASIGNADO", {
          equipo_tecnico: ["Diego Fernández", "Ana Paz"],
          legajos_a_subsanar: 1,
          legajos_subsanados: 3,
        }),
        exp(292, "ASIGNADO", { equipo_tecnico: [], legajos_a_subsanar: 0, legajos_subsanados: 1 }),
      ],
    });
    montar("coordinacion");
    expect(await screen.findByRole("columnheader", { name: "Equipo técnico" })).toBeInTheDocument();
    const a = within(await fila(290));
    expect(a.getByText("Laura Méndez")).toBeInTheDocument();
    expect(a.getByText("2 a subsanar")).toBeInTheDocument();
    const b = within(await fila(291));
    expect(b.getByText("Diego Fernández y 1 más")).toBeInTheDocument();
    expect(b.getByText("1 a subsanar · 3 subsanados")).toBeInTheDocument();
    const c = within(await fila(292));
    expect(c.getByText("—", { selector: "td *, td" })).toBeInTheDocument();
    expect(c.getByText("1 subsanado")).toBeInTheDocument();
  });

  it("Exportar búsqueda baja el Excel con los filtros vigentes", async () => {
    montar("coordinacion");
    await fila(290);
    fireEvent.click(await screen.findByRole("button", { name: /^Asignado/ }));
    await waitFor(() => expect(listar).toHaveBeenCalledWith(expect.objectContaining({ estado: "ASIGNADO" })));
    fireEvent.click(screen.getByRole("button", { name: "Exportar búsqueda" }));
    await waitFor(() => expect(descargarBlob).toHaveBeenCalledWith(expect.any(Blob), "expedientes.xlsx"));
    expect(exportar).toHaveBeenCalledWith({ estado: "ASIGNADO", numero_expediente: undefined, id: undefined });
  });

  it("si Exportar búsqueda falla, avisa con un mensaje de error", async () => {
    exportar.mockRejectedValue(new Error("boom"));
    montar("provincia");
    await fila(290);
    fireEvent.click(screen.getByRole("button", { name: "Exportar búsqueda" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(descargarBlob).not.toHaveBeenCalled();
  });

  it.each([
    ["provincia", "Mis expedientes"],
    ["coordinacion", "Bandeja de Subsecretaría"],
    ["tecnico", "Mis expedientes asignados"],
  ] as const)("el titulo depende del rol: %s", async (rol, titulo) => {
    montar(rol);
    expect(await screen.findByRole("heading", { level: 1, name: titulo })).toBeInTheDocument();
  });

  it("Nuevo expediente solo lo ve Provincia", async () => {
    const { unmount } = montar("provincia");
    expect(await screen.findByRole("link", { name: "Nuevo expediente" })).toHaveAttribute(
      "href",
      "/expedientes/nuevo",
    );
    unmount();
    montar("coordinacion");
    await screen.findByRole("heading", { level: 1, name: "Bandeja de Subsecretaría" });
    expect(screen.queryByRole("link", { name: "Nuevo expediente" })).not.toBeInTheDocument();
  });

  it("acciones por rol y estado: Eliminar solo Coordinacion, Recepcionar solo en Confirmacion de envio", async () => {
    montar("coordinacion");
    const enEspera = within(await fila(290));
    const confirmacion = within(await fila(291));
    expect(enEspera.getByRole("button", { name: "Eliminar expediente 290" })).toBeInTheDocument();
    expect(enEspera.queryByRole("button", { name: /Recepcionar/ })).not.toBeInTheDocument();
    expect(confirmacion.getByRole("button", { name: "Recepcionar expediente 291" })).toBeInTheDocument();
    expect(
      within(await fila(292)).getByRole("button", { name: "Asignar equipo técnico al expediente 292" }),
    ).toBeInTheDocument();
  });

  it("Provincia no elimina ni recepciona; edita y confirma en En espera", async () => {
    montar("provincia");
    const enEspera = within(await fila(290));
    expect(enEspera.queryByRole("button", { name: /Eliminar/ })).not.toBeInTheDocument();
    expect(enEspera.getByRole("button", { name: "Editar expediente 290" })).toBeInTheDocument();
    expect(enEspera.getByRole("button", { name: "Confirmar envío del expediente 290" })).toBeInTheDocument();
    expect(within(await fila(291)).queryByRole("button", { name: /Recepcionar/ })).not.toBeInTheDocument();
  });

  it("toda fila tiene Ver, el Excel original solo para Coordinacion, y nunca mas de cuatro acciones", async () => {
    montar("coordinacion");
    const f = within(await fila(292));
    expect(f.getByRole("button", { name: "Ver expediente 292" })).toBeInTheDocument();
    expect(f.getByRole("button", { name: "Descargar Excel original del expediente 292" })).toBeInTheDocument();
    // El servidor entrega el Excel original solo a Coordinacion: no se dibuja a otros roles.
    cleanup();
    montar("provincia");
    const p = within(await fila(290));
    expect(p.getByRole("button", { name: "Ver expediente 290" })).toBeInTheDocument();
    expect(p.queryByRole("button", { name: /Descargar Excel original/ })).not.toBeInTheDocument();
    for (const rol of ["provincia", "coordinacion", "tecnico"] as const) {
      for (const estado of ["EN_ESPERA", "CONFIRMACION_DE_ENVIO", "RECEPCIONADO", "ASIGNADO", "CRUCE_FINALIZADO"]) {
        expect(accionesFila(rol, estado).length).toBeLessThanOrEqual(2);
      }
    }
  });

  it("la bandeja sigue el orden de Figma: Volver, filtros, conteo y tabla con ID y número como texto", async () => {
    montar("coordinacion");
    await fila(290);
    expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "NÚMERO DE EXPEDIENTE" })).toBeInTheDocument();
    expect(screen.getByText("3 expedientes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Limpiar filtros" })).toBeInTheDocument();
    // ID y número son texto; se navega con la acción Ver.
    expect(screen.queryByRole("link", { name: "290" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "EX-290" })).not.toBeInTheDocument();
  });

  it("el conteo usa el singular con un solo resultado", async () => {
    listar.mockResolvedValue({ count: 1, next: null, previous: null, results: [FILAS[0]] });
    montar("coordinacion");
    expect(await screen.findByText("1 expediente")).toBeInTheDocument();
  });

  it("Nuevo expediente va en la fila del conteo, no en el encabezado", async () => {
    montar("provincia");
    const boton = await screen.findByRole("link", { name: "Nuevo expediente" });
    expect(boton.closest("header")).toBeNull();
    expect(boton.parentElement).toHaveTextContent("3 expedientes");
  });

  it("solo Coordinacion tiene chips rapidos; Provincia y Equipo tecnico no", async () => {
    montar("provincia");
    await fila(290);
    expect(screen.queryByRole("group", { name: "Filtro rápido por estado" })).not.toBeInTheDocument();
    cleanup();
    montar("tecnico");
    await fila(290);
    expect(screen.queryByRole("group", { name: "Filtro rápido por estado" })).not.toBeInTheDocument();
    cleanup();
    montar("coordinacion");
    await fila(290);
    const chips = within(screen.getByRole("group", { name: "Filtro rápido por estado" }));
    await waitFor(() =>
      expect(chips.getAllByRole("button").map((b) => b.textContent)).toEqual([
        "Todos",
        "Confirmación de envío · 1",
        "Recepcionado · 0",
        "Asignado · 1",
      ]),
    );
  });

  it("un chip rapido aplica el filtro Estado y queda en la barra", async () => {
    montar("coordinacion");
    await fila(290);
    fireEvent.click(await screen.findByRole("button", { name: /^Asignado/ }));
    await waitFor(() =>
      expect(listar).toHaveBeenCalledWith(expect.objectContaining({ estado: "ASIGNADO", page: 1 })),
    );
    const aplicados = await screen.findByRole("group", { name: "Filtros aplicados" });
    expect(within(aplicados).getByText(/Asignado/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Asignado/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("los chips muestran la cantidad de cada estado", async () => {
    montar("coordinacion");
    expect(await screen.findByRole("button", { name: "Todos" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Asignado · 1" })).toBeInTheDocument();
  });

  it("Eliminar: el dialogo explica el efecto y despues avisa", async () => {
    eliminar.mockResolvedValue({});
    montar("coordinacion");
    fireEvent.click(
      within(await fila(290)).getByRole("button", { name: "Eliminar expediente 290" }),
    );
    const dialogo = await screen.findByRole("dialog", { name: "¿Eliminar el expediente 290?" });
    expect(dialogo).toHaveTextContent(
      "En espera · Corrientes · creado el 07/10/2026. Sus 26 legajos no se borran: solo se desvinculan del expediente. Esta acción no se puede deshacer.",
    );
    fireEvent.click(within(dialogo).getByRole("button", { name: "Eliminar expediente" }));
    expect(await screen.findByText("Expediente 290 eliminado")).toBeInTheDocument();
    expect(eliminar).toHaveBeenCalledWith(290);
  });

  it("Recepcionar llama a la API y avisa", async () => {
    recepcionar.mockResolvedValue({});
    montar("coordinacion");
    fireEvent.click(
      within(await fila(291)).getByRole("button", { name: "Recepcionar expediente 291" }),
    );
    expect(await screen.findByText("Expediente 291 recepcionado")).toBeInTheDocument();
    expect(recepcionar).toHaveBeenCalledWith(291);
  });

  it("muestra el error de la lista con Reintentar", async () => {
    listar.mockRejectedValue(new Error("falla"));
    montar("coordinacion");
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("sin resultados muestra el estado vacio", async () => {
    listar.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
    montar("coordinacion");
    expect(await screen.findByText("No hay expedientes que coincidan con el filtro.")).toBeInTheDocument();
  });
});
