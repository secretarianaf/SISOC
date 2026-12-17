import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import type { Legajo, LegajoDetalle } from "@sisoc/api";

/**
 * Página del legajo (`/expedientes/:id/legajos/:legajoId`): encabezado con Volver y las
 * acciones por rol, una tarjeta por sección y la vuelta al expediente.
 */

const m = vi.hoisted(() => ({
  sesion: vi.fn(),
  obtener: vi.fn(),
  legajo: vi.fn(),
  revisar: vi.fn(),
  comentarios: vi.fn(),
  crearComentarioTecnico: vi.fn(),
  catalogoComentarios: vi.fn(),
  motivoPreview: vi.fn(),
  responderRenaper: vi.fn(),
}));

vi.mock("../api", () => ({
  api: {
    sesion: { obtener: m.sesion },
    expedientes: { obtener: m.obtener },
    legajos: {
      obtener: m.legajo,
      revisar: m.revisar,
      comentarios: m.comentarios,
      crearComentarioTecnico: m.crearComentarioTecnico,
      catalogoComentariosTecnicos: m.catalogoComentarios,
      motivoPreview: m.motivoPreview,
      responderSubsanacionRenaper: m.responderRenaper,
      validarRenaper: vi.fn(),
    },
  },
}));

const { LegajoPage } = await import("../pages/LegajoPage");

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
      { slot: 1, campo: "archivo1", etiqueta: "Biopsia", cargado: true, url: "https://sisoc.test/media/biopsia.pdf" },
    ],
    revision_tecnico: "SUBSANADO",
    resultado_sintys: "SIN_CRUCE",
    estado_cupo: "NO_EVAL",
    es_titular_activo: false,
    estado_validacion_renaper: 0,
    subsanacion_motivo: "Falta la constancia médica",
    subsanacion_solicitada_en: "2026-10-20T10:00:00-03:00",
    subsanacion_enviada_en: "2026-10-28T10:00:00-03:00",
    creado_en: "2026-10-07T10:00:00-03:00",
    modificado_en: "2026-10-08T10:00:00-03:00",
    ...extra,
  }) as Legajo;

const preparar = (
  rol: "provincia" | "coordinacion" | "tecnico",
  estado: string,
  extra: Partial<Legajo> = {},
  lista: Legajo[] = [legajo(extra)],
) => {
  m.sesion.mockResolvedValue({ id: 1, nombre: "Ana", rol, provincia: null, accesos: {} });
  m.obtener.mockResolvedValue({ id: 5, estado, provincia: "Corrientes", legajos_total: lista.length });
  m.legajo.mockResolvedValue(lista[0]);
};

const montar = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DsThemeProvider>
        <SnackbarProvider>
          <MemoryRouter initialEntries={["/expedientes/5/legajos/101"]}>
            <Routes>
              <Route path="/expedientes/:id/legajos/:legajoId" element={<LegajoPage />} />
              <Route path="/expedientes/:id" element={<p>Detalle del expediente</p>} />
            </Routes>
          </MemoryRouter>
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

const nombresDeBotones = () => screen.queryAllByRole("button").map((b) => b.textContent?.trim());

beforeEach(() => {
  vi.clearAllMocks();
  m.revisar.mockResolvedValue({});
  m.crearComentarioTecnico.mockResolvedValue({});
  m.catalogoComentarios.mockResolvedValue([
    { tipo: "RENAPER", etiqueta: "RENAPER", observaciones: [{ codigo: "OTROS", texto: "Otros", libre: true }] },
    {
      tipo: "ANSES",
      etiqueta: "ANSES",
      observaciones: [
        { codigo: "ANSES_REGISTRA_OBRA_SOCIAL", texto: "Según CODEM, registra Obra Social.", libre: false },
        { codigo: "OTROS", texto: "Otros", libre: true },
      ],
    },
    { tipo: "CONDICION_DIAGNOSTICA", etiqueta: "Condición diagnóstica", observaciones: [{ codigo: "OTROS", texto: "Otros", libre: true }] },
  ]);
  m.responderRenaper.mockResolvedValue({ detalle: "Respuesta a la subsanación de RENAPER enviada correctamente." });
  m.comentarios.mockResolvedValue([
    {
      id: 1,
      comentario: "El documento no corresponde",
      usuario: { id: 3, nombre: "Laura Méndez" },
      fecha_creacion: "2026-10-20T11:20:00-03:00",
      es_interno: false,
      tipo_documento_display: "Condición diagnóstica",
    },
    {
      id: 2,
      comentario: "Sin observaciones.",
      usuario: { id: 3, nombre: "Laura Méndez" },
      fecha_creacion: "2026-10-20T11:18:00-03:00",
      es_interno: true,
      tipo_documento_display: "ANSES",
    },
  ]);
  m.motivoPreview.mockResolvedValue({
    tiene_observaciones: true,
    opciones: [{ id: 11, etiqueta: "ANSES: negativa vencida", pendiente: true }],
  });
});

describe("Encabezado del legajo", () => {
  it("lleva Volver al expediente, el nombre, el estado y el subtítulo", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();

    expect(await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/expedientes/5");
    expect(screen.getAllByText("Subsanado").length).toBeGreaterThan(0);
    expect(screen.getByText("Legajo 101 · Expediente 5 · CUIL 27-28441963-1")).toBeInTheDocument();
  });

  it.each(["coordinacion", "tecnico"] as const)(
    "%s: acciones en el orden de Figma (RENAPER, Rechazar, Pedir subsanación, Aprobar)",
    async (rol) => {
      preparar(rol, "ASIGNADO");
      montar();
      await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" });

      const nombres = nombresDeBotones();
      const orden = ["Validar RENAPER", "Rechazar", "Pedir subsanación", "Aprobar"].map((n) => nombres.indexOf(n));
      expect(orden.every((i) => i >= 0)).toBe(true);
      expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    },
  );

  it("provincia no ve acciones de revisión", async () => {
    preparar("provincia", "ASIGNADO");
    montar();
    await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" });

    const nombres = nombresDeBotones();
    for (const n of ["Validar RENAPER", "Rechazar", "Pedir subsanación", "Aprobar"]) expect(nombres).not.toContain(n);
  });

  it("un legajo ya aprobado deja solo Validar RENAPER", async () => {
    preparar("coordinacion", "CRUCE_FINALIZADO", { revision_tecnico: "APROBADO" });
    montar();
    await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" });

    expect(nombresDeBotones()).toContain("Validar RENAPER");
    expect(nombresDeBotones()).not.toContain("Aprobar");
  });

  it("pide el legajo por su id, sin recorrer las páginas del expediente", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();

    expect(await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" })).toBeInTheDocument();
    expect(m.legajo).toHaveBeenCalledTimes(1);
    expect(m.legajo).toHaveBeenCalledWith(101);
  });

  it("avisa cuando el legajo no pertenece al expediente", async () => {
    preparar("tecnico", "ASIGNADO", { expediente_id: 9 });
    montar();

    expect(await screen.findByText("Legajo no encontrado")).toBeInTheDocument();
  });
});

describe("Secciones del legajo para Nación", () => {
  it("dibuja una tarjeta por sección, en el orden de Figma", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" });

    const titulos = (await screen.findAllByRole("heading", { level: 2 })).map((h) => h.textContent);
    expect(titulos).toEqual([
      "Estado del legajo",
      "Historial de subsanación",
      "Comentarios técnicos",
      "Documentación",
      "Datos personales",
    ]);
    expect(screen.getByText(/Próximo paso: revisá la respuesta de la provincia del 28\/10\/2026/)).toBeInTheDocument();
  });

  it("estado: las cinco dimensiones con su detalle", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    const estado = await screen.findByRole("region", { name: "Estado del legajo" });

    for (const t of ["Revisión técnica", "Documentación", "Identidad (RENAPER)", "Cruce SINTyS", "Cupo"]) {
      expect(within(estado).getByText(t)).toBeInTheDocument();
    }
    expect(within(estado).getByText("Respuesta del 28/10/2026")).toBeInTheDocument();
    expect(within(estado).getByText("1 de 1 archivos")).toBeInTheDocument();
    expect(within(estado).getByText("Validada antes de aprobar")).toBeInTheDocument();
    expect(within(estado).getByText("Se cruza al subir el Excel de cruce")).toBeInTheDocument();
    expect(within(estado).getByText("Se asigna en el cruce")).toBeInTheDocument();
  });

  it("historial: el más reciente primero", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    const historial = await screen.findByRole("region", { name: "Historial de subsanación" });

    const items = within(historial).getAllByText(/· \d{2}\/\d{2}\/\d{4}$/).map((e) => e.textContent);
    expect(items).toEqual(["Respuesta de la provincia · 28/10/2026", "Subsanación pedida · 20/10/2026"]);
    expect(within(historial).getByText("Falta la constancia médica")).toBeInTheDocument();
  });

  it("comentarios: Publicado e Interno, con autor y fecha", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    const seccion = await screen.findByRole("region", { name: "Comentarios técnicos" });

    expect(await within(seccion).findByText("Publicado")).toBeInTheDocument();
    expect(within(seccion).getByText("Interno")).toBeInTheDocument();
    expect(within(seccion).getByText("Condición diagnóstica")).toBeInTheDocument();
  });

  it("documentación: etiqueta, nombre del archivo y Ver archivo", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    const seccion = await screen.findByRole("region", { name: "Documentación" });

    expect(within(seccion).getByText("Biopsia")).toBeInTheDocument();
    expect(within(seccion).getByText("biopsia.pdf")).toBeInTheDocument();
    expect(within(seccion).getByRole("link", { name: "Ver archivo" })).toBeInTheDocument();
  });
});

describe("Agregar comentario", () => {
  it("lo ve Nación con el expediente asignado y crea el comentario técnico", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar comentario" }));

    const dialogo = await screen.findByRole("dialog");
    fireEvent.mouseDown(within(dialogo).getByLabelText(/Tipo de documento/));
    fireEvent.click(await screen.findByRole("option", { name: "ANSES" }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Agregar comentario" }));

    await waitFor(() =>
      expect(m.crearComentarioTecnico).toHaveBeenCalledWith(101, { tipo_documento: "ANSES", tiene_observaciones: "NO" }),
    );
  });

  it("con observaciones ofrece las respuestas precargadas del tipo y envía el código elegido", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar comentario" }));

    const dialogo = await screen.findByRole("dialog");
    fireEvent.mouseDown(within(dialogo).getByLabelText(/Tipo de documento/));
    fireEvent.click(await screen.findByRole("option", { name: "ANSES" }));
    fireEvent.mouseDown(within(dialogo).getByLabelText("¿Tiene observaciones?"));
    fireEvent.click(await screen.findByRole("option", { name: "Sí" }));

    const confirmar = within(dialogo).getByRole("button", { name: "Agregar comentario" });
    expect(confirmar).toBeDisabled();
    fireEvent.mouseDown(await within(dialogo).findByLabelText(/Respuesta precargada/));
    fireEvent.click(await screen.findByRole("option", { name: "Según CODEM, registra Obra Social." }));

    expect(within(dialogo).queryByLabelText(/Observación/)).toBeNull();
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(m.crearComentarioTecnico).toHaveBeenCalledWith(101, {
        tipo_documento: "ANSES",
        tiene_observaciones: "SI",
        observacion_codigo: "ANSES_REGISTRA_OBRA_SOCIAL",
      }),
    );
  });

  it("la lista de respuestas precargadas no es más ancha que el campo", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar comentario" }));

    const dialogo = await screen.findByRole("dialog");
    fireEvent.mouseDown(within(dialogo).getByLabelText(/Tipo de documento/));
    fireEvent.click(await screen.findByRole("option", { name: "ANSES" }));
    fireEvent.mouseDown(within(dialogo).getByLabelText("¿Tiene observaciones?"));
    fireEvent.click(await screen.findByRole("option", { name: "Sí" }));
    fireEvent.mouseDown(await within(dialogo).findByLabelText(/Respuesta precargada/));

    // El menú de MUI fija min-width = ancho del campo. Con width 0 el papel no
    // crece con el texto: queda del ancho del campo y las opciones largas bajan de línea.
    const papel = (await screen.findByRole("listbox")).closest(".MuiPaper-root") as HTMLElement;
    expect(getComputedStyle(papel).width).toBe("0px");
  });

  it("elegir «Otros» muestra el texto libre y lo exige", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar comentario" }));

    const dialogo = await screen.findByRole("dialog");
    fireEvent.mouseDown(within(dialogo).getByLabelText(/Tipo de documento/));
    fireEvent.click(await screen.findByRole("option", { name: "ANSES" }));
    fireEvent.mouseDown(within(dialogo).getByLabelText("¿Tiene observaciones?"));
    fireEvent.click(await screen.findByRole("option", { name: "Sí" }));
    fireEvent.mouseDown(await within(dialogo).findByLabelText(/Respuesta precargada/));
    fireEvent.click(await screen.findByRole("option", { name: "Otros" }));

    const confirmar = within(dialogo).getByRole("button", { name: "Agregar comentario" });
    expect(confirmar).toBeDisabled();
    fireEvent.change(within(dialogo).getByRole("textbox", { name: /Observación/ }), { target: { value: " falta el dorso " } });
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(m.crearComentarioTecnico).toHaveBeenCalledWith(101, {
        tipo_documento: "ANSES",
        tiene_observaciones: "SI",
        observacion_codigo: "OTROS",
        observacion_libre: "falta el dorso",
      }),
    );
  });

  it("no se ofrece cuando el estado del expediente no lo permite", async () => {
    preparar("tecnico", "RECEPCIONADO");
    montar();
    await screen.findByRole("region", { name: "Comentarios técnicos" });

    expect(screen.queryByRole("button", { name: "Agregar comentario" })).toBeNull();
  });
});

describe("Decisiones", () => {
  it("aprobar sin RENAPER exige justificación, avisa y vuelve al expediente", async () => {
    preparar("tecnico", "ASIGNADO");
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));

    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("¿Aprobar el legajo 101?")).toBeInTheDocument();
    expect(within(dialogo).getByText("Antes de aprobar, revisá esto")).toBeInTheDocument();
    const confirmar = within(dialogo).getByRole("button", { name: "Aprobar legajo" });
    expect(confirmar).toBeDisabled();

    fireEvent.change(within(dialogo).getByLabelText(/Justificación/), { target: { value: "Documentación en regla" } });
    fireEvent.click(confirmar);

    await waitFor(() =>
      expect(m.revisar).toHaveBeenCalledWith(101, expect.objectContaining({ accion: "APROBAR", texto_libre: "Documentación en regla" })),
    );
    expect(await screen.findByText("Detalle del expediente")).toBeInTheDocument();
    expect(await screen.findByText("Legajo 101 aprobado")).toBeInTheDocument();
  });

  it("con la identidad validada aprueba sin pedir justificación", async () => {
    preparar("tecnico", "ASIGNADO", { estado_validacion_renaper: 1 });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));

    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).queryByLabelText(/Justificación/)).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Aprobar legajo" }));

    await waitFor(() => expect(m.revisar).toHaveBeenCalledWith(101, expect.objectContaining({ accion: "APROBAR" })));
  });
});

describe("Legajo a subsanar, vista de la provincia", () => {
  it("observaciones, datos, documentación original y tu respuesta, con el pie fuera de la tarjeta", async () => {
    preparar("provincia", "ASIGNADO", { revision_tecnico: "SUBSANAR", subsanacion_enviada_en: null });
    montar();
    await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" });

    const titulos = (await screen.findAllByRole("heading", { level: 2 })).map((h) => h.textContent);
    expect(titulos).toEqual(["Observaciones", "Datos personales", "Documentación original", "Tu respuesta"]);
    expect(screen.getByText("Falta la constancia médica")).toBeInTheDocument();

    const tarjeta = screen.getByRole("region", { name: "Tu respuesta" });
    expect(within(tarjeta).queryByRole("button", { name: /Confirmar subsanación/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmar subsanación" })).toBeDisabled();
  });

  it("Cancelar vuelve al expediente", async () => {
    preparar("provincia", "ASIGNADO", { revision_tecnico: "SUBSANAR", subsanacion_enviada_en: null });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    expect(await screen.findByText("Detalle del expediente")).toBeInTheDocument();
  });
});

describe("Subsanación RENAPER independiente", () => {
  it("muestra una tarjeta de identidad separada y responde sin ocultar la técnica pendiente", async () => {
    preparar("provincia", "ASIGNADO", {
      revision_tecnico: "SUBSANAR",
      subsanacion_enviada_en: null,
      estado_validacion_renaper: 3,
      subsanacion_tipo: "RENAPER",
      subsanacion_motivo: "Texto RENAPER heredado que no debe duplicarse como técnico",
      subsanacion_renaper_motivo: "Motivo RENAPER",
      subsanacion_renaper_comentario: null,
      subsanacion_renaper_archivo: null,
      puede_responder_subsanacion_renaper: true,
      tiene_subsanacion_tecnica_activa: true,
      subsanacion_tecnica_motivo: "Motivo técnico independiente",
    } as Partial<LegajoDetalle>);
    montar();
    await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" });

    const identidad = screen.getByRole("region", { name: "Subsanación RENAPER" });
    expect(within(identidad).getByText("Motivo RENAPER")).toBeInTheDocument();
    expect(within(identidad).getByText("Respuesta de la provincia")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Observaciones" })).toHaveTextContent("Motivo técnico independiente");
    expect(screen.queryByText("Texto RENAPER heredado que no debe duplicarse como técnico")).toBeNull();
    expect(screen.getByText(/Próximo paso/)).toBeInTheDocument();

    fireEvent.change(within(identidad).getByRole("textbox", { name: "Comentario de respuesta" }), {
      target: { value: "Respuesta a RENAPER" },
    });
    fireEvent.click(within(identidad).getByRole("button", { name: "Enviar respuesta" }));
    await waitFor(() =>
      expect(m.responderRenaper).toHaveBeenCalledWith(101, {
        comentario: "Respuesta a RENAPER",
        archivo: undefined,
      }),
    );
  });

  it("RENAPER solo no dibuja una solicitud técnica ni un siguiente paso técnico genérico", async () => {
    preparar("provincia", "ASIGNADO", {
      revision_tecnico: "SUBSANAR",
      subsanacion_enviada_en: null,
      estado_validacion_renaper: 3,
      subsanacion_tipo: "RENAPER",
      subsanacion_motivo: "Motivo RENAPER heredado",
      subsanacion_renaper_motivo: "Motivo RENAPER",
      subsanacion_renaper_comentario: null,
      subsanacion_renaper_archivo: null,
      puede_responder_subsanacion_renaper: true,
      tiene_subsanacion_tecnica_activa: false,
      subsanacion_tecnica_motivo: null,
    } as Partial<LegajoDetalle>);
    montar();

    const identidad = await screen.findByRole("region", { name: "Subsanación RENAPER" });
    expect(within(identidad).getByText("Motivo RENAPER")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Observaciones" })).toBeNull();
    expect(screen.queryByText(/Próximo paso/)).toBeNull();
  });
});

describe("Legajo en espera, vista de la provincia", () => {
  it("datos y documentación editable, con Eliminar legajo en el encabezado", async () => {
    preparar("provincia", "EN_ESPERA", { revision_tecnico: "PENDIENTE", archivos_ok: false, archivos: [
      { slot: 1, campo: "archivo1", etiqueta: "Negativa ANSES", cargado: false, url: "" },
    ] });
    const { container } = montar();
    await screen.findByRole("heading", { level: 1, name: "Mariela Acosta" });

    expect(nombresDeBotones()).toContain("Eliminar legajo");
    expect(container.querySelector('input[type="file"]')).not.toBeNull();
    expect(screen.getByText("Próximo paso: cargá la documentación que falta")).toBeInTheDocument();
  });
});

it("Nación ve el motivo técnico activo aparte del pedido posterior de RENAPER", async () => {
  preparar("coordinacion", "ASIGNADO", {
    revision_tecnico: "SUBSANAR",
    estado_validacion_renaper: 3,
    subsanacion_tipo: "RENAPER",
    subsanacion_motivo: "Corregir la identidad",
    subsanacion_renaper_motivo: "Corregir la identidad",
    subsanacion_tecnica_motivo: "Completar la documentación técnica",
    tiene_subsanacion_tecnica_activa: true,
    puede_responder_subsanacion_renaper: false,
  } as Partial<LegajoDetalle>);
  montar();

  const renaper = await screen.findByRole("region", { name: "Subsanación RENAPER" });
  expect(within(renaper).getByText("Corregir la identidad")).toBeInTheDocument();
  const tecnico = screen.getByRole("region", { name: "Historial de subsanación" });
  expect(within(tecnico).getByText("Completar la documentación técnica")).toBeInTheDocument();
  expect(within(tecnico).queryByText("Corregir la identidad")).not.toBeInTheDocument();
});

it("un pedido exclusivamente RENAPER no crea un evento técnico", async () => {
  preparar("tecnico", "ASIGNADO", {
    revision_tecnico: "SUBSANAR",
    estado_validacion_renaper: 3,
    subsanacion_solicitada_en: null,
    subsanacion_enviada_en: null,
    subsanacion_tipo: "RENAPER",
    subsanacion_motivo: "Corregir la identidad",
    subsanacion_renaper_motivo: "Corregir la identidad",
    subsanacion_tecnica_motivo: null,
    tiene_subsanacion_tecnica_activa: false,
  } as Partial<LegajoDetalle>);
  montar();

  const renaper = await screen.findByRole("region", { name: "Subsanación RENAPER" });
  expect(within(renaper).getByText("Corregir la identidad")).toBeInTheDocument();
  const tecnico = screen.getByRole("region", { name: "Historial de subsanación" });
  expect(within(tecnico).queryByText("Corregir la identidad")).not.toBeInTheDocument();
  expect(within(tecnico).getByText("Todavía no se pidió ninguna subsanación.")).toBeInTheDocument();
});
