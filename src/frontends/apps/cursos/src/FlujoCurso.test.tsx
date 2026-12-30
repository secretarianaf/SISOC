// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { ReactElement } from "react";
import { cursosApi } from "@sisoc/api";
import type { BorradorCurso, DetalleCurso } from "@sisoc/api";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import { CursoEditor } from "./CursoEditor";
import { CursoRevision } from "./CursoRevision";
import { CursosLista } from "./CursosLista";
import { CamposDePaso } from "./PasosCurso";
import { MomentoContenido } from "./CursoContenido";
import { HistorialCurso } from "./HistorialCurso";
import { App } from "./App";

const acceso = { nombre: "Operador ficticio", crear: true, editar: true, aprobar: true };
const borrador: BorradorCurso = {
  tipo_curso: "pas", categoria: "PAS", destino_volver: "", nombre_interno: "curso-prueba",
  prefijo_constancia: "PAS", titulo: "Curso de prueba", descripcion: "Bajada",
  puntos: 20, presentacion: "Bienvenida", imagen_portada: null, objetivos: ["Objetivo"],
  recorrido: [], mapa_recorrido_pdf: null, modulos: [], video_integrador: "",
  minimo_aciertos: 1,
  preguntas: [{ id: "pregunta", tipo: "simple", enunciado: "¿Qué opción es correcta?", opciones: ["Una", "Otra"], correctas: [1] }],
  encuesta_cierre: {
    titulo: "Encuesta", bajada: "", preguntas: [
      { id: "pregunta-encuesta", tipo: "seleccion", enunciado: "¿Qué parte te sirvió?", opciones: ["Guía", "Video"] },
    ],
  },
  constancia: { condicion: "evaluacion", texto: "Constancia" }, nota_aprobacion: "",
};
const curso: DetalleCurso = {
  id: 42, revision: 1, estado: "pendiente", estado_flujo: "pendiente", tiene_publicacion: false, publicado_en: null, ocultado_en: null, estado_publicacion: "sin_publicar", activo: false,
  tipo_curso: "pas", titulo: borrador.titulo, modulos_total: 0,
  actualizado: "2026-12-15T15:00:00Z", enviado: "2026-12-15T15:00:00Z",
  borrador, publicacion_anterior: null, pasos: [], devolucion: "",
  momentos: [
    { id: "inicio", paso: 3, titulo: "Inicio del recorrido", revisado: false, comentario: "", resuelto: false, modificado: null },
    { id: "evaluacion", paso: 5, titulo: "Evaluación integradora", revisado: false, comentario: "", resuelto: false, modificado: null },
  ],
};

function montar(element: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const router = createMemoryRouter([{ path: "/", element }]);
  return render(
    <QueryClientProvider client={client}>
      <DsThemeProvider><SnackbarProvider><RouterProvider router={router} /></SnackbarProvider></DsThemeProvider>
    </QueryClientProvider>,
  );
}

function EdicionDeEvaluacion() {
  const [datos, setDatos] = useState(borrador);
  return (
    <>
      <CamposDePaso paso={4} datos={datos} cambiar={(clave, valor) => setDatos((anterior) => ({ ...anterior, [clave]: valor }))}
        cursoId={42} disabled={false} onLoading={() => undefined} momento={false} abrir={() => undefined} />
      <output aria-label="Pregunta guardada">{JSON.stringify(datos.preguntas[0])}</output>
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Constructor de cursos", () => {
  it("guarda una pregunta de selección múltiple con una sola opción correcta", () => {
    montar(<EdicionDeEvaluacion />);
    fireEvent.click(screen.getByRole("button", { name: /Pregunta 1.*opción es correcta/ }));
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Tipo de selección" }));
    fireEvent.click(screen.getByRole("option", { name: "Selección múltiple" }));

    expect(screen.getByRole("checkbox", { name: "Marcar opción A como correcta" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Marcar opción B como correcta" })).not.toBeChecked();
    expect(JSON.parse(screen.getByLabelText("Pregunta guardada").textContent ?? "{}"))
      .toMatchObject({ tipo: "multiple", correctas: [1] });
  });

  it("permite seleccionar una sola casilla en la encuesta múltiple", () => {
    montar(<MomentoContenido estudiante momento={{
      id: "encuesta", titulo: "Encuesta de cierre", paso: 6, revisado: false, comentario: "", resuelto: false, modificado: null,
    }} datos={{
      ...borrador,
      encuesta_cierre: { ...borrador.encuesta_cierre, preguntas: [
        { ...borrador.encuesta_cierre.preguntas[0], tipo: "seleccion_multiple" },
      ] },
    }} />);

    const guia = screen.getByRole("checkbox", { name: "Guía" });
    const video = screen.getByRole("checkbox", { name: "Video" });
    fireEvent.click(guia);
    expect(guia).toBeChecked();
    expect(video).not.toBeChecked();
  });

  it("bloquea el último paso cuando un comentario de evaluación está pendiente", () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    montar(<CursoEditor acceso={acceso} inicial={{
      ...curso, estado: "con_cambios",
      momentos: [curso.momentos[0], { ...curso.momentos[1], comentario: "Revisá el enunciado." }],
    }} />);

    expect(within(screen.getByRole("tab", { name: /Evaluación/ })).getByText("Cambios pedidos")).toBeVisible();
    fireEvent.click(screen.getByRole("tab", { name: /Revisión/ }));
    expect(screen.getByText(/Hay correcciones pendientes en Evaluación/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Enviar para aprobación" })).not.toBeInTheDocument();
  });

  it("abre el paso observado con los módulos cerrados y permite editar sin desplazar la página", () => {
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    montar(<CursoEditor acceso={acceso} inicial={{
      ...curso, estado: "con_cambios", estado_flujo: "con_cambios", devolucion: "Revisá el video.",
      borrador: { ...borrador, modulos: [{ id: "modulo", titulo: "Video observado", subtitulo: "Video", descripcion: "Contenido", tipo: "video", url: "https://ejemplo.com", archivo: null }] },
      momentos: [{ ...curso.momentos[0], id: "modulo", paso: 4, titulo: "Video observado", comentario: "Corregí el audio." }],
    }} />);
    expect(screen.getByRole("heading", { name: "Módulos" })).toBeVisible();
    expect(screen.getByText('"Revisá el video." Corregí lo marcado y volvé a enviar desde el paso 7.')).toBeVisible();
    expect(screen.getByRole("button", { name: /Módulo 1.*Video observado/ })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Editar módulo" }));
    expect(screen.getByRole("button", { name: /Módulo 1.*Video observado/ })).toHaveAttribute("aria-expanded", "true");
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("tab", { name: /Portada/ }));
    expect(screen.getByRole("tab", { name: /Portada/ }).querySelector(".MuiStepIcon-root")).toHaveClass("Mui-completed");
  });

  it("recorre los pasos de un publicado con los datos precargados y marca el avance al navegar", () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    montar(<CursoEditor acceso={acceso} inicial={{
      ...curso, estado: "aprobado", estado_flujo: "aprobado", tiene_publicacion: true, activo: true,
      pasos: [{ id: "tipo", completo: true, detalle: "Completo", modificado: null }, { id: "portada", completo: true, detalle: "Completo", modificado: null }],
    }} />);
    const tipo = screen.getByRole("tab", { name: /Tipo de curso/ });
    const portada = screen.getByRole("tab", { name: /Portada/ });
    expect(portada.querySelector(".MuiStepIcon-root")).not.toHaveClass("Mui-completed");
    fireEvent.click(portada);
    expect(tipo.querySelector(".MuiStepIcon-root")).toHaveClass("Mui-completed");
    expect(screen.getByRole("textbox", { name: /Título del curso/ })).toHaveValue(borrador.titulo);
  });

  it("cierra el momento revisado, abre el siguiente y permite reabrir el anterior", async () => {
    const actuar = vi.spyOn(cursosApi, "actuar").mockResolvedValue({
      ...curso, revision: 2, momentos: [{ ...curso.momentos[0], revisado: true }, curso.momentos[1]],
    });
    montar(<CursoRevision inicial={curso} />);
    const primero = screen.getByRole("button", { name: /Inicio del recorrido/ });
    const siguiente = screen.getByRole("button", { name: /Evaluación integradora/ });
    fireEvent.click(primero);
    fireEvent.click(screen.getAllByRole("button", { name: "Marcar como revisado" })[0]);

    await waitFor(() => expect(siguiente).toHaveAttribute("aria-expanded", "true"));
    expect(actuar).toHaveBeenCalledWith(42, 1, { accion: "revisar", momento: "inicio", revisado: true });
    expect(primero).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(primero);
    expect(primero).toHaveAttribute("aria-expanded", "true");
  });

  it("compara la publicación y la versión propuesta por campo en la revisión", () => {
    const modulo = { id: "m1", titulo: "Guía del curso", subtitulo: "Lectura", descripcion: "Descripción anterior", tipo: "pdf" as const, url: "", archivo: { id: "pdf-1", nombre: "guia.pdf", url: "/adjunto/1/" } };
    const eliminado = { ...modulo, id: "m2", titulo: "Módulo retirado" };
    const agregado = { ...modulo, id: "m3", titulo: "Recurso añadido", descripcion: "Contenido nuevo" };
    const anterior: BorradorCurso = { ...borrador, modulos: [modulo, eliminado] };
    const nuevo = { ...anterior, titulo: "Título actualizado", modulos: [agregado, { ...modulo, descripcion: "Descripción nueva", archivo: { id: "pdf-2", nombre: "guia.pdf", url: "/adjunto/2/" } }],
      preguntas: [{ ...borrador.preguntas[0], tipo: "multiple" as const }] };
    montar(<CursoRevision inicial={{ ...curso, tiene_publicacion: true, activo: true, estado_publicacion: "cambios_pendientes",
      publicacion_anterior: anterior, borrador: nuevo,
      pasos: [{ id: "tipo", completo: true, detalle: "Completo", modificado: false }, { id: "portada", completo: true, detalle: "Cambios: Título", modificado: true }],
      momentos: [
        { ...curso.momentos[0], modificado: false },
        { ...curso.momentos[0], id: "m3", paso: 4, titulo: agregado.titulo, modificado: true },
        { ...curso.momentos[0], id: "m1", paso: 4, titulo: modulo.titulo, modificado: true },
        { ...curso.momentos[0], id: "m2", paso: 4, titulo: eliminado.titulo, modificado: true },
        { ...curso.momentos[1], modificado: true },
      ],
    }} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver portada modificada" }));
    expect(screen.getByText("Título actualizado")).toBeVisible();
    expect(screen.getByText(borrador.titulo, { selector: "p" })).toBeVisible();
    expect(screen.queryByText("Puntaje PAS")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Recurso añadido.*Nuevo/ })).toBeVisible();
    const moduloModificado = screen.getByRole("button", { name: /Módulo 2: Guía del curso/ });
    fireEvent.click(moduloModificado);
    const contenido = within(moduloModificado.closest(".MuiAccordion-root") as HTMLElement);
    expect(contenido.getByText("Orden del módulo")).toBeVisible();
    expect(contenido.getByText("Descripción anterior")).toBeVisible();
    expect(contenido.getAllByRole("link", { name: "guia.pdf" }).map((link) => link.getAttribute("href"))).toEqual(expect.arrayContaining(["/adjunto/1/", "/adjunto/2/"]));
    expect(contenido.queryByText("Subtítulo", { exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Módulo retirado.*Eliminado/ }));
    expect(screen.getByText("Este módulo se quitó del borrador.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Evaluación integradora/ }));
    expect(screen.getByText("Selección simple")).toBeVisible();
    expect(screen.getByText("Selección múltiple")).toBeVisible();
  });

  it.each([false, true])("envía el filtro Publicados al servidor (bandeja=%s)", async (bandeja) => {
    const lista = vi.spyOn(cursosApi, "lista").mockResolvedValue({
      count: 1, next: null, previous: null,
      results: [{ ...curso, estado: "aprobado", estado_flujo: "aprobado", tiene_publicacion: true, estado_publicacion: "publicado", activo: true }],
      conteos: { todos: 1, borrador: 0, pendiente: 0, con_cambios: 0, aprobado: 1, desactivado: 0, publicados: 1, ocultos: 0, en_revision: 0 },
    });
    montar(<CursosLista acceso={acceso} bandeja={bandeja} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Publicados (1)" }));
    await waitFor(() => expect(lista).toHaveBeenLastCalledWith(expect.objectContaining({ bandeja, publicados: true, page: 1 })));
    const tabla = await screen.findByRole("table");
    expect(within(tabla).queryByRole("columnheader", { name: "Publicado" })).not.toBeInTheDocument();
    expect(within(tabla).getByText("Publicado")).toBeVisible();
  });

  it("envía el filtro Con cambios desde la bandeja del constructor", async () => {
    const lista = vi.spyOn(cursosApi, "lista").mockResolvedValue({
      count: 1, next: null, previous: null,
      results: [{ ...curso, estado: "con_cambios", estado_flujo: "con_cambios" }],
      conteos: { todos: 1, borrador: 0, pendiente: 0, con_cambios: 1, aprobado: 0, desactivado: 0, publicados: 0, ocultos: 0, en_revision: 1 },
    });
    montar(<CursosLista acceso={acceso} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Con cambios (1)" }));
    await waitFor(() => expect(lista).toHaveBeenLastCalledWith(expect.objectContaining({ estado: "con_cambios", page: 1 })));
  });

  it.each([false, true])("pagina en el servidor y permite elegir filas (bandeja=%s)", async (bandeja) => {
    const lista = vi.spyOn(cursosApi, "lista").mockResolvedValue({
      count: 88, next: null, previous: null, results: [curso],
      conteos: { todos: 88, borrador: 0, pendiente: 88, con_cambios: 0, aprobado: 0, desactivado: 0, publicados: 0, ocultos: 0, en_revision: 88 },
    });
    montar(<CursosLista acceso={acceso} bandeja={bandeja} />);
    expect(await screen.findByText("1–10 de 88 · Página 1 de 9")).toBeVisible();
    expect(lista).toHaveBeenLastCalledWith(expect.objectContaining({ bandeja, page: 1, page_size: 10 }));
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(await screen.findByText("11–20 de 88 · Página 2 de 9")).toBeVisible();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Filas por página" }));
    fireEvent.click(screen.getByRole("option", { name: "25" }));
    expect(await screen.findByText("1–25 de 88 · Página 1 de 4")).toBeVisible();
    expect(lista).toHaveBeenLastCalledWith(expect.objectContaining({ bandeja, page: 1, page_size: 25 }));
  });

  it("pide confirmación antes de desactivar y muestra la fila sin publicar", async () => {
    const publicado = { ...curso, estado: "aprobado", estado_flujo: "aprobado", tiene_publicacion: true, estado_publicacion: "publicado", activo: true } as const;
    const desactivado = { ...curso, revision: 2, estado: "desactivado", estado_flujo: "aprobado", tiene_publicacion: true, ocultado_en: curso.actualizado } as const;
    const conteos = { todos: 1, borrador: 0, pendiente: 0, con_cambios: 0, aprobado: 1, desactivado: 0, publicados: 1, ocultos: 0, en_revision: 0 };
    const lista = vi.spyOn(cursosApi, "lista").mockResolvedValue({ count: 1, next: null, previous: null, results: [publicado], conteos });
    const actuar = vi.spyOn(cursosApi, "actuar").mockImplementation(async () => {
      lista.mockResolvedValue({
        count: 1, next: null, previous: null, results: [desactivado],
        conteos: { ...conteos, aprobado: 0, desactivado: 1, publicados: 0 },
      });
      return desactivado;
    });

    montar(<CursosLista acceso={acceso} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ocultar" }));
    const dialogo = screen.getByRole("dialog");
    expect(actuar).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Ocultar curso" }));
    expect(await screen.findByText("Oculto")).toBeVisible();
    expect(actuar).toHaveBeenCalledWith(42, 1, { accion: "ocultar" });
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(actuar).toHaveBeenCalledWith(42, 2, { accion: "mostrar" }));
  });

  it("muestra los cambios en revisión sin permitir ocultar a quien solo edita", async () => {
    vi.spyOn(cursosApi, "lista").mockResolvedValue({
      count: 1, next: null, previous: null,
      results: [{ ...curso, tiene_publicacion: true, activo: true, estado_publicacion: "cambios_pendientes" }],
      conteos: { todos: 1, borrador: 0, pendiente: 1, con_cambios: 0, aprobado: 0, desactivado: 0, publicados: 1, ocultos: 0, en_revision: 0 },
    });
    montar(<CursosLista acceso={{ ...acceso, aprobar: false }} />);
    expect(await screen.findByText("Cambios en revisión")).toBeVisible();
    expect(screen.getByRole("link", { name: curso.titulo })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Ocultar" })).not.toBeInTheDocument();
  });

  it("abre la vista previa de la versión nueva y vuelve al paso de edición", async () => {
    montar(<CursoEditor acceso={acceso} inicial={{ ...curso, estado: "borrador", estado_flujo: "borrador", tiene_publicacion: true, activo: true }} />);
    fireEvent.click(screen.getByRole("button", { name: "Previsualizar" }));
    expect(await screen.findByText("Vista previa de la versión nueva")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Inicio del recorrido/ }));
    expect(screen.getByText("Bienvenida")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Volver a editar" }));
    expect(screen.getByRole("button", { name: "Previsualizar" })).toBeVisible();
  });

  it("carga el historial al desplegarlo y muestra la desactivación", async () => {
    const historial = vi.spyOn(cursosApi, "historial").mockResolvedValue({
      count: 1, next: null, previous: null, results: [
        { id: 1, usuario: "Operador ficticio", accion: "Desactivó el curso", campos: [], fecha: curso.actualizado },
      ],
    });
    montar(<HistorialCurso cursoId={42} />);
    expect(historial).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Historial de cambios" }));
    expect(await screen.findByText("Desactivó el curso")).toBeVisible();
    expect(historial).toHaveBeenCalledWith(42, 1);
  });

  it.each(["/curso/42/editar/", "/para-aprobar/42/"])("muestra el estado vigente y no la copia en caché al reabrir %s", async (ruta) => {
    vi.spyOn(cursosApi, "acceso").mockResolvedValue(acceso);
    vi.spyOn(cursosApi, "detalle").mockResolvedValue({
      ...curso, revision: 2, titulo: "Título vigente", borrador: { ...borrador, titulo: "Título vigente" },
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["curso", 42], { ...curso, titulo: "Título en caché", borrador: { ...borrador, titulo: "Título en caché" } });
    const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [ruta] });
    render(
      <QueryClientProvider client={client}>
        <DsThemeProvider><SnackbarProvider><RouterProvider router={router} /></SnackbarProvider></DsThemeProvider>
      </QueryClientProvider>,
    );
    expect((await screen.findAllByText(/Título vigente/))[0]).toBeVisible();
    expect(screen.queryByText(/Título en caché/)).not.toBeInTheDocument();
  });
});
