import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import type { FilaCupoProvincia } from "@sisoc/api";

/**
 * /cupos es el Dashboard de cupos: abre directo la primera provincia con cupo y
 * el Select también lista las que no lo tienen, para asignarles uno.
 */

const filas: FilaCupoProvincia[] = [
  {
    provincia_id: 9,
    provincia: "Formosa",
    cupo_id: 1,
    total_asignado: 4358,
    usados: 1,
    disponibles: 4357,
    fuera: 0,
    configurado: true,
  },
  {
    provincia_id: 2,
    provincia: "Buenos Aires",
    cupo_id: null,
    total_asignado: null,
    usados: null,
    disponibles: null,
    fuera: null,
    configurado: false,
  },
];

const dashboard = vi.hoisted(() => vi.fn());
const configurar = vi.hoisted(() => vi.fn());
const sesion = vi.hoisted(() => vi.fn());
vi.mock("../api", () => ({ api: { cupos: { dashboard, configurar }, sesion: { obtener: sesion } } }));

const { CupoDashboardPage } = await import("../pages/CupoDashboardPage");

const Ubicacion = () => {
  const l = useLocation();
  return <div data-testid="ubicacion">{`${l.pathname}${l.search}`}</div>;
};

const montar = (entrada = "/cupos") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DsThemeProvider>
        <SnackbarProvider>
          <MemoryRouter initialEntries={[entrada]}>
            <Routes>
              <Route path="/cupos" element={<CupoDashboardPage />} />
              <Route path="/cupos/:id" element={<Ubicacion />} />
            </Routes>
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  dashboard.mockResolvedValue(filas);
  configurar.mockResolvedValue({});
  sesion.mockResolvedValue({ rol: "coordinacion" });
});

describe("CupoDashboardPage", () => {
  it("abre directo el dashboard de la primera provincia con cupo", async () => {
    montar();
    expect(await screen.findByTestId("ubicacion")).toHaveTextContent("/cupos/1");
  });

  it("una provincia sin cupo muestra el estado vacío con Configurar cupo", async () => {
    montar("/cupos?provincia=2");

    expect(await screen.findByText("Cupo de Buenos Aires")).toBeInTheDocument();
    expect(screen.getByText("La provincia no tiene cupo configurado.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Configurar cupo" })).toBeEnabled();
  });

  it("el Select lista también las provincias sin cupo", async () => {
    montar("/cupos?provincia=2");
    fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Provincia" }));

    expect(await screen.findByRole("option", { name: "Formosa" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Buenos Aires" })).toBeInTheDocument();
  });

  it("asigna el cupo usando el id de provincia, no el del cupo", async () => {
    // La provincia sin cupo no tiene `cupo_id`: mandar ese id fallaría.
    montar("/cupos?provincia=2");

    fireEvent.click(await screen.findByRole("button", { name: "Configurar cupo" }));
    fireEvent.change(await screen.findByLabelText("Cupo total"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(configurar).toHaveBeenCalledWith(2, 500));
  });

  it("quien no es Coordinación no ve Configurar cupo", async () => {
    sesion.mockResolvedValue({ rol: "tecnico" });
    montar("/cupos?provincia=2");
    await screen.findByText("Cupo de Buenos Aires");
    await waitFor(() => expect(sesion).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Configurar cupo" })).toBeNull();
  });

  it("no deja guardar un cupo vacío ni negativo", async () => {
    montar("/cupos?provincia=2");
    fireEvent.click(await screen.findByRole("button", { name: "Configurar cupo" }));

    const guardar = await screen.findByRole("button", { name: "Guardar" });
    expect(guardar).toBeDisabled();

    fireEvent.change(await screen.findByLabelText("Cupo total"), { target: { value: "-1" } });
    expect(guardar).toBeDisabled();
  });

  it("no deja pasarse del máximo que acepta la columna", async () => {
    // 4.294.967.295 es el tope del PositiveIntegerField en MySQL. Pasarse
    // hacía que la base tirara "Out of range value" y el usuario viera un 500.
    montar("/cupos?provincia=2");
    fireEvent.click(await screen.findByRole("button", { name: "Configurar cupo" }));

    const campo = await screen.findByLabelText("Cupo total");
    const guardar = await screen.findByRole("button", { name: "Guardar" });

    fireEvent.change(campo, { target: { value: "4294967296" } });
    expect(guardar).toBeDisabled();
    expect(screen.getByText(/entre 0 y 4\.294\.967\.295/)).toBeInTheDocument();

    // El borde exacto sí se acepta.
    fireEvent.change(campo, { target: { value: "4294967295" } });
    expect(guardar).toBeEnabled();
  });

  it("rechaza un decimal: la columna guarda enteros", async () => {
    montar("/cupos?provincia=2");
    fireEvent.click(await screen.findByRole("button", { name: "Configurar cupo" }));

    fireEvent.change(await screen.findByLabelText("Cupo total"), { target: { value: "10.5" } });
    expect(await screen.findByRole("button", { name: "Guardar" })).toBeDisabled();
  });
});
