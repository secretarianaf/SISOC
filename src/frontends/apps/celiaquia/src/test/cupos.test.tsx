import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";

const legajo = (id: number, ciudadano: string, activo: boolean) => ({
  id,
  expediente_id: 50,
  ciudadano_id: id,
  ciudadano,
  documento: `2000000${id}`,
  estado: "ACTIVO",
  revision_tecnico: "APROBADO",
  resultado_sintys: "MATCH",
  estado_cupo: "DENTRO",
  es_titular_activo: activo,
});

const api = vi.hoisted(() => ({
  sesion: { obtener: vi.fn() },
  cupos: {
    obtener: vi.fn(),
    metricas: vi.fn(),
    ocupados: vi.fn(),
    suspendidos: vi.fn(),
    movimientos: vi.fn(),
    dashboard: vi.fn(),
    suspender: vi.fn(),
    baja: vi.fn(),
    reactivar: vi.fn(),
    configurar: vi.fn(),
  },
}));
vi.mock("../api", () => ({ api }));

const { CupoProvinciaPage } = await import("../pages/CupoProvinciaPage");

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DsThemeProvider>
        <SnackbarProvider>
          <MemoryRouter initialEntries={["/cupos/1"]}>
            <Routes>
              <Route path="/cupos/:provinciaId" element={<CupoProvinciaPage />} />
            </Routes>
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

const movimiento = (id: number, legajo_id: number, tipo: string, motivo: string) => ({
  id,
  provincia: "Formosa",
  expediente_id: 50,
  legajo_id,
  tipo,
  delta: 0,
  motivo,
  usuario: { id: 1, nombre: "Ana Gómez" },
  creado_en: "2026-09-12T10:00:00Z",
});

beforeEach(() => {
  vi.clearAllMocks();
  api.sesion.obtener.mockResolvedValue({ rol: "coordinacion" });
  api.cupos.obtener.mockResolvedValue({ id: 1, provincia: "Formosa", provincia_id: 9, total_asignado: 100, usados: 2, disponibles: 98 });
  api.cupos.metricas.mockResolvedValue({ total_asignado: 100, usados: 2, disponibles: 98, fuera: 3 });
  api.cupos.ocupados.mockResolvedValue([legajo(2104, "Rocío Mamani", true)]);
  api.cupos.suspendidos.mockResolvedValue([legajo(2033, "Julieta Choque", false)]);
  api.cupos.dashboard.mockResolvedValue([]);
  api.cupos.movimientos.mockResolvedValue({
    count: 3,
    results: [
      movimiento(1, 2104, "ALTA", ""),
      movimiento(2, 2033, "SUSPENDIDO", "Licencia"),
      movimiento(3, 2000, "BAJA", "Mudanza"),
    ],
  });
});

describe("Dashboard de cupos de una provincia", () => {
  it("muestra las Stat cards con los números del back", async () => {
    montar();
    expect(await screen.findByText("Total asignado")).toBeInTheDocument();
    expect(screen.getByText("en lista de espera")).toBeInTheDocument();
    expect(await screen.findByText("98")).toBeInTheDocument();
    expect(screen.getByText("Fuera de cupo")).toBeInTheDocument();
  });

  it("suspender exige el motivo, lo manda al back y avisa", async () => {
    api.cupos.suspender.mockResolvedValue({});
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Suspender a Rocío Mamani" }));

    const dialogo = await screen.findByRole("dialog", { name: "¿Suspender a Rocío Mamani?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Suspender" }));
    expect(await within(dialogo).findByText("Escribí el motivo.")).toBeInTheDocument();
    expect(api.cupos.suspender).not.toHaveBeenCalled();

    fireEvent.change(within(dialogo).getByLabelText(/Motivo/), { target: { value: "Licencia médica" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Suspender" }));

    await waitFor(() => expect(api.cupos.suspender).toHaveBeenCalledWith(2104, "Licencia médica"));
    expect(await screen.findByText("Rocío Mamani quedó en suspensión: conserva su lugar en el cupo")).toBeInTheDocument();
  });

  it("dar de baja avisa que libera el lugar y confirma con el texto del diseño", async () => {
    api.cupos.baja.mockResolvedValue({});
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Dar de baja a Rocío Mamani" }));

    const dialogo = await screen.findByRole("dialog", { name: "¿Dar de baja a Rocío Mamani?" });
    expect(within(dialogo).getByText("La baja libera el lugar en el cupo")).toBeInTheDocument();
    fireEvent.change(within(dialogo).getByLabelText(/Motivo/), { target: { value: "Se mudó" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Dar de baja" }));

    await waitFor(() => expect(api.cupos.baja).toHaveBeenCalledWith(2104, "Se mudó"));
    expect(await screen.findByText("Baja de Rocío Mamani realizada: se liberó un lugar en el cupo")).toBeInTheDocument();
  });

  it("reactivar desde En suspensión", async () => {
    api.cupos.reactivar.mockResolvedValue({});
    montar();
    fireEvent.click(await screen.findByRole("tab", { name: /En suspensión/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Reactivar a Julieta Choque" }));

    const dialogo = await screen.findByRole("dialog", { name: "¿Reactivar a Julieta Choque?" });
    fireEvent.change(within(dialogo).getByLabelText(/Motivo/), { target: { value: "Volvió" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Reactivar" }));

    await waitFor(() => expect(api.cupos.reactivar).toHaveBeenCalledWith(2033, "Volvió"));
    expect(await screen.findByText("Julieta Choque se reactivó: vuelve a cobrar desde el próximo pago")).toBeInTheDocument();
  });

  it("la lista de espera no tiene acciones y explica que hace falta un nuevo cruce", async () => {
    montar();
    fireEvent.click(await screen.findByRole("tab", { name: /Lista de espera/ }));

    expect(await screen.findByText(/hace falta un nuevo cruce/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Suspender|Reactivar|Dar de baja/ })).toBeNull();
  });

  it("los movimientos son de solo lectura y usan los nombres de estado del diseño", async () => {
    montar();
    fireEvent.click(await screen.findByRole("tab", { name: "Movimientos" }));

    const tabla = await screen.findByRole("table", { name: "Movimientos del cupo" });
    expect(within(tabla).getByText("Alta")).toBeInTheDocument();
    expect(within(tabla).getByText("Suspensión")).toBeInTheDocument();
    expect(within(tabla).getByText("Baja")).toBeInTheDocument();
    expect(within(tabla).queryByRole("button")).toBeNull();
    expect(api.cupos.movimientos).toHaveBeenCalledWith({ provincia: 9 });
  });

  it("la persona se busca por legajo, nombre o CUIL y la lista se pagina de a 5", async () => {
    api.cupos.ocupados.mockResolvedValue(
      Array.from({ length: 7 }, (_, i) => legajo(3000 + i, `Persona ${i}`, true)),
    );
    montar();
    const tabla = await screen.findByRole("table", { name: "Personas con cupo activo" });
    expect(within(tabla).getAllByRole("row")).toHaveLength(6); // encabezado + 5
    expect(screen.getByText(/1–5 de 7/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar por legajo, nombre o CUIL"), {
      target: { value: "persona 6" },
    });
    expect(await screen.findByText("Persona 6")).toBeInTheDocument();
    expect(screen.queryByText("Persona 0")).toBeNull();
  });

  it("Desde y Detalle salen de los movimientos; el diálogo cita la fecha", async () => {
    montar();
    fireEvent.click(await screen.findByRole("tab", { name: /En suspensión/ }));
    const tabla = await screen.findByRole("table", { name: "Personas en suspensión" });
    expect(await within(tabla).findByText("Licencia")).toBeInTheDocument();
    expect(within(tabla).getByText("12/09/2026")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reactivar a Julieta Choque" }));
    expect(await screen.findByText(/en suspensión desde el 12\/09\/2026/)).toBeInTheDocument();
  });

  it("en Movimientos la persona sale con su nombre cuando se conoce", async () => {
    montar();
    fireEvent.click(await screen.findByRole("tab", { name: "Movimientos" }));
    const tabla = await screen.findByRole("table", { name: "Movimientos del cupo" });
    expect(within(tabla).getByText("Rocío Mamani")).toBeInTheDocument();
    expect(within(tabla).getByText("Legajo 2000")).toBeInTheDocument();
  });

  it("quien no es Coordinación solo lee: sin acciones sobre las personas", async () => {
    api.sesion.obtener.mockResolvedValue({ rol: "tecnico" });
    montar();
    await screen.findByText("Rocío Mamani");
    expect(screen.queryByRole("button", { name: /Suspender a|Dar de baja a/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Configurar cupo" })).toBeNull();
  });
});
