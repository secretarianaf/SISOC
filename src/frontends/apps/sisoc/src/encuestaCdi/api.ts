/**
 * Cliente de la API pública de la encuesta (sin login):
 * /centrodeinfancia/encuesta-satisfaccion/api/. Ver
 * src/backends/cdi/centrodeinfancia/views_encuesta_satisfaccion.py.
 */

const BASE = "/centrodeinfancia/encuesta-satisfaccion/api/";

export type Opcion = { valor: number; etiqueta: string };
export type Pregunta = {
  codigo: string;
  campo: string;
  seccion: string;
  enunciado: string;
  opciones: Opcion[];
};
export type Item = { id: number; nombre: string };
export type Centro = Item & { codigo: string | null };
export type Inicio = {
  token: string;
  expira_en: string;
  version: string;
  captcha_site_key: string;
  preguntas: Pregunta[];
  provincias: Item[];
};
export type Envio = {
  token: string;
  captcha: string;
  provincia: number;
  departamento: number;
  centro: number;
  sala: number;
  respuestas: Record<string, number>;
  comentarios: string;
};

/** Códigos del servidor, más los del navegador ("sin_conexion"). */
export type CodigoError =
  | "faltan_respuestas"
  | "captcha"
  | "limite"
  | "token_vencido"
  | "token_usado"
  | "centro_no_disponible"
  | "centro_no_coincide"
  | "no_disponible"
  | "sin_conexion";

export class ErrorEncuesta extends Error {
  readonly codigo: CodigoError;
  readonly campos: string[];

  constructor(codigo: CodigoError, campos: string[] = []) {
    super(codigo);
    this.codigo = codigo;
    this.campos = campos;
  }
}

const CODIGOS = new Set<string>([
  "faltan_respuestas",
  "captcha",
  "limite",
  "token_vencido",
  "token_usado",
  "centro_no_disponible",
  "centro_no_coincide",
  "no_disponible",
]);

function leerCookie(nombre: string): string {
  const par = document.cookie.split("; ").find((c) => c.startsWith(`${nombre}=`));
  return par ? decodeURIComponent(par.slice(nombre.length + 1)) : "";
}

async function pedir<T>(ruta: string, opciones?: RequestInit): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(BASE + ruta, {
      ...opciones,
      credentials: "same-origin",
      headers: { Accept: "application/json", ...(opciones?.headers ?? {}) },
    });
  } catch {
    throw new ErrorEncuesta("sin_conexion");
  }
  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (respuesta.ok) return cuerpo as T;
  const datos = (cuerpo ?? {}) as { error?: string; campos?: string[] };
  const codigo = datos.error && CODIGOS.has(datos.error) ? (datos.error as CodigoError) : "no_disponible";
  throw new ErrorEncuesta(codigo, Array.isArray(datos.campos) ? datos.campos : []);
}

export const api = {
  iniciar: (canal: string) => pedir<Inicio>(`iniciar?canal=${encodeURIComponent(canal)}`),
  departamentos: (provincia: number) =>
    pedir<{ departamentos: Item[] }>(`departamentos?provincia=${provincia}`).then((r) => r.departamentos),
  centros: (departamento: number) =>
    pedir<{ centros: Centro[] }>(`centros?departamento=${departamento}`).then((r) => r.centros),
  salas: (centro: number) => pedir<{ salas: Opcion[]; origen: number }>(`salas?centro=${centro}`),
  enviar: (envio: Envio) =>
    pedir<{ comprobante: string }>("enviar", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": leerCookie("csrftoken") },
      body: JSON.stringify(envio),
    }),
};
