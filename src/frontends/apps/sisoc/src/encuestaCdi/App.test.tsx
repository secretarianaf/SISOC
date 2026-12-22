import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EncuestaConTema } from "./App";
import { TEXTOS } from "./textos";

const ESCALA = ["Nunca", "Casi nunca", "A veces", "Casi siempre", "Siempre"].map((etiqueta, i) => ({
  valor: i + 1,
  etiqueta,
}));
const PREGUNTAS = Array.from({ length: 15 }, (_, i) => {
  const n = String(i + 1).padStart(2, "0");
  return {
    codigo: `P${n}`,
    campo: `p${n}_campo`,
    seccion: i < 5 ? "Vínculo y Comunicación" : i < 10 ? "Bienestar Infantil" : "Entorno y Gestión",
    enunciado: `Pregunta ${n}`,
    opciones: n === "13" ? [...ESCALA, { valor: 9, etiqueta: "No brinda alimentación" }] : ESCALA,
  };
});
const INICIO = {
  token: "token-de-prueba",
  expira_en: "2026-11-27T18:00:00+00:00",
  version: "1.0",
  captcha_site_key: "clave-sitio",
  preguntas: PREGUNTAS,
  provincias: [{ id: 2, nombre: "Salta" }],
};

type Respuesta = { status: number; body: unknown } | "red";
let enviar: Respuesta;
let iniciar: Respuesta;
let departamentos: Respuesta;
let salas: Respuesta;
const fetchMock = vi.fn();
const turnstile = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() };

function responder(r: Respuesta) {
  if (r === "red") return Promise.reject(new TypeError("Failed to fetch"));
  return Promise.resolve({ ok: r.status < 400, status: r.status, json: () => Promise.resolve(r.body) });
}

beforeEach(() => {
  iniciar = { status: 200, body: INICIO };
  departamentos = { status: 200, body: { departamentos: [{ id: 7, nombre: "Capital" }] } };
  salas = { status: 200, body: { salas: [{ valor: 3, etiqueta: "2 años" }], origen: 1 } };
  enviar = { status: 201, body: { comprobante: "a1b2c3d4" } };
  fetchMock.mockImplementation((url: string) => {
    if (url.includes("iniciar")) return responder(iniciar);
    if (url.includes("departamentos")) return responder(departamentos);
    if (url.includes("centros")) return responder({ status: 200, body: { centros: [{ id: 3, nombre: "CDI Los Horneritos", codigo: "CDI-000003" }] } });
    if (url.includes("salas")) return responder(salas);
    if (url.includes("enviar")) return responder(enviar);
    return responder({ status: 404, body: {} });
  });
  vi.stubGlobal("fetch", fetchMock);
  turnstile.render.mockImplementation((_el: HTMLElement, opciones: { callback: (t: string) => void }) => {
    opciones.callback("captcha-ok");
    return "widget-1";
  });
  window.turnstile = turnstile;
  document.cookie = "csrftoken=csrf-de-prueba";
  window.history.pushState({}, "", "/centrodeinfancia/encuesta-satisfaccion/?canal=qr");
  localStorage.removeItem("app.theme");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  delete window.turnstile;
});

async function comenzar() {
  render(<EncuestaConTema />);
  fireEvent.click(await screen.findByRole("button", { name: TEXTOS.comenzar }));
}

async function elegir(nombre: RegExp, opcion: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: nombre }));
  fireEvent.click(await screen.findByRole("option", { name: opcion }));
}

async function completarCentro() {
  await elegir(/Jurisdicción/, "Salta");
  await waitFor(() => expect(screen.getByRole("combobox", { name: /Departamento/ }).getAttribute("aria-disabled")).not.toBe("true"));
  await elegir(/Departamento/, "Capital");
  const institucion = screen.getByRole("combobox", { name: /Institución/ });
  await waitFor(() => expect((institucion as HTMLInputElement).disabled).toBe(false));
  fireEvent.change(institucion, { target: { value: "Horn" } });
  fireEvent.click(await screen.findByRole("option", { name: "CDI Los Horneritos" }));
  await waitFor(() => expect(screen.getByRole("combobox", { name: /Sala/ }).getAttribute("aria-disabled")).not.toBe("true"));
  await elegir(/Sala/, "2 años");
}

function responderTodo(valor = "Siempre") {
  PREGUNTAS.forEach((p) => {
    const grupo = screen.getByRole("radiogroup", { name: p.enunciado });
    fireEvent.click(within(grupo).getByRole("radio", { name: valor }));
  });
}

function enviarFormulario() {
  fireEvent.click(screen.getByRole("button", { name: TEXTOS.enviar }));
}

function cuerpoEnviado() {
  const llamada = fetchMock.mock.calls.find(([url]) => String(url).includes("enviar"));
  return llamada ? { init: llamada[1] as RequestInit, body: JSON.parse(String(llamada[1].body)) } : null;
}

// Cada test completa 4 selectores y 15 preguntas: con toda la suite en paralelo
// los 20 s por defecto no alcanzan, aunque cada uno tarda unos segundos solo.
describe("Encuesta de satisfacción de CDI", { timeout: 60000 }, () => {
  it("muestra la presentación y el aviso de privacidad aprobados antes de comenzar", async () => {
    render(<EncuestaConTema />);

    expect(await screen.findByText(TEXTOS.presentacion)).toBeTruthy();
    expect(screen.getByText(TEXTOS.privacidad)).toBeTruthy();
    expect(fetchMock.mock.calls[0][0]).toBe("/centrodeinfancia/encuesta-satisfaccion/api/iniciar?canal=qr");
  });

  it("registra la encuesta completa y muestra el comprobante", async () => {
    await comenzar();
    await completarCentro();
    expect(screen.getByDisplayValue("CDI-000003")).toBeTruthy();
    responderTodo("Casi siempre");
    const p13 = screen.getByRole("radiogroup", { name: "Pregunta 13" });
    fireEvent.click(within(p13).getByRole("radio", { name: "No brinda alimentación" }));
    fireEvent.change(screen.getByLabelText(TEXTOS.comentarios), { target: { value: "Muy contentos" } });
    expect(screen.getByText(TEXTOS.quedan(1000 - "Muy contentos".length))).toBeTruthy();

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.agradecimiento("a1b2c3d4"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: TEXTOS.enviar })).toBeNull();
    const enviado = cuerpoEnviado()!;
    expect((enviado.init.headers as Record<string, string>)["X-CSRFToken"]).toBe("csrf-de-prueba");
    expect(enviado.body).toMatchObject({
      token: "token-de-prueba",
      captcha: "captcha-ok",
      provincia: 2,
      departamento: 7,
      centro: 3,
      sala: 3,
      comentarios: "Muy contentos",
    });
    expect(enviado.body.respuestas.p13_campo).toBe(9);
    expect(enviado.body.respuestas.p01_campo).toBe(4);
    expect(turnstile.render).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sitekey: "clave-sitio", theme: "light", size: "flexible", appearance: "interaction-only" }),
    );
  });

  it("usa los textos de presentación y privacidad que aprobó el área", () => {
    expect(TEXTOS.presentacion).toContain("La encuesta es anónima y voluntaria: no le vamos a pedir su nombre ni su documento.");
    expect(TEXTOS.privacidad).toContain("es responsable de esta encuesta");
    expect(TEXTOS.privacidad).toContain("Ley 25.326 de Protección de Datos Personales");
  });

  it("el comentario es opcional y no admite más de 1000 caracteres", async () => {
    await comenzar();
    await completarCentro();
    responderTodo();
    const comentario = screen.getByLabelText(TEXTOS.comentarios) as HTMLTextAreaElement;
    fireEvent.change(comentario, { target: { value: "x".repeat(1001) } });
    expect(comentario.value.length).toBe(1000);
    expect(screen.getByText(TEXTOS.quedan(0))).toBeTruthy();
    fireEvent.change(comentario, { target: { value: "" } });

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.agradecimiento("a1b2c3d4"))).toBeTruthy();
    expect(cuerpoEnviado()!.body.comentarios).toBe("");
  });

  it("habilita las preguntas recién al elegir la sala", async () => {
    await comenzar();
    const opcion = () =>
      within(screen.getByRole("radiogroup", { name: "Pregunta 01" })).getByRole("radio", { name: "Siempre" }) as HTMLInputElement;
    expect(opcion().disabled).toBe(true);

    await completarCentro();

    expect(opcion().disabled).toBe(false);
  });

  it("si no carga una lista lo avisa y permite reintentar", async () => {
    departamentos = { status: 500, body: null };
    await comenzar();
    await elegir(/Jurisdicción/, "Salta");
    expect(await screen.findByText(TEXTOS.listaNoCargada)).toBeTruthy();

    departamentos = { status: 200, body: { departamentos: [{ id: 7, nombre: "Capital" }] } };
    fireEvent.click(screen.getByRole("button", { name: TEXTOS.reintentar }));

    await waitFor(() => expect(screen.queryByText(TEXTOS.listaNoCargada)).toBeNull());
    await elegir(/Departamento/, "Capital");
  });

  it("solo P13 ofrece «No brinda alimentación»", async () => {
    await comenzar();

    const p12 = screen.getByRole("radiogroup", { name: "Pregunta 12" });
    const p13 = screen.getByRole("radiogroup", { name: "Pregunta 13" });
    expect(within(p12).queryByRole("radio", { name: "No brinda alimentación" })).toBeNull();
    expect(within(p13).getByRole("radio", { name: "No brinda alimentación" })).toBeTruthy();
  });

  it("no envía si faltan respuestas y las marca", async () => {
    await comenzar();

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.faltan)).toBeTruthy();
    expect(screen.getAllByText(TEXTOS.elijaUnaOpcion).length).toBe(19);
    expect(cuerpoEnviado()).toBeNull();
  });

  it.each([
    ["captcha", TEXTOS.captcha],
    ["limite", TEXTOS.limite],
    ["centro_no_coincide", TEXTOS.centroNoCoincide],
  ])("muestra el texto aprobado si el servidor responde %s", async (codigo, texto) => {
    enviar = { status: 400, body: { error: codigo } };
    await comenzar();
    await completarCentro();
    responderTodo();

    enviarFormulario();

    expect(await screen.findByText(texto)).toBeTruthy();
    expect(screen.getByRole("button", { name: TEXTOS.enviar })).toBeTruthy();
    expect(turnstile.reset).toHaveBeenCalledWith("widget-1");
  });

  it("si el centro se dio de baja, vacía la institución y conserva las respuestas", async () => {
    enviar = { status: 409, body: { error: "centro_no_disponible" } };
    await comenzar();
    await completarCentro();
    responderTodo();

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.centroNoDisponible)).toBeTruthy();
    expect((screen.getByRole("combobox", { name: /Institución/ }) as HTMLInputElement).value).toBe("");
    const p01 = screen.getByRole("radiogroup", { name: "Pregunta 01" });
    expect((within(p01).getByRole("radio", { name: "Siempre" }) as HTMLInputElement).checked).toBe(true);
  });

  it("marca los campos que el servidor rechaza", async () => {
    enviar = { status: 400, body: { error: "faltan_respuestas", campos: ["sala"] } };
    await comenzar();
    await completarCentro();
    responderTodo();

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.faltan)).toBeTruthy();
    expect(screen.getAllByText(TEXTOS.elijaUnaOpcion).length).toBe(1);
  });

  it("sin conexión avisa y conserva lo respondido", async () => {
    enviar = "red";
    await comenzar();
    await completarCentro();
    responderTodo();

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.sinConexion)).toBeTruthy();
    expect(screen.getByRole("button", { name: TEXTOS.enviar })).toBeTruthy();
  });

  it("si falla el servidor avisa, conserva lo respondido y deja reintentar", async () => {
    enviar = { status: 503, body: null };
    // Como Turnstile: al reiniciarse entrega un captcha nuevo.
    turnstile.reset.mockImplementationOnce(() => turnstile.render.mock.lastCall![1].callback("captcha-nuevo"));
    await comenzar();
    await completarCentro();
    responderTodo();
    fireEvent.change(screen.getByLabelText(TEXTOS.comentarios), { target: { value: "Muy contentos" } });

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.noDisponible)).toBeTruthy();
    expect((screen.getByLabelText(TEXTOS.comentarios) as HTMLTextAreaElement).value).toBe("Muy contentos");
    await waitFor(() => expect((screen.getByRole("button", { name: TEXTOS.enviar }) as HTMLButtonElement).disabled).toBe(false));
    enviar = { status: 201, body: { comprobante: "a1b2c3d4" } };
    enviarFormulario();
    expect(await screen.findByText(TEXTOS.agradecimiento("a1b2c3d4"))).toBeTruthy();
  });

  it("con la página vencida ofrece volver a cargar", async () => {
    enviar = { status: 410, body: { error: "token_vencido" } };
    await comenzar();
    await completarCentro();
    responderTodo();

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.vencida)).toBeTruthy();
    expect(screen.getByRole("button", { name: TEXTOS.volverACargar })).toBeTruthy();
  });

  it("con la encuesta ya enviada no deja reenviar", async () => {
    enviar = { status: 409, body: { error: "token_usado" } };
    await comenzar();
    await completarCentro();
    responderTodo();

    enviarFormulario();

    expect(await screen.findByText(TEXTOS.yaEnviada)).toBeTruthy();
    expect(screen.queryByRole("button", { name: TEXTOS.enviar })).toBeNull();
  });

  it("arranca en modo claro y recuerda el modo elegido", async () => {
    render(<EncuestaConTema />);
    await screen.findByRole("button", { name: TEXTOS.comenzar });

    fireEvent.click(screen.getByRole("button", { name: "Activar modo oscuro" }));

    expect(screen.getByRole("button", { name: "Activar modo claro" })).toBeTruthy();
    expect(localStorage.getItem("app.theme")).toBe("dark");
    expect(screen.getByRole("img", { name: "SISOC" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Ministerio de Capital Humano" })).toBeTruthy();
  });

  it("si la encuesta no está disponible lo dice desde el inicio", async () => {
    iniciar = { status: 503, body: { error: "no_disponible" } };

    render(<EncuestaConTema />);

    expect(await screen.findByText(TEXTOS.noDisponible)).toBeTruthy();
    expect(screen.queryByRole("button", { name: TEXTOS.comenzar })).toBeNull();
  });
});
