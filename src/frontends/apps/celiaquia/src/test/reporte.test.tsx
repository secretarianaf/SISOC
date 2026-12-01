import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DsThemeProvider } from "@sisoc/ui/ds";
import type { Reporte } from "@sisoc/api";

const obtener = vi.hoisted(() => vi.fn());
vi.mock("../api", () => ({ api: { reporte: { obtener } } }));
const { ReportePage } = await import("../pages/ReportePage");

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

describe("ReportePage (DS)", () => {
  it("muestra las Stat cards y los grupos de barras con el dato también en texto", async () => {
    obtener.mockResolvedValue(reporte);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DsThemeProvider>
          <MemoryRouter>
            <ReportePage />
          </MemoryRouter>
        </DsThemeProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Documentación completa")).toBeInTheDocument();
    expect(screen.getByText("26")).toBeInTheDocument();
    expect(screen.getByText("77% de los casos")).toBeInTheDocument();

    const formosa = screen.getByRole("meter", { name: "Formosa" });
    expect(formosa).toHaveAttribute("aria-valuetext", "18 (69%)");
    // Cada grupo se escala a su propio máximo.
    expect(formosa).toHaveAttribute("aria-valuemax", "18");
    expect(screen.getByRole("meter", { name: "Responsable" })).toHaveAttribute("aria-valuemax", "8");
    expect(screen.getByRole("meter", { name: "nov 2026" })).toHaveAttribute("aria-valuetext", "10");
    expect(screen.getByText("Total: 12")).toBeInTheDocument();
    expect(obtener).toHaveBeenCalledWith({ provincia: undefined, page: 1 });
  });
});
