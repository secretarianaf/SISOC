import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";

/**
 * Tramo final del flujo: asignar técnico, validar con RENAPER y responder una
 * subsanación. Estaban en Django y faltaban en React.
 */

const validarRenaper = vi.fn().mockResolvedValue({
  success: true,
  ciudadano_nombre: "Ana Perez",
  documento: "27254145751",
  datos_provincia: { nombre: "Ana", apellido: "Perez" },
  datos_renaper: { nombre: "ANA", apellido: "Perez" },
  datos_ejemplar: {},
});
const guardarValidacionRenaper = vi
  .fn()
  .mockResolvedValue({ detail: "Validación Renaper guardada: Aceptado" });
const responderSubsanacion = vi
  .fn()
  .mockResolvedValue({ detail: "Archivos cargados." });
const confirmarSubsanacion = vi
  .fn()
  .mockResolvedValue({ id: 9, revision_tecnico: "SUBSANADO" });
const motivoPreview = vi.fn().mockResolvedValue({
  tiene_observaciones: true,
  opciones: [{ id: 11, etiqueta: "ANSES: certificación vencida", pendiente: false }],
});
const tecnicos = vi
  .fn()
  .mockResolvedValue([{ id: 3, nombre: "Lopez, Juan" }]);
const asignarTecnico = vi.fn().mockResolvedValue({});

vi.mock("../api", () => ({
  api: {
    legajos: {
      validarRenaper,
      guardarValidacionRenaper,
      responderSubsanacion,
      confirmarSubsanacion,
      motivoPreview,
    },
    expedientes: { tecnicos, asignarTecnico, desasignarTecnico: vi.fn() },
  },
}));

const { ValidacionRenaper } = await import("../componentes/ValidacionRenaper");
const { RespuestaSubsanacion } = await import(
  "../componentes/RespuestaSubsanacion"
);
const { AsignacionTecnico } = await import("../componentes/AsignacionTecnico");

const envolver = (nodo: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DsThemeProvider>
        <SnackbarProvider>{nodo}</SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

describe("ValidacionRenaper", () => {
  const consultar = async () => {
    envolver(<ValidacionRenaper legajoId={9} expedienteId={4} />);
    fireEvent.click(screen.getByRole("button", { name: /Validar RENAPER/ }));
    return screen.findByRole("dialog");
  };

  it("consulta primero y recién después deja aceptar la identidad", async () => {
    envolver(<ValidacionRenaper legajoId={9} expedienteId={4} />);

    // Sin consultar no hay nada que aceptar.
    expect(screen.queryByRole("button", { name: "Aceptar identidad" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Validar RENAPER/ }));

    const modal = await screen.findByRole("dialog");
    expect(within(modal).getByText(/Validación RENAPER · Ana Perez/)).toBeInTheDocument();
    expect(within(modal).getByRole("button", { name: "Aceptar identidad" })).toBeEnabled();
    expect(within(modal).getByRole("button", { name: "Cerrar" })).toBeEnabled();
  });

  it("muestra lado a lado lo cargado y lo que devuelve RENAPER, con el resultado en texto", async () => {
    const modal = await consultar();

    // Nombre: "Ana" contra "ANA" coincide; el apellido también.
    expect(within(modal).getByText("ANA")).toBeInTheDocument();
    expect(within(modal).getAllByText("Coincide")).toHaveLength(2);
    expect(within(modal).queryByText("Difiere")).toBeNull();
  });

  it("marca como Difiere el campo que no coincide", async () => {
    validarRenaper.mockResolvedValueOnce({
      success: true,
      ciudadano_nombre: "Ana Perez",
      documento: "27254145751",
      datos_provincia: { nombre: "Ana", apellido: "Perez" },
      datos_renaper: { nombre: "Ana", apellido: "Peres" },
      datos_ejemplar: {},
    });
    const modal = await consultar();

    expect(within(modal).getAllByText("Difiere")).toHaveLength(1);
    expect(within(modal).getAllByText("Coincide")).toHaveLength(1);
  });

  it("aceptar la identidad la guarda como correcta y avisa", async () => {
    const modal = await consultar();
    fireEvent.click(within(modal).getByRole("button", { name: "Aceptar identidad" }));

    await waitFor(() =>
      expect(guardarValidacionRenaper).toHaveBeenCalledWith(9, "1"),
    );
    expect(
      await screen.findByText(
        "Identidad de Ana Perez aceptada: quedó guardada en el legajo",
      ),
    ).toBeInTheDocument();
  });
});

describe("RespuestaSubsanacion", () => {
  const adjuntar = (container: HTMLElement, archivo: File, indice = 0) => {
    const input = container.querySelectorAll('input[type="file"]')[indice];
    Object.defineProperty(input, "files", { value: [archivo], configurable: true });
    fireEvent.change(input);
  };

  it("no deja confirmar sin adjuntar: el back lo rechaza igual", () => {
    envolver(<RespuestaSubsanacion legajoId={9} expedienteId={4} />);

    expect(screen.getByRole("button", { name: /Confirmar subsanación/ })).toBeDisabled();
  });

  it("sube cada respuesta con su descripción y después confirma la subsanación", async () => {
    // Subir la evidencia no cambia el estado: sin confirmar el legajo seguía
    // en SUBSANAR y no se podía aprobar ni rechazar.
    const { container } = envolver(
      <RespuestaSubsanacion legajoId={9} expedienteId={4} />,
    );
    const frente = new File(["x"], "frente.pdf", { type: "application/pdf" });
    adjuntar(container, frente);
    fireEvent.change(screen.getByLabelText("Descripción"), {
      target: { value: "Dorso escaneado" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar subsanación/ }));

    await waitFor(() =>
      expect(responderSubsanacion).toHaveBeenCalledWith(9, [frente], {
        descripcion: "Dorso escaneado",
        observacion_id: undefined,
      }),
    );
    await waitFor(() => expect(confirmarSubsanacion).toHaveBeenCalledWith(9));
    expect(
      await screen.findByText("Subsanación del legajo 9 confirmada"),
    ).toBeInTheDocument();
  });

  it("apila varios archivos y manda uno por respuesta", async () => {
    responderSubsanacion.mockClear();
    const { container } = envolver(
      <RespuestaSubsanacion legajoId={9} expedienteId={4} />,
    );
    const a = new File(["x"], "frente.pdf", { type: "application/pdf" });
    const b = new File(["y"], "dorso.pdf", { type: "application/pdf" });
    adjuntar(container, a, 0);
    fireEvent.click(screen.getByRole("button", { name: /Agregar archivo/ }));
    adjuntar(container, b, 1);

    fireEvent.click(screen.getByRole("button", { name: /Confirmar subsanación/ }));

    await waitFor(() => expect(responderSubsanacion).toHaveBeenCalledTimes(2));
    expect(responderSubsanacion).toHaveBeenNthCalledWith(1, 9, [a], expect.anything());
    expect(responderSubsanacion).toHaveBeenNthCalledWith(2, 9, [b], expect.anything());
  });

  it("si falla la subida N, el reintento sube solo lo que falta y confirma una vez", async () => {
    responderSubsanacion.mockReset();
    confirmarSubsanacion.mockClear();
    responderSubsanacion
      .mockResolvedValueOnce({}) // a: sube
      .mockRejectedValueOnce(new Error("Sin conexión")) // b: falla
      .mockResolvedValue({}); // reintento
    const { container } = envolver(<RespuestaSubsanacion legajoId={9} expedienteId={4} />);
    const a = new File(["x"], "a.pdf", { type: "application/pdf" });
    const b = new File(["y"], "b.pdf", { type: "application/pdf" });
    const c = new File(["z"], "c.pdf", { type: "application/pdf" });
    adjuntar(container, a, 0);
    fireEvent.click(screen.getByRole("button", { name: /Agregar archivo/ }));
    adjuntar(container, b, 1);
    fireEvent.click(screen.getByRole("button", { name: /Agregar archivo/ }));
    adjuntar(container, c, 2);

    fireEvent.click(screen.getByRole("button", { name: /Confirmar subsanación/ }));

    // Dice qué se subió y qué no, en lenguaje simple, y no confirma.
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("a.pdf");
    expect(alerta).toHaveTextContent("b.pdf");
    expect(alerta).toHaveTextContent("c.pdf");
    expect(alerta).toHaveTextContent(/ya se subió/i);
    expect(alerta).toHaveTextContent(/no se pudo subir/i);
    expect(confirmarSubsanacion).not.toHaveBeenCalled();
    expect(responderSubsanacion).toHaveBeenCalledTimes(2);

    // Reintento: el formulario sigue con los tres archivos y solo se suben b y c.
    fireEvent.click(screen.getByRole("button", { name: /Confirmar subsanación/ }));
    await waitFor(() => expect(confirmarSubsanacion).toHaveBeenCalledTimes(1));
    expect(responderSubsanacion).toHaveBeenCalledTimes(4);
    expect(responderSubsanacion).toHaveBeenNthCalledWith(3, 9, [b], expect.anything());
    expect(responderSubsanacion).toHaveBeenNthCalledWith(4, 9, [c], expect.anything());
  });

  it("limita la descripción a 255 caracteres", () => {
    envolver(<RespuestaSubsanacion legajoId={9} expedienteId={4} />);

    expect(screen.getByLabelText("Descripción")).toHaveAttribute("maxlength", "255");
    expect(screen.getByText("Hasta 255 caracteres")).toBeInTheDocument();
  });
});

describe("AsignacionTecnico", () => {
  it("avisa cuando no hay técnico, porque bloquea la revisión", async () => {
    envolver(<AsignacionTecnico expedienteId={4} asignaciones={[]} />);
    expect(screen.getByText("Sin asignar")).toBeInTheDocument();
  });

  it("asigna el técnico elegido", async () => {
    envolver(<AsignacionTecnico expedienteId={4} asignaciones={[]} />);

    const select = await screen.findByLabelText("Técnico");
    fireEvent.mouseDown(select);
    fireEvent.click(await screen.findByText("Lopez, Juan"));
    fireEvent.click(screen.getByRole("button", { name: "Asignar" }));

    await waitFor(() => expect(asignarTecnico).toHaveBeenCalledWith(4, 3));
  });
});
