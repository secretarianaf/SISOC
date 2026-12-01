import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DsThemeProvider } from "@sisoc/ui/ds";

/**
 * Motivo de subsanación o rechazo (issue #2592).
 *
 * Cada instancia lleva solo las observaciones que se eligen: las que todavía
 * no se comunicaron a la provincia vienen tildadas, el resto no. Lo que se
 * manda al back son los ids, no el texto.
 */

const motivoPreview = vi.fn().mockResolvedValue({
  tiene_observaciones: true,
  opciones: [
    { id: 11, etiqueta: "RENAPER: el DNI no coincide", pendiente: true },
    { id: 12, etiqueta: "ANSES: certificación vencida", pendiente: false },
  ],
});
vi.mock("../api", () => ({ api: { legajos: { motivoPreview } } }));

const { MotivoRevision } = await import("../componentes/MotivoRevision");

const montar = (onConfirmar = vi.fn(), accion: "SUBSANAR" | "RECHAZAR" = "SUBSANAR") => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DsThemeProvider>
        <MotivoRevision
          legajoId={5}
          accion={accion}
          onCancelar={vi.fn()}
          onConfirmar={onConfirmar}
        />
      </DsThemeProvider>
    </QueryClientProvider>,
  );
  return onConfirmar;
};

describe("MotivoRevision", () => {
  it("tilda de entrada solo las observaciones pendientes", async () => {
    montar();

    const pendiente = await screen.findByLabelText("RENAPER");
    expect(pendiente).toBeChecked();
    expect(screen.getByLabelText("ANSES")).not.toBeChecked();
  });

  it("explica cada observación: nueva o ya comunicada, con su detalle", async () => {
    montar();

    expect(await screen.findByText("Nueva: el DNI no coincide")).toBeInTheDocument();
    expect(screen.getByText("Ya comunicada: certificación vencida")).toBeInTheDocument();
  });

  it("rechazar avisa que es definitivo", async () => {
    montar(vi.fn(), "RECHAZAR");

    expect(await screen.findByText("El rechazo es definitivo")).toBeInTheDocument();
  });

  it("manda los ids elegidos y el texto libre", async () => {
    const onConfirmar = montar();

    fireEvent.click(await screen.findByLabelText("ANSES"));
    fireEvent.change(screen.getByLabelText(/Detalle para la provincia/), {
      target: { value: "Revisar la documentación" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Pedir subsanación" }));

    expect(onConfirmar).toHaveBeenCalledWith({
      texto_libre: "Revisar la documentación",
      observaciones_ids: [11, 12],
      documentacion_complementaria: [],
    });
  });

  it("no deja confirmar sin observaciones ni texto", async () => {
    montar();

    fireEvent.click(await screen.findByLabelText("RENAPER"));

    expect(screen.getByRole("button", { name: "Pedir subsanación" })).toBeDisabled();
  });

  it("avisa en el campo Detalle por qué no deja confirmar", async () => {
    montar();

    fireEvent.click(await screen.findByLabelText("RENAPER"));

    expect(
      screen.getByText("Obligatorio si no marcaste ninguna observación."),
    ).toBeInTheDocument();
  });

  it("al abrir, la regla del Detalle es ayuda y no error; pasa a error al desmarcar todo", async () => {
    montar();

    const casilla = await screen.findByLabelText("RENAPER");
    expect(screen.getByLabelText(/Detalle para la provincia/)).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByText("Obligatorio si no marcaste ninguna observación.")).toBeInTheDocument();

    fireEvent.click(casilla);
    expect(screen.getByLabelText(/Detalle para la provincia/)).toHaveAttribute("aria-invalid", "true");
  });

  it("sin observaciones disponibles, al abrir el Detalle no aparece en error", async () => {
    motivoPreview.mockResolvedValueOnce({ tiene_observaciones: false, opciones: [] });
    montar();

    await waitFor(() => expect(motivoPreview).toHaveBeenCalled());
    const detalle = await screen.findByLabelText(/Detalle para la provincia/);
    await waitFor(() => expect(detalle).toHaveAttribute("aria-invalid", "false"));
    expect(screen.getByRole("button", { name: "Pedir subsanación" })).toBeDisabled();
  });

  it("rechazar usa su título y su acción, y confirma con los mismos datos", async () => {
    const onConfirmar = montar(vi.fn(), "RECHAZAR");

    expect(await screen.findByText("Rechazar el legajo 5")).toBeInTheDocument();
    fireEvent.click(await screen.findByLabelText("RENAPER"));
    fireEvent.change(screen.getByLabelText(/Detalle para la provincia/), {
      target: { value: "No corresponde" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rechazar legajo" }));

    expect(onConfirmar).toHaveBeenCalledWith({
      texto_libre: "No corresponde",
      observaciones_ids: [],
      documentacion_complementaria: [],
    });
  });

  it("acepta hasta cinco adjuntos y los manda", async () => {
    const onConfirmar = montar();
    await screen.findByLabelText("RENAPER");
    const archivo = new File(["x"], "nota.pdf", { type: "application/pdf" });

    const input = screen.getByTestId("file-field-input");
    Object.defineProperty(input, "files", { value: [archivo], configurable: true });
    fireEvent.change(input);
    fireEvent.click(screen.getByRole("button", { name: "Pedir subsanación" }));

    expect(onConfirmar).toHaveBeenCalledWith(
      expect.objectContaining({ documentacion_complementaria: [archivo] }),
    );
  });
});
