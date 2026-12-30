import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import type { Legajo, SubsanacionObservacion } from "@sisoc/api";

/**
 * Observaciones de una subsanación (#3004): se leen una por renglón y la
 * provincia elige a cuál responde cada archivo.
 */

const m = vi.hoisted(() => ({
  sesion: vi.fn(),
  obtener: vi.fn(),
  legajo: vi.fn(),
  comentarios: vi.fn(),
  motivoPreview: vi.fn(),
  responderSubsanacion: vi.fn(),
  confirmarSubsanacion: vi.fn(),
}));

vi.mock("../api", () => ({
  api: {
    sesion: { obtener: m.sesion },
    expedientes: { obtener: m.obtener },
    legajos: {
      obtener: m.legajo,
      comentarios: m.comentarios,
      motivoPreview: m.motivoPreview,
      responderSubsanacion: m.responderSubsanacion,
      confirmarSubsanacion: m.confirmarSubsanacion,
      validarRenaper: vi.fn(),
    },
  },
}));

const { LegajoPage } = await import("../pages/LegajoPage");
const { RespuestaSubsanacion } = await import("../componentes/RespuestaSubsanacion");

const OBSERVACIONES: SubsanacionObservacion[] = [
  { id: 11, tipo: "RENAPER", tipo_display: "RENAPER", detalle: "Documento ilegible" },
  { id: 12, tipo: "ANSES", tipo_display: "ANSES", detalle: "Falta la constancia de ANSES" },
];

const legajo = (extra: Record<string, unknown> = {}) =>
  ({
    id: 101,
    expediente_id: 5,
    ciudadano_id: 1,
    ciudadano: "Mariela Acosta",
    documento: "27284419631",
    estado: "ACTIVO",
    rol: "beneficiario",
    archivos_ok: true,
    archivos: [],
    revision_tecnico: "SUBSANAR",
    resultado_sintys: "SIN_CRUCE",
    estado_cupo: "NO_EVAL",
    es_titular_activo: false,
    estado_validacion_renaper: 0,
    subsanacion_tipo: "DOCUMENTACION",
    subsanacion_motivo: "RENAPER: Documento ilegible | ANSES: Falta la constancia de ANSES",
    subsanacion_solicitada_en: "2026-10-20T10:00:00-03:00",
    subsanacion_enviada_en: null,
    tiene_subsanacion_tecnica_activa: true,
    subsanacion_tecnica_motivo: "RENAPER: Documento ilegible | ANSES: Falta la constancia de ANSES",
    subsanacion_tecnica_observaciones: OBSERVACIONES,
    creado_en: "2026-10-07T10:00:00-03:00",
    modificado_en: "2026-10-08T10:00:00-03:00",
    ...extra,
  }) as unknown as Legajo;

const envolver = (nodo: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DsThemeProvider>
        <SnackbarProvider>
          <MemoryRouter initialEntries={["/expedientes/5/legajos/101"]}>
            <Routes>
              <Route path="/expedientes/:id/legajos/:legajoId" element={nodo} />
            </Routes>
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

const preparar = (rol: "provincia" | "coordinacion", extra: Record<string, unknown> = {}) => {
  m.sesion.mockResolvedValue({ id: 1, nombre: "Ana", rol, provincia: null, accesos: {} });
  m.obtener.mockResolvedValue({ id: 5, estado: "ASIGNADO", provincia: "Corrientes", legajos_total: 1 });
  m.legajo.mockResolvedValue(legajo(extra));
};

beforeEach(() => {
  vi.clearAllMocks();
  m.comentarios.mockResolvedValue([]);
  m.responderSubsanacion.mockResolvedValue({});
  m.confirmarSubsanacion.mockResolvedValue({});
});

describe("Subsanación pedida, vista de la provincia", () => {
  it("muestra cada observación como un renglón propio, no un bloque de texto", async () => {
    preparar("provincia");
    envolver(<LegajoPage />);

    const bloque = await screen.findByRole("region", { name: "Observaciones" });
    const items = within(bloque).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("RENAPER: Documento ilegible");
    expect(items[1]).toHaveTextContent("ANSES: Falta la constancia de ANSES");
    expect(within(bloque).queryByText(/\|/)).toBeNull();
  });

  it("sin observaciones individuales cae al texto del motivo", async () => {
    preparar("provincia", { subsanacion_tecnica_observaciones: [] });
    envolver(<LegajoPage />);

    const bloque = await screen.findByRole("region", { name: "Observaciones" });
    expect(within(bloque).queryAllByRole("listitem")).toHaveLength(0);
    expect(bloque).toHaveTextContent("RENAPER: Documento ilegible | ANSES: Falta la constancia de ANSES");
  });

  it("'Responde a' ofrece cada observación y no consulta motivo-preview", async () => {
    preparar("provincia");
    envolver(<LegajoPage />);
    await screen.findByRole("region", { name: "Tu respuesta" });

    fireEvent.mouseDown(screen.getByLabelText("Responde a"));
    const opciones = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(opciones.map((o) => o.textContent)).toEqual([
      "Todas las observaciones",
      "RENAPER: Documento ilegible",
      "ANSES: Falta la constancia de ANSES",
    ]);
    expect(m.motivoPreview).not.toHaveBeenCalled();
  });
});

describe("Historial de subsanación, vista de Nación", () => {
  it("lista cada observación del pedido técnico", async () => {
    preparar("coordinacion");
    envolver(<LegajoPage />);

    const historial = await screen.findByRole("region", { name: "Historial de subsanación" });
    const items = within(historial).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[1]).toHaveTextContent("ANSES: Falta la constancia de ANSES");
  });

  it("sin observaciones individuales muestra el motivo como texto", async () => {
    preparar("coordinacion", { subsanacion_tecnica_observaciones: undefined });
    envolver(<LegajoPage />);

    const historial = await screen.findByRole("region", { name: "Historial de subsanación" });
    expect(within(historial).queryAllByRole("listitem")).toHaveLength(0);
    expect(historial).toHaveTextContent("RENAPER: Documento ilegible | ANSES: Falta la constancia de ANSES");
  });
});

describe("RespuestaSubsanacion", () => {
  it("manda como observacion_id la observación elegida y acorta los detalles largos", async () => {
    const largo = "x".repeat(200);
    const archivo = new File(["x"], "resp.pdf", { type: "application/pdf" });
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <DsThemeProvider>
          <SnackbarProvider>
            <RespuestaSubsanacion
              legajoId={101}
              expedienteId={5}
              observaciones={[...OBSERVACIONES, { id: 13, tipo: "OTROS", tipo_display: "Otros", detalle: largo }]}
            />
          </SnackbarProvider>
        </DsThemeProvider>
      </QueryClientProvider>,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [archivo], configurable: true });
    fireEvent.change(input);

    fireEvent.mouseDown(screen.getByLabelText("Responde a"));
    const largoOpcion = within(screen.getByRole("listbox")).getByText(/^Otros: x+…$/);
    expect(largoOpcion.textContent!.length).toBeLessThan(100);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "ANSES: Falta la constancia de ANSES" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirmar subsanación/ }));

    await waitFor(() =>
      expect(m.responderSubsanacion).toHaveBeenCalledWith(101, [archivo], {
        descripcion: undefined,
        observacion_id: 12,
      }),
    );
    expect(m.motivoPreview).not.toHaveBeenCalled();
  });
});
