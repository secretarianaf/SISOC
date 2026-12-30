import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import type { ArchivoLegajo } from "@sisoc/api";

/**
 * Carga de documentación por persona.
 *
 * Se habilita una vez procesado el Excel: recién ahí existen los legajos. Qué
 * slots pide cada uno depende del rol y lo decide el back, así que el
 * componente no asume cuáles son ni cuántos.
 */

const subirArchivo = vi.fn().mockResolvedValue([]);
vi.mock("../api", () => ({ api: { legajos: { subirArchivo } } }));

const { ArchivosLegajo } = await import("../componentes/ArchivosLegajo");

const archivos: ArchivoLegajo[] = [
  {
    slot: 2,
    campo: "archivo2",
    etiqueta: "DNI (foto) o partida de nacimiento",
    cargado: true,
    url: "https://sisoc.test/media/dni.pdf",
  },
  {
    slot: 3,
    campo: "archivo3",
    etiqueta: "Certificacion de ANSES",
    cargado: false,
    url: "",
  },
];

const montar = (
  datos: ArchivoLegajo[] = archivos,
  deshabilitado = false,
  soloLectura = false,
  client = new QueryClient(),
) =>
  render(
    <QueryClientProvider client={client}>
      <DsThemeProvider>
        <SnackbarProvider>
          <ArchivosLegajo
            legajoId={9}
            expedienteId={4}
            archivos={datos}
            deshabilitado={deshabilitado}
            soloLectura={soloLectura}
          />
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

describe("ArchivosLegajo", () => {
  it("usa las etiquetas que manda el back, no una lista fija", () => {
    montar();

    expect(screen.getByLabelText(/DNI \(foto\)/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Certificacion de ANSES/)).toBeInTheDocument();
  });

  it("ofrece ver el archivo ya cargado y marca el que falta", () => {
    montar();

    expect(screen.getByRole("link", { name: "Ver archivo" })).toHaveAttribute(
      "href",
      "https://sisoc.test/media/dni.pdf",
    );
    expect(screen.getByText("Sin cargar")).toBeInTheDocument();
    // Cada slot tiene su campo de archivo, con la etiqueta que manda el back.
    expect(screen.getAllByRole("button", { name: /Seleccionar/ })).toHaveLength(2);
  });

  it("después del envío los originales quedan de solo lectura", () => {
    const { container } = montar(archivos, false, true);

    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByRole("link", { name: "Ver archivo" })).toBeInTheDocument();
    // Etiqueta del tipo, nombre del archivo en negrita y lo que falta, a la vista.
    expect(screen.getByText("DNI (foto) o partida de nacimiento")).toBeInTheDocument();
    expect(screen.getByText("dni.pdf")).toBeInTheDocument();
    expect(screen.getByText("Sin cargar")).toBeInTheDocument();
  });

  it("sube al slot que corresponde, no al primero libre", async () => {
    const { container } = montar();
    const inputs = container.querySelectorAll('input[type="file"]');
    expect(inputs).toHaveLength(2);
    const archivo = new File(["x"], "anses.pdf", { type: "application/pdf" });

    // `files` es de solo lectura en jsdom: hay que definirlo a mano.
    Object.defineProperty(inputs[1], "files", { value: [archivo] });
    fireEvent.change(inputs[1]);

    // `mutate()` dispara la request de forma asincrónica.
    // El segundo input es el del slot 3: subir ahí no puede caer en el slot 2.
    await waitFor(() =>
      expect(subirArchivo).toHaveBeenCalledWith(9, archivo, 3),
    );
  });

  it("al subir, invalida el expediente completo para que el detalle del legajo se refresque", async () => {
    const client = new QueryClient();
    const invalidar = vi.spyOn(client, "invalidateQueries");
    const { container } = montar(archivos, false, false, client);
    const inputs = container.querySelectorAll('input[type="file"]');
    Object.defineProperty(inputs[1], "files", {
      value: [new File(["x"], "anses.pdf", { type: "application/pdf" })],
    });
    fireEvent.change(inputs[1]);

    await waitFor(() =>
      expect(invalidar).toHaveBeenCalledWith({ queryKey: ["expediente", 4] }),
    );
  });

  it("acepta solo los formatos que acepta el back", () => {
    const { container } = montar();
    const input = container.querySelector('input[type="file"]');

    expect(input).toHaveAttribute("accept", ".pdf,.jpg,.jpeg,.png");
  });

  it("no muestra nada si el legajo no pide documentación", () => {
    const { container } = montar([]);
    expect(container).toBeEmptyDOMElement();
  });
});
