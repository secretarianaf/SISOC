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
  finalizar: vi.fn(),
  reabrir: vi.fn(),
  leerNovedades: vi.fn(),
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
      finalizar: m.finalizar,
      reabrir: m.reabrir,
      leerNovedades: m.leerNovedades,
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
  m.leerNovedades.mockResolvedValue(undefined);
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
              <Route path="/expedientes/:id/legajos/:legajoId" element={<p>Página del legajo</p>} />
            </Routes>
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

const CUPO_CORRIENTES = {
  provincia_id: 1,
  provincia: "Corrientes",
  cupo_id: 3,
  total_asignado: 120,
  usados: 40,
  disponibles: 80,
  fuera: 6,
  configurado: true,
};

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
    expect(
      within(aviso).getByText("Corregí o eliminá los 2 registros con errores y cargá la documentación obligatoria de 1 legajo."),
    ).toBeInTheDocument();
    expect(aviso).toHaveClass("MuiAlert-colorWarning");
  });

  it("Provincia en espera sin pendientes: pide confirmar el envío", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA" });
    montar();

    expect(await screen.findByText("Próximo paso: confirmá el envío")).toBeInTheDocument();
  });

  it("no hay tarjeta de Equipo técnico: el equipo se ve en Datos generales", async () => {
    preparar({ rol: "coordinacion", estado: "RECEPCIONADO" });
    montar();

    expect(await screen.findByText("Próximo paso: asigná el equipo técnico")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Equipo técnico" })).toBeNull();
    expect(screen.getByText("Sin asignar")).toBeInTheDocument();
  });

  it("Nación con el expediente asignado: pide revisar los legajos subsanados", async () => {
    preparar({
      rol: "tecnico",
      estado: "ASIGNADO",
      legajos: [legajo({ revision_tecnico: "SUBSANADO" }), legajo({ id: 102, revision_tecnico: "PENDIENTE" })],
    });
    montar();

    expect(await screen.findByText("Próximo paso: revisá los legajos subsanados")).toBeInTheDocument();
    expect(screen.getByText(/1 legajo subsanado espera tu revisión\. Cuando termines, subí el Excel de cruce\./)).toBeInTheDocument();
  });

  it("Provincia con el expediente asignado: pide responder las subsanaciones con la cantidad", async () => {
    preparar({
      rol: "provincia",
      estado: "ASIGNADO",
      legajos: [legajo({ revision_tecnico: "SUBSANAR" }), legajo({ id: 102, revision_tecnico: "SUBSANAR" })],
    });
    montar();

    expect(await screen.findByText("Próximo paso: respondé las subsanaciones")).toBeInTheDocument();
    expect(screen.getByText(/2 legajos están a subsanar\. El resto lo está revisando/)).toBeInTheDocument();
  });

  it("Cruce finalizado: Nación revisa la nómina y Provincia espera a Nación", async () => {
    preparar({ rol: "coordinacion", estado: "CRUCE_FINALIZADO", legajos: [legajo({ estado_cupo: "DENTRO" })] });
    const nacion = montar();
    expect(await screen.findByText("Próximo paso: revisá la nómina de aprobados")).toBeInTheDocument();
    expect(screen.getByText(/El cruce terminó y el PRD está generado/)).toBeInTheDocument();
    nacion.unmount();

    preparar({ rol: "provincia", estado: "CRUCE_FINALIZADO" });
    montar();
    expect(await screen.findByText("Próximo paso: Nación tiene que finalizar el expediente")).toBeInTheDocument();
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

  it("Coordinación con el expediente asignado: Excel original, Nómina SINTyS, Historial y carga de cruce", async () => {
    preparar({ rol: "coordinacion", estado: "ASIGNADO" });
    montar();

    await screen.findByRole("toolbar", { name: "Acciones del expediente" });
    expect(botones()).toEqual(expect.arrayContaining(["Excel original", "Nómina SINTyS", "Historial"]));
    // Coordinación puede ejecutar el cruce sin estar asignada.
    expect(screen.getByRole("button", { name: "Subir Excel de cruce" })).toBeInTheDocument();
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

  it("Coordinación y equipo técnico finalizan; solo Coordinación reabre con motivo", async () => {
    preparar({ rol: "tecnico", estado: "CRUCE_FINALIZADO" });
    const tecnico = montar();
    expect(await screen.findByRole("button", { name: "Finalizar expediente" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reabrir expediente" })).toBeNull();
    expect(screen.getByRole("button", { name: "Nómina de aprobados" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finalizar expediente" }));
    const confirmarFinalizacion = await screen.findByRole("dialog", { name: "¿Finalizar el expediente 5?" });
    fireEvent.click(within(confirmarFinalizacion).getByRole("button", { name: "Finalizar expediente" }));
    await waitFor(() => expect(m.finalizar).toHaveBeenCalledWith(5));
    tecnico.unmount();

    preparar({ rol: "coordinacion", estado: "FINALIZADO" });
    montar();
    expect(await screen.findByRole("button", { name: "Reabrir expediente" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finalizar expediente" })).toBeNull();
    expect(screen.getByRole("button", { name: "Nómina de aprobados" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Subir Excel de cruce" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reabrir expediente" }));
    const dialogo = await screen.findByRole("dialog", { name: "Reabrir expediente 5" });
    const confirmar = within(dialogo).getByRole("button", { name: "Reabrir expediente" });
    expect(confirmar).toBeDisabled();
    fireEvent.change(within(dialogo).getByRole("textbox", { name: /Motivo de reapertura/ }), {
      target: { value: "Corrección pendiente" },
    });
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() => expect(m.reabrir).toHaveBeenCalledWith(5, "Corrección pendiente"));
  });

  it("Subir Excel de cruce exige el archivo y avisa el resultado", async () => {
    preparar({
      rol: "tecnico",
      estado: "ASIGNADO",
      legajos: [legajo({ estado_cupo: "DENTRO", revision_tecnico: "APROBADO" })],
    });
    m.dashboard.mockResolvedValue([CUPO_CORRIENTES]);
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Subir Excel de cruce" }));
    const dialogo = await screen.findByRole("dialog", { name: "Subir Excel de cruce del expediente 5" });
    const ejecutar = within(dialogo).getByRole("button", { name: "Ejecutar cruce" });
    expect(ejecutar).toBeDisabled();
    expect(await within(dialogo).findByText("El expediente cumple los requisitos")).toBeInTheDocument();
    expect(within(dialogo).getByText(/tiene cupo configurado \(80 lugares disponibles\)/)).toBeInTheDocument();

    const archivo = new File(["x"], "cruce.xlsx");
    const input = within(dialogo).getByTestId("file-field-input");
    Object.defineProperty(input, "files", { value: [archivo], configurable: true });
    fireEvent.change(input);
    fireEvent.click(ejecutar);

    await waitFor(() => expect(m.subirCruce).toHaveBeenCalledWith(5, archivo));
    expect(await screen.findByText("Cruce finalizado: 1 legajo dentro del cupo. PRD generado.")).toBeInTheDocument();
  });

  it("Subir Excel de cruce sin legajos aprobados avisa y no deja ejecutar", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO" });
    m.dashboard.mockResolvedValue([CUPO_CORRIENTES]);
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Subir Excel de cruce" }));
    const dialogo = await screen.findByRole("dialog", { name: "Subir Excel de cruce del expediente 5" });
    expect(await within(dialogo).findByText("El expediente todavía no cumple los requisitos")).toBeInTheDocument();

    const input = within(dialogo).getByTestId("file-field-input");
    Object.defineProperty(input, "files", { value: [new File(["x"], "cruce.xlsx")], configurable: true });
    fireEvent.change(input);
    expect(within(dialogo).getByRole("button", { name: "Ejecutar cruce" })).toBeDisabled();
  });

  it("Provincia no ve el cupo provincial (el servidor no se lo da)", async () => {
    preparar({ rol: "provincia", estado: "ASIGNADO" });
    m.dashboard.mockResolvedValue([CUPO_CORRIENTES]);
    montar();

    await screen.findByRole("region", { name: "Datos generales" });
    expect(screen.queryByRole("heading", { name: "Cupo provincial" })).toBeNull();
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
    expect(screen.getByText("Corrientes · cupo vigente")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(screen.getByText("Total asignado")).toBeInTheDocument();
    expect(screen.getByText("Fuera de cupo")).toBeInTheDocument();
  });

  it("Datos generales: equipo técnico activo, resumen de legajos y carga", async () => {
    preparar({
      rol: "coordinacion",
      estado: "ASIGNADO",
      legajos: [legajo({ revision_tecnico: "SUBSANAR" }), legajo({ id: 102, revision_tecnico: "SUBSANADO" })],
    });
    m.asignaciones.mockResolvedValue([
      { id: 1, tecnico: { id: 9, nombre: "Laura Méndez" }, fecha_asignacion: "2026-10-08T10:00:00-03:00", activa: true },
      { id: 2, tecnico: { id: 8, nombre: "Pedro Viejo" }, fecha_asignacion: "2026-10-01T10:00:00-03:00", activa: false },
    ]);
    montar();

    const panel = within(await screen.findByRole("region", { name: "Datos generales" }));
    expect(await panel.findByText("Laura Méndez")).toBeInTheDocument();
    expect(panel.queryByText(/Pedro Viejo/)).toBeNull();
    expect(panel.getByText("2 personas · 1 a subsanar · 1 subsanado")).toBeInTheDocument();
    expect(panel.getByText(/Pcia · 07\/10\/2026/)).toBeInTheDocument();
    expect(panel.getByRole("button", { name: "Descargar Excel original" })).toBeInTheDocument();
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
    expect(within(tabla).getByText("1 archivo")).toBeInTheDocument();
    expect(within(tabla).getByText("#101")).toBeInTheDocument();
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

  it("Ver legajo abre la página del legajo", async () => {
    preparar({ rol: "tecnico", estado: "ASIGNADO" });
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Ver legajo 101" }));
    expect(await screen.findByText("Página del legajo")).toBeInTheDocument();
  });

  it("sin legajos: subtítulo y aviso, sin buscador ni tabla", async () => {
    preparar({ rol: "provincia", estado: "EN_ESPERA", legajos: [] });
    montar();

    expect(await screen.findByText("Este expediente no tiene legajos cargados.")).toBeInTheDocument();
    expect(screen.getByText("Sin legajos")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Legajos del expediente" })).toBeNull();
  });

  it("la observación de un legajo con documentación incompleta dice qué falta", async () => {
    preparar({
      rol: "provincia",
      estado: "EN_ESPERA",
      legajos: [
        legajo({
          archivos_ok: false,
          archivos: [
            { slot: 1, campo: "archivo1", etiqueta: "la negativa ANSES", cargado: false, url: null },
          ] as unknown as Legajo["archivos"],
        }),
      ],
    });
    montar();

    expect(await screen.findByText("Falta la negativa ANSES.")).toBeInTheDocument();
    expect(screen.getByText("1 persona · 1 con documentación incompleta")).toBeInTheDocument();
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

it("al abrir el detalle confirma solo las novedades de la respuesta", async () => {
  preparar({ rol: "provincia", estado: "FINALIZADO" });
  m.obtener.mockResolvedValue({
    ...(await m.obtener()),
    novedades_pendientes: [21, 30],
  });
  montar();
  await waitFor(() => expect(m.leerNovedades).toHaveBeenCalledWith(5, [21, 30]));
});

describe("Contrato de cierre y lectura por rol y estado", () => {
  for (const rol of ["provincia", "coordinacion", "tecnico"] as const) {
    for (const estado of ["CREADO", "EN_ESPERA", "ASIGNADO", "PROCESO_DE_CRUCE", "CRUCE_FINALIZADO", "FINALIZADO"]) {
      it(`${rol}/${estado}: acciones de cierre, reapertura y descarga`, async () => {
        preparar({ rol, estado });
        montar();
        await screen.findByText("EX-2026-1-APN-DDNAYF#MCH");
        expect(!!screen.queryByRole("button", { name: "Finalizar expediente" })).toBe(rol !== "provincia" && estado === "CRUCE_FINALIZADO");
        expect(!!screen.queryByRole("button", { name: "Reabrir expediente" })).toBe(rol === "coordinacion" && estado === "FINALIZADO");
        expect(!!screen.queryByRole("button", { name: "Nómina SINTyS" })).toBe(rol !== "provincia" && estado === "ASIGNADO");
        expect(!!screen.queryByRole("button", { name: "Nómina de aprobados" })).toBe(rol !== "provincia" && ["CRUCE_FINALIZADO", "FINALIZADO"].includes(estado));
        if (estado === "FINALIZADO") expect(screen.queryByRole("button", { name: "Subir Excel de cruce" })).toBeNull();
      });
    }
  }
  it("rechaza espacios, recorta el motivo y limpia al cancelar", async () => {
    preparar({ rol: "coordinacion", estado: "FINALIZADO" });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Reabrir expediente" }));
    let dialog = await screen.findByRole("dialog", { name: "Reabrir expediente 5" });
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: " \n\t " } });
    expect(within(dialog).getByRole("button", { name: "Reabrir expediente" })).toBeDisabled();
    expect(m.reabrir).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "  Revisión pendiente  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Reabrir expediente" }));
    dialog = await screen.findByRole("dialog", { name: "Reabrir expediente 5" });
    expect(within(dialog).getByRole("textbox")).toHaveValue("");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "  Revisión pendiente  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reabrir expediente" }));
    await waitFor(() => expect(m.reabrir).toHaveBeenCalledWith(5, "Revisión pendiente"));
  });
  it("el SDK envía el motivo y conserva el contrato de respuesta", async () => {
    const { celiaquiaApi } = await import("../../../../packages/api/src/celiaquia");
    const closed = { detail: "Expediente finalizado.", expediente: { id: 5, estado: "FINALIZADO" } };
    const opened = { detail: "Expediente reabierto.", expediente: { id: 5, estado: "CRUCE_FINALIZADO" } };
    const http = { post: vi.fn().mockResolvedValueOnce({ data: closed }).mockResolvedValueOnce({ data: opened }) };
    const api = celiaquiaApi(http as never);
    expect(await api.expedientes.finalizar(5)).toEqual(closed);
    expect(http.post).toHaveBeenNthCalledWith(1, "expedientes/5/finalizar/");
    expect(await api.expedientes.reabrir(5, "Auditoría")).toEqual(opened);
    expect(http.post).toHaveBeenNthCalledWith(2, "expedientes/5/reabrir/", { motivo: "Auditoría" });
  });
});
