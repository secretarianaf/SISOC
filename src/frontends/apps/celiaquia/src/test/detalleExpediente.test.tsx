import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import type { Legajo } from "@sisoc/api";

/**
 * Detalle del expediente sobre el Nuevo DS: aviso de próximo paso, barra de
 * acciones, fila de legajo y diálogos de decisión, por rol y estado.
 */

const m = vi.hoisted(() => ({
  sesion: vi.fn(),
  obtener: vi.fn(),
  legajos: vi.fn(),
  asignaciones: vi.fn(),
  registrosErroneos: vi.fn(),
  confirmarEnvio: vi.fn(),
  subirCruce: vi.fn(),
  historialEstados: vi.fn(),
  tecnicos: vi.fn(),
  revisar: vi.fn(),
  comentarios: vi.fn(),
  motivoPreview: vi.fn(),
  dashboard: vi.fn(),
}));

vi.mock("../api", () => ({
  api: {
    sesion: { obtener: m.sesion },
    expedientes: {
      obtener: m.obtener,
      legajos: m.legajos,
      asignaciones: m.asignaciones,
      registrosErroneos: m.registrosErroneos,
      confirmarEnvio: m.confirmarEnvio,
      subirCruce: m.subirCruce,
      historialEstados: m.historialEstados,
      tecnicos: m.tecnicos,
      catalogos: vi.fn().mockResolvedValue({ sexos: [], nacionalidades: [] }),
      municipios: vi.fn().mockResolvedValue([]),
      localidades: vi.fn().mockResolvedValue([]),
    },
    legajos: {
      revisar: m.revisar,
      comentarios: m.comentarios,
      motivoPreview: m.motivoPreview,
    },
    cupos: { dashboard: m.dashboard },
  },
}));

const { ExpedienteDetailPage } = await import("../pages/ExpedienteDetailPage");

const legajo = (extra: Partial<Legajo> = {}): Legajo =>
  ({
    id: 101,
    expediente_id: 5,
    ciudadano_id: 1,
    ciudadano: "Mariela Acosta",
    documento: "27284419631",
    estado: "ACTIVO",
    rol: "beneficiario_y_responsable",
    archivos_ok: true,
    archivos: [
      { slot: 1, campo: "archivo1", etiqueta: "Biopsia", cargado: true, url: "https://sisoc.test/a.pdf" },
    ],
    revision_tecnico: "PENDIENTE",
    resultado_sintys: "SIN_CRUCE",
    estado_cupo: "NO_EVAL",
    es_titular_activo: false,
    estado_validacion_renaper: 1,
    subsanacion_motivo: null,
    subsanacion_solicitada_en: null,
    subsanacion_enviada_en: null,
    creado_en: "2026-10-07T10:00:00-03:00",
    modificado_en: "2026-10-08T10:00:00-03:00",
    ...extra,
  }) as Legajo;

type Escenario = { rol: "provincia" | "coordinacion" | "tecnico"; estado: string; legajos?: Legajo[]; errores?: number };

const preparar = ({ rol, estado, legajos = [legajo()], errores = 0 }: Escenario) => {
  m.sesion.mockResolvedValue({ id: 1, nombre: "Ana", rol, provincia: null, accesos: {} });
  m.obtener.mockResolvedValue({
    id: 5,
    numero_expediente: "EX-2026-1-APN-DDNAYF#MCH",
    estado,
    provincia: "Corrientes",
    usuario_provincia: { id: 2, nombre: "Pcia" },
    observaciones: null,
    legajos_total: legajos.length,
    fecha_creacion: "2026-10-07T10:00:00-03:00",
    fecha_modificacion: "2026-10-07T10:00:00-03:00",
  });
  m.legajos.mockResolvedValue({ count: legajos.length, next: null, previous: null, results: legajos });
  m.asignaciones.mockResolvedValue([]);
  m.registrosErroneos.mockResolvedValue(
    Array.from({ length: errores }, (_, i) => ({ id: i + 1, expediente: 5, fila_excel: i + 2, datos_raw: {}, mensaje_error: "x" })),
  );
};

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DsThemeProvider>
        <SnackbarProvider>
          <MemoryRouter initialEntries={["/expedientes/5"]}>
            <Routes>
              <Route path="/expedientes/:id" element={<ExpedienteDetailPage />} />
            </Routes>
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

const botones = () => screen.getAllByRole("button").map((b) => b.textContent?.trim());

beforeEach(() => {
  vi.clearAllMocks();
  m.confirmarEnvio.mockResolvedValue({});
  m.subirCruce.mockResolvedValue({});
  m.historialEstados.mockResolvedValue([]);
  m.tecnicos.mockResolvedValue([]);
  m.revisar.mockResolvedValue({});
  m.comentarios.mockResolvedValue([]);
  m.motivoPreview.mockResolvedValue({ tiene_observaciones: false, opciones: [] });
  m.dashboard.mockResolvedValue([]);
});

describe("Próximo paso del expediente", () => {
  it("Provincia en espera con pendientes: avisa en Warning y lista los bloqueos", async () => {
    preparar({
      rol: "provincia",
      estado: "EN_ESPERA",
      legajos: [legajo({ archivos_ok: false })],
      errores: 2,
    });
    montar();

    const aviso = await screen.findByRole("status");
    expect(within(aviso).getByText("Próximo paso: resolvé lo pendiente para confirmar el envío")).toBeInTheDocument();
    expect(within(aviso).getByText("2 registros con errores por corregir")).toBeInTheDocument();
    expect(within(aviso).getByText("1 legajo sin la documentación obligatoria")).toBeInTheDocument();
    expect(aviso).toHaveClass("MuiAlert-colorWarning");
  });

  it("Provincia en espera sin pendientes: pide confirmar el envío", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA" });
    montar();

    expect(await screen.findByText("Próximo paso: confirmá el envío")).toBeInTheDocument();
  });

  it("el bloque Equipo técnico no se muestra a Provincia antes de la asignación, y sí a Coordinación", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA" });
    const { unmount } = montar();
    await screen.findByText("Próximo paso: confirmá el envío");
    expect(screen.queryByRole("heading", { name: "Equipo técnico" })).toBeNull();
    unmount();

    preparar({ rol: "coordinacion", estado: "RECEPCIONADO" });
    montar();
    expect(await screen.findByRole("heading", { name: "Equipo técnico" })).toBeInTheDocument();
  });

  it("Nación con el expediente asignado: pide revisar los legajos subsanados", async () => {
    preparar({
      rol: "tecnico",
      estado: "ASIGNADO",
      legajos: [legajo({ revision_tecnico: "SUBSANADO" }), legajo({ id: 102, revision_tecnico: "PENDIENTE" })],
    });
    montar();

    expect(await screen.findByText("Próximo paso: revisá los legajos subsanados")).toBeInTheDocument();
    expect(screen.getByText(/1 subsanado, 1 pendiente y 0 a subsanar/)).toBeInTheDocument();
  });

  it("Provincia con el expediente asignado: pide responder las subsanaciones con la cantidad", async () => {
    preparar({
      rol: "provincia",
      estado: "ASIGNADO",
      legajos: [legajo({ revision_tecnico: "SUBSANAR" }), legajo({ id: 102, revision_tecnico: "SUBSANAR" })],
    });
    montar();

    expect(await screen.findByText("Próximo paso: respondé las subsanaciones")).toBeInTheDocument();
    expect(screen.getByText(/Tenés 2 legajos a subsanar/)).toBeInTheDocument();
  });

  it("Cruce finalizado: Nación no tiene nada pendiente y Provincia espera a Nación", async () => {
    preparar({ rol: "coordinacion", estado: "CRUCE_FINALIZADO", legajos: [legajo({ estado_cupo: "DENTRO" })] });
    const nacion = montar();
    expect(await screen.findByText("Nada pendiente: el cruce con SINTyS terminó")).toBeInTheDocument();
    expect(screen.getByText(/1 legajo dentro del cupo/)).toBeInTheDocument();
    nacion.unmount();

    preparar({ rol: "provincia", estado: "CRUCE_FINALIZADO" });
    montar();
    expect(await screen.findByText("Próximo paso: Nación tiene que cerrar el expediente")).toBeInTheDocument();
  });
});

describe("Barra de acciones del expediente", () => {
  it("Provincia en espera: Editar datos e Historial, y Confirmar envío deshabilitado si hay bloqueos", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA", legajos: [legajo({ archivos_ok: false })] });
    montar();

    await screen.findByRole("toolbar", { name: "Acciones del expediente" });
    const barra = within(screen.getByRole("toolbar", { name: "Acciones del expediente" }));
    expect(barra.getByRole("button", { name: "Editar datos" })).toBeEnabled();
    expect(barra.getByRole("button", { name: "Historial" })).toBeEnabled();
    expect(barra.getByRole("button", { name: "Confirmar envío" })).toBeDisabled();
    // El servidor no entrega el Excel original a Provincia: no se dibuja.
    expect(barra.queryByRole("button", { name: "Excel original" })).toBeNull();
    expect(barra.queryByRole("button", { name: /Subir Excel de cruce/ })).toBeNull();
  });

  it("Provincia confirma el envío desde el diálogo y recibe el aviso", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA" });
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Confirmar envío" }));
    const dialogo = await screen.findByRole("dialog", { name: "¿Confirmar el envío del expediente 5?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar envío" }));

    await waitFor(() => expect(m.confirmarEnvio).toHaveBeenCalledWith(5));
    expect(await screen.findByText("Expediente 5 enviado a Nación")).toBeInTheDocument();
  });

  it("Coordinación con el expediente asignado: Excel original, Nómina SINTyS e Historial; el cruce no es suyo", async () => {
    preparar({ rol: "coordinacion", estado: "ASIGNADO" });
    montar();

    await screen.findByRole("toolbar", { name: "Acciones del expediente" });
    expect(botones()).toEqual(expect.arrayContaining(["Excel original", "Nómina SINTyS", "Historial"]));
    // El servidor ejecuta el cruce solo para el equipo técnico asignado.
    expect(screen.queryByRole("button", { name: "Subir Excel de cruce" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirmar envío" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar datos" })).toBeNull();
  });

  it("Equipo técnico con el expediente asignado: Subir Excel de cruce es la acción principal, sin Excel original", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO" });
    montar();

    await screen.findByRole("toolbar", { name: "Acciones del expediente" });
    expect(await screen.findByRole("button", { name: "Subir Excel de cruce" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excel original" })).toBeNull();
  });

  it("Nación con el cruce finalizado: Nómina de aprobados y sin Subir Excel de cruce", async () => {
    preparar({ rol: "coordinacion", estado: "CRUCE_FINALIZADO" });
    montar();

    expect(await screen.findByRole("button", { name: "Nómina de aprobados" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Subir Excel de cruce" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nómina SINTyS" })).toBeNull();
  });

  it("Subir Excel de cruce exige el archivo y avisa el resultado", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO", legajos: [legajo({ estado_cupo: "DENTRO" })] });
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Subir Excel de cruce" }));
    const dialogo = await screen.findByRole("dialog", { name: "Subir Excel de cruce del expediente 5" });
    const ejecutar = within(dialogo).getByRole("button", { name: "Ejecutar cruce" });
    expect(ejecutar).toBeDisabled();

    const archivo = new File(["x"], "cruce.xlsx");
    const input = within(dialogo).getByTestId("file-field-input");
    Object.defineProperty(input, "files", { value: [archivo], configurable: true });
    fireEvent.change(input);
    fireEvent.click(ejecutar);

    await waitFor(() => expect(m.subirCruce).toHaveBeenCalledWith(5, archivo));
    expect(await screen.findByText("Cruce finalizado: 1 legajo dentro del cupo. PRD generado.")).toBeInTheDocument();
  });

  it("Coordinación ve el cupo provincial con Stat cards", async () => {
    preparar({ rol: "coordinacion", estado: "ASIGNADO" });
    m.dashboard.mockResolvedValue([
      {
        provincia_id: 1,
        provincia: "Corrientes",
        cupo_id: 3,
        total_asignado: 120,
        usados: 40,
        disponibles: 80,
        fuera: 6,
        configurado: true,
      },
    ]);
    montar();

    expect(await screen.findByRole("heading", { name: "Cupo provincial" })).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(screen.getByText("Fuera de cupo")).toBeInTheDocument();
  });
});

describe("Fila de legajo", () => {
  it("muestra el CUIL con guiones, el rol y solo el estado de la revisión", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO" });
    montar();

    const tabla = await screen.findByRole("table", { name: "Legajos del expediente" });
    expect(within(tabla).getByText("CUIL 27-28441963-1")).toBeInTheDocument();
    expect(within(tabla).getByText("Beneficiaria y responsable")).toBeInTheDocument();
    expect(within(tabla).getByText("Pendiente")).toBeInTheDocument();
    expect(within(tabla).getByText("1 de 1")).toBeInTheDocument();
  });

  it("Provincia en espera puede ver y eliminar; el equipo técnico solo ve", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA" });
    const provincia = montar();
    expect(await screen.findByRole("button", { name: "Ver legajo 101" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar legajo 101" })).toBeInTheDocument();
    provincia.unmount();

    preparar({ rol: "tecnico", estado: "ASIGNADO" });
    montar();
    expect(await screen.findByRole("button", { name: "Ver legajo 101" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar legajo 101" })).toBeNull();
  });

  it("la observación para Nación avisa que hay una respuesta para revisar", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO", legajos: [legajo({ revision_tecnico: "SUBSANADO" })] });
    montar();

    expect(await screen.findByText("Respuesta de la provincia para revisar")).toBeInTheDocument();
  });

  it("eliminar un legajo pide confirmación y avisa", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA" });
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Eliminar legajo 101" }));
    const dialogo = await screen.findByRole("dialog", { name: "¿Eliminar el legajo 101?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Eliminar legajo" }));

    await waitFor(() => expect(m.revisar).toHaveBeenCalledWith(101, expect.objectContaining({ accion: "ELIMINAR" })));
    expect(await screen.findByText("Legajo 101 eliminado")).toBeInTheDocument();
  });
});

describe("Detalle del legajo y decisiones", () => {
  const abrir = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Ver legajo 101" }));
    return screen.findByRole("region", { name: "Detalle del legajo 101" });
  };

  it("muestra el próximo paso y las cinco dimensiones del estado", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO" });
    montar();

    const panel = within(await abrir());
    expect(panel.getByText("Próximo paso: aprobá, pedí subsanación o rechazá el legajo")).toBeInTheDocument();
    for (const dimension of ["Revisión", "Documentación", "Identidad (RENAPER)", "Cruce SINTyS", "Cupo"]) {
      expect(panel.getAllByText(dimension).length).toBeGreaterThan(0);
    }
    expect(panel.getByText("Aceptada")).toBeInTheDocument();
  });

  it("aprobar con la identidad validada manda la decisión y avisa", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO" });
    montar();

    fireEvent.click(within(await abrir()).getByRole("button", { name: "Aprobar" }));
    const dialogo = await screen.findByRole("dialog", { name: "¿Aprobar el legajo 101?" });
    expect(within(dialogo).getByText(/Mariela Acosta · CUIL 27-28441963-1/)).toBeInTheDocument();
    expect(within(dialogo).queryByLabelText(/Justificación/)).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Aprobar legajo" }));

    await waitFor(() => expect(m.revisar).toHaveBeenCalledWith(101, expect.objectContaining({ accion: "APROBAR" })));
    expect(await screen.findByText("Legajo 101 aprobado")).toBeInTheDocument();
  });

  it("sin identidad validada, aprobar exige la justificación y la manda", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO", legajos: [legajo({ estado_validacion_renaper: 0 })] });
    montar();

    fireEvent.click(within(await abrir()).getByRole("button", { name: "Aprobar" }));
    const dialogo = await screen.findByRole("dialog", { name: "¿Aprobar el legajo 101?" });
    const aprobar = within(dialogo).getByRole("button", { name: "Aprobar legajo" });
    expect(aprobar).toBeDisabled();

    fireEvent.change(within(dialogo).getByLabelText(/Justificación/), { target: { value: "DNI verificado en papel" } });
    expect(aprobar).toBeEnabled();
    fireEvent.click(aprobar);

    await waitFor(() =>
      expect(m.revisar).toHaveBeenCalledWith(
        101,
        expect.objectContaining({ accion: "APROBAR", texto_libre: "DNI verificado en papel" }),
      ),
    );
  });

  it("el legajo ya aprobado no ofrece decisiones", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO", legajos: [legajo({ revision_tecnico: "APROBADO" })] });
    montar();

    const panel = within(await abrir());
    expect(panel.queryByRole("button", { name: "Aprobar" })).toBeNull();
    expect(panel.getByText(/Nada pendiente: legajo aprobado el/)).toBeInTheDocument();
  });

  it("Provincia con un legajo a subsanar ve la respuesta, no las decisiones", async () => {
    preparar({
      rol: "provincia",
      estado: "ASIGNADO",
      legajos: [legajo({ revision_tecnico: "SUBSANAR", subsanacion_motivo: "Falta el dorso del DNI" })],
    });
    montar();

    const panel = within(await abrir());
    expect(panel.getByText("Tu respuesta")).toBeInTheDocument();
    expect(panel.getByText("Falta el dorso del DNI")).toBeInTheDocument();
    expect(panel.queryByRole("button", { name: "Aprobar" })).toBeNull();
    expect(panel.queryByRole("button", { name: "Validar con RENAPER" })).toBeNull();
  });
});
