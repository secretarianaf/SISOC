import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";

const sesionObtener = vi.fn();
const altaExcel = vi.fn(async () => ({
  detail: "Expediente creado y procesado.",
  expediente: { id: 258 },
  resultado: { creados: 24, errores: 0, excluidos: 0, excluidos_detalle: [] },
}));
const previewExcel = vi.fn(async () => ({
  headers: ["documento", "apellido"],
  rows: [{ documento: "30111222", apellido: "Sosa" }],
  total_rows: 1,
  shown_rows: 1,
  preview_token: "vista-previa",
}));

vi.mock("../api", () => ({
  api: {
    sesion: { obtener: sesionObtener },
    expedientes: { altaExcel, previewExcel, plantillaExcel: vi.fn() },
  },
}));

const { ExpedienteFormPage } = await import("../pages/ExpedienteFormPage");

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DsThemeProvider>
        <SnackbarProvider>
          <MemoryRouter initialEntries={["/expedientes/nuevo"]}>
            <Routes>
              <Route path="expedientes/nuevo" element={<ExpedienteFormPage />} />
              <Route path="expedientes/:id" element={<p>Detalle del expediente</p>} />
            </Routes>
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

const excel = (nombre = "legajos.xlsx", bytes = 100) =>
  new File([new Uint8Array(bytes)], nombre, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

const adjuntar = (f: File) =>
  fireEvent.change(screen.getByTestId("file-field-input"), { target: { files: [f] } });

const GDE_OK = "EX-2026-108480391-APN-DDNAYF#MCH";

beforeEach(() => {
  vi.clearAllMocks();
  sesionObtener.mockResolvedValue({ rol: "provincia" });
});

describe("Nuevo expediente", () => {
  it("muestra la ayuda del formato GDE desde el principio", async () => {
    montar();
    expect(await screen.findByText(/Formato GDE, por ejemplo EX-2026-108480391-APN-DDNAYF#MCH/)).toBeInTheDocument();
  });

  it("arma la página como Figma: volver, programa, datos y pie fuera de la tarjeta", async () => {
    montar();

    expect(await screen.findByRole("link", { name: "Volver" })).toHaveAttribute("href", "/expedientes");
    expect(screen.getByText("Celiaquía · nómina de la provincia")).toBeInTheDocument();
    expect(screen.getByText("Datos del expediente")).toBeInTheDocument();
    expect(screen.getByText("Los campos con * son obligatorios.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("EX-AAAA-NNNNNNNNN-APN-REPARTICIÓN")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Aclaraciones sobre la nómina o el expediente")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descargar plantilla" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cancelar" })).toHaveAttribute("href", "/expedientes");
  });

  it("un número que no cumple el formato GDE pasa a error y avisa Revisá 1 campo", async () => {
    montar();
    const numero = await screen.findByLabelText("Número de expediente");
    fireEvent.change(numero, { target: { value: "EX-2026-abc" } });
    fireEvent.blur(numero);

    expect(
      await screen.findByText(/Revisá el formato: EX-año-número-APN-repartición\. Por ejemplo/),
    ).toBeInTheDocument();
    expect(screen.getByText("Revisá 1 campo")).toBeInTheDocument();
    expect(screen.getByText(/El número de expediente no tiene el formato GDE/)).toBeInTheDocument();
    expect(numero).toHaveAttribute("aria-invalid", "true");
  });

  it("un número GDE válido no da error", async () => {
    montar();
    const numero = await screen.findByLabelText("Número de expediente");
    fireEvent.change(numero, { target: { value: GDE_OK } });
    fireEvent.blur(numero);

    await waitFor(() => expect(numero).toHaveAttribute("aria-invalid", "false"));
    expect(screen.queryByText(/Revisá 1 campo/)).not.toBeInTheDocument();
  });

  it("rechaza un archivo que no es .xlsx", async () => {
    montar();
    await screen.findByLabelText("Número de expediente");
    adjuntar(excel("datos.csv"));
    expect(await screen.findByText("El formato del archivo no es válido.")).toBeInTheDocument();
  });

  it("rechaza un archivo de más de 5 MB", async () => {
    montar();
    await screen.findByLabelText("Número de expediente");
    adjuntar(excel("grande.xlsx", 5 * 1024 * 1024 + 1));
    expect(
      await screen.findByText("El archivo supera el tamaño máximo de 5 MB."),
    ).toBeInTheDocument();
  });

  it("Previsualizar Excel está deshabilitado sin archivo y muestra la vista previa con uno", async () => {
    montar();
    const boton = await screen.findByRole("button", { name: "Previsualizar Excel" });
    expect(boton).toBeDisabled();

    adjuntar(excel());

    expect(await screen.findByText("Sosa")).toBeInTheDocument();
    expect(screen.getByText(/legajos\.xlsx · 1 fila · 2 columnas/)).toBeInTheDocument();
    expect(screen.getByText(/Desplazá la tabla hacia los costados/)).toBeInTheDocument();
  });

  it("al adjuntar un Excel válido previsualiza solo y habilita Crear expediente", async () => {
    montar();
    await screen.findByLabelText("Número de expediente");
    const archivoValido = excel("auto.xlsx");
    adjuntar(archivoValido);

    expect(await screen.findByText("Sosa")).toBeInTheDocument();
    expect(previewExcel).toHaveBeenCalledExactlyOnceWith(archivoValido, 50);
    expect(screen.getByRole("button", { name: "Crear expediente" })).toBeEnabled();
  });

  it("un archivo inválido no dispara la vista previa", async () => {
    montar();
    await screen.findByLabelText("Número de expediente");
    adjuntar(excel("datos.csv"));

    expect(await screen.findByText("El formato del archivo no es válido.")).toBeInTheDocument();
    expect(previewExcel).not.toHaveBeenCalled();
    expect(screen.queryByText("Sosa")).not.toBeInTheDocument();
  });

  it("sin archivo, crear marca el campo como obligatorio y no llama a la API", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Crear expediente" }));

    expect(
      (await screen.findAllByText(/Obligatorio\. Excel \(\.xlsx\) de hasta 5 MB/)).length,
    ).toBeGreaterThan(0);
    expect(altaExcel).not.toHaveBeenCalled();
  });

  it("previsualiza el Excel vigente y confirma el alta y el procesamiento en un solo pedido", async () => {
    montar();
    await screen.findByLabelText("Número de expediente");
    adjuntar(excel("primero.xlsx"));
    const confirmar = screen.getByRole("button", { name: "Crear expediente" });
    expect(confirmar).toBeDisabled();

    expect(await screen.findByText("Sosa")).toBeInTheDocument();
    expect(confirmar).toBeEnabled();
    expect(altaExcel).not.toHaveBeenCalled();

    const segundo = excel("segundo.xlsx");
    adjuntar(segundo);
    expect(confirmar).toBeDisabled();
    expect(screen.queryByText("Sosa")).not.toBeInTheDocument();
    expect(await screen.findByText("Sosa")).toBeInTheDocument();
    fireEvent.click(confirmar);

    expect(await screen.findByText("Detalle del expediente")).toBeInTheDocument();
    expect(altaExcel).toHaveBeenCalledExactlyOnceWith({
      numero_expediente: undefined,
      observaciones: undefined,
      excel_masivo: segundo,
      preview_token: "vista-previa",
    });
    expect(await screen.findByText("Expediente 258 creado: se cargaron 24 legajos")).toBeInTheDocument();
  });

  it.each(["coordinacion", "tecnico"])("%s no puede crear expedientes", async (rol) => {
    sesionObtener.mockResolvedValue({ rol });
    montar();

    expect(await screen.findByText("Solo la provincia puede crear expedientes.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear expediente" })).not.toBeInTheDocument();
  });
});
