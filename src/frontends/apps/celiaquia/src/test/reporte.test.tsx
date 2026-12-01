import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import type { Reporte } from "@sisoc/api";

const obtener = vi.hoisted(() => vi.fn());
const exportar = vi.hoisted(() => vi.fn());
const descargarBlob = vi.hoisted(() => vi.fn());
vi.mock("@sisoc/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sisoc/api")>()),
  descargarBlob,
}));
vi.mock("../api", () => ({ api: { reporte: { obtener, exportar } } }));
const { ReportePage } = await import("../pages/ReportePage");
const { nombreDeMes } = await import("../componentes/reporte/meses");

const reporte: Reporte = {
  total_casos: 26,
  casos_documentos_ok: 20,
  casos_documentos_incompletos: 6,
  porcentaje_documentos_ok: 77,
  porcentaje_documentos_incompletos: 23,
  casos_con_comentarios: 4,
  metricas_principales: [],
  casos_por_instancia: {},
  resumen_validacion: [{ code: "APROBADO", label: "Aprobado", count: 10, percentage: 40 }],
  resumen_sintys: [],
  resumen_cupo: [],
  clasificacion_aprobados: {
    total: 12,
    items: [
      { code: "R", label: "Responsable", count: 8, percentage: 66 },
      { code: "H", label: "Hijo a cargo", count: 4, percentage: 34 },
    ],
  },
  tendencia_mensual: [
    { label: "oct 2026", count: 5 },
    { label: "nov 2026", count: 10 },
  ],
  expedientes_por_provincia: [
    { provincia_id: 9, nombre: "Formosa", casos: 18, share: 69 },
    { provincia_id: 2, nombre: "Salta", casos: 8, share: 31 },
  ],
  casos: [],
  page: 1,
  page_size: 12,
  detalle_desde: 0,
  detalle_hasta: 0,
  es_usuario_provincial: false,
  provincias: [{ id: 9, nombre: "Formosa" }],
  filtros_activos: [],
};

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DsThemeProvider>
        <SnackbarProvider>
          <MemoryRouter>
            <ReportePage />
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

describe("ReportePage (DS)", () => {
  it("muestra el resumen del diseño: cuatro stat cards y tres grupos de barras", async () => {
    obtener.mockResolvedValue({
      ...reporte,
      resumen_validacion: [
        { code: "APROBADO", label: "Aprobado", count: 10, percentage: 40 },
        { code: "PENDIENTE", label: "Pendiente", count: 5, percentage: 20 },
        { code: "SUBSANAR", label: "Subsanar", count: 3, percentage: 12 },
      ],
      clasificacion_aprobados: {
        total: 12,
        items: [
          { code: "beneficiario", label: "Beneficiario", count: 8, percentage: 66 },
          { code: "doble_rol", label: "Doble rol", count: 3, percentage: 25 },
          { code: "responsable", label: "Responsable", count: 1, percentage: 9 },
          { code: "menor_de_edad", label: "Menor de edad", count: 2, percentage: 3 },
        ],
      },
    });
    montar();

    expect(await screen.findByText("Resumen")).toBeInTheDocument();
    expect(screen.getByText("26")).toBeInTheDocument();
    expect(screen.getByText("en 2 provincias")).toBeInTheDocument();
    expect(screen.getByText("40 % del total")).toBeInTheDocument();
    expect(screen.getByText("pendientes y en subsanación")).toBeInTheDocument();
    expect(screen.getByText("77 %")).toBeInTheDocument();

    // Barras: valor sin porcentaje, escalado al máximo de cada grupo.
    const formosa = screen.getByRole("meter", { name: "Formosa" });
    expect(formosa).toHaveAttribute("aria-valuetext", "18");
    expect(formosa).toHaveAttribute("aria-valuemax", "18");
    expect(screen.getByRole("meter", { name: "Recibe la prestación" })).toHaveAttribute("aria-valuemax", "8");
    expect(screen.getByRole("meter", { name: "Recibe y es responsable" })).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Solo responsable" })).toBeInTheDocument();
    // Figma muestra solo los tres roles.
    expect(screen.queryByRole("meter", { name: /Menor de edad/ })).not.toBeInTheDocument();
    expect(screen.getByRole("meter", { name: "Noviembre" })).toHaveAttribute("aria-valuetext", "10");
  });

  it("el Período arranca en el año en curso y manda el año completo al back", async () => {
    obtener.mockResolvedValue(reporte);
    montar();
    await screen.findByText("Resumen");

    const anio = new Date().getFullYear();
    expect(screen.getByRole("combobox", { name: "Período" })).toHaveTextContent(String(anio));
    expect(obtener).toHaveBeenLastCalledWith({
      provincia: undefined,
      fecha_desde: `${anio}-01-01`,
      fecha_hasta: `${anio}-12-31`,
      page: 1,
    });

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Período" }));
    fireEvent.click(await screen.findByRole("option", { name: String(anio - 1) }));
    await waitFor(() =>
      expect(obtener).toHaveBeenLastCalledWith({
        provincia: undefined,
        fecha_desde: `${anio - 1}-01-01`,
        fecha_hasta: `${anio - 1}-12-31`,
        page: 1,
      }),
    );
  });
});

describe("Exportar del reporte", () => {
  it("baja el resumen con la Provincia y el Período vigentes", async () => {
    obtener.mockResolvedValue(reporte);
    exportar.mockResolvedValue(new Blob(["x"]));
    montar();
    await screen.findByText("Resumen");

    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    const anio = new Date().getFullYear();
    await waitFor(() => expect(descargarBlob).toHaveBeenCalledWith(expect.any(Blob), "reporte-celiaquia.xlsx"));
    expect(exportar).toHaveBeenCalledWith({
      provincia: undefined,
      fecha_desde: `${anio}-01-01`,
      fecha_hasta: `${anio}-12-31`,
    });
  });

  it("si falla, avisa con un mensaje de error", async () => {
    obtener.mockResolvedValue(reporte);
    exportar.mockRejectedValue(new Error("boom"));
    montar();
    await screen.findByText("Resumen");
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});

describe("nombreDeMes", () => {
  it("convierte el formato del back (mm/aaaa) y el abreviado en el nombre del mes", () => {
    expect(nombreDeMes("12/2026")).toBe("Diciembre");
    expect(nombreDeMes("3/2026")).toBe("Marzo");
    expect(nombreDeMes("oct 2026")).toBe("Octubre");
    expect(nombreDeMes("sin fecha")).toBe("sin fecha");
  });
});
