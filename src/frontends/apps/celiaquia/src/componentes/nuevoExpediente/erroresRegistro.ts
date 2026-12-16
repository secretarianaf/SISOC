import type { RegistroErroneo } from "@sisoc/api";

export interface ErrorDeCampo {
  /** Clave de la columna del Excel, o "" si el mensaje no la nombra. */
  campo: string;
  /** Etiqueta legible de la columna. */
  etiqueta: string;
  /** Qué corregir, en lenguaje claro. */
  texto: string;
}

const legible = (campo: string) =>
  campo.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const ETIQUETAS: Record<string, string> = {
  localidad_responsable: "Localidad del responsable",
  sexo_responsable: "Sexo del responsable",
  nombre_responsable: "Nombre del responsable",
  fecha_nacimiento: "Fecha de nacimiento",
};

export const etiquetaDeCampo = (campo: string) => ETIQUETAS[campo] ?? legible(campo);

/** Datos crudos del Excel, con las claves tal como llegan. */
export const datosCrudos = (registro: RegistroErroneo): Record<string, unknown> =>
  (registro.datos_raw ?? {}) as Record<string, unknown>;

/** Minúsculas, sin tildes y sin espacios sobrantes: para comparar "Árgentina " con "argentina". */
export const normalizarTexto = (texto: unknown): string =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const queCorregir = (pieza: string): string => {
  const p = pieza.toLowerCase();
  if (/mayor de|menor de|\b18\b|m[aá]s joven/.test(p))
    return "el responsable debe ser mayor de 18 años";
  if (/ambigu/.test(p)) return "hay más de una coincidencia: elegí una de la lista";
  if (/no encontrad|no existe|inexistente/.test(p))
    return "el valor no está en la lista: elegí uno válido";
  if (/obligatori|requerid|vac[ií]o|falta|completar/.test(p)) return "completá el dato";
  if (/fecha|formato|inv[aá]lid|edad/.test(p)) return "revisá el formato";
  return "revisá el valor";
};

/** `Error al reprocesar: ['a', 'b']` -> ["a", "b"]; nunca devuelve el prefijo técnico. */
const piezasDe = (mensaje: string): string[] =>
  mensaje
    .replace(/^\s*error al reprocesar:\s*/i, "")
    .replace(/^\s*\[|\]\s*$/g, "")
    .split(/["']\s*,\s*["']|;|\n/)
    .map((p) => p.replace(/^\s*["']|["']\s*$/g, "").trim())
    .filter(Boolean);

/**
 * Traduce `mensaje_error` a "Campo: qué corregir", uno por columna.
 *
 * El back guarda texto técnico ("municipio 40 no encontrado"). Se busca la
 * columna que nombra cada pieza entre las del Excel; si no se puede, se usa
 * `campo_error` y, como último recurso, un aviso general de la fila.
 */
export function erroresDeRegistro(registro: RegistroErroneo): ErrorDeCampo[] {
  const claves = Object.keys(datosCrudos(registro)).sort((a, b) => b.length - a.length);
  const porCampo = new Map<string, ErrorDeCampo>();

  const agregar = (campo: string, texto: string) => {
    if (porCampo.has(campo)) return;
    porCampo.set(campo, {
      campo,
      etiqueta: campo ? etiquetaDeCampo(campo) : "Fila",
      texto,
    });
  };

  for (const pieza of piezasDe(registro.mensaje_error ?? "")) {
    const normal = pieza.toLowerCase().replace(/_/g, " ");
    const campo =
      claves.find((k) => normal.includes(k.replace(/_/g, " "))) ??
      (registro.campo_error || "");
    const deResponsable = (registro.invalid_fields ?? []).find((f) =>
      f.endsWith("_responsable"),
    );
    if (campo) agregar(campo, queCorregir(pieza));
    else if (/responsable/.test(normal) && deResponsable)
      agregar(deResponsable, queCorregir(pieza));
    else if (/responsable/.test(normal))
      agregar("responsable", "completá todos los datos de la persona responsable");
    else agregar("", "revisá los datos de la fila");
  }

  if (porCampo.size === 0 && registro.campo_error)
    agregar(registro.campo_error, "revisá el valor");
  if (porCampo.size === 0) agregar("", "revisá los datos de la fila");
  return [...porCampo.values()];
}

/** "Apellido, Nombre" o "—" si la fila no los trae. */
export const personaDeRegistro = (registro: RegistroErroneo) => {
  const d = datosCrudos(registro);
  const apellido = String(d.apellido ?? "").trim();
  const nombre = String(d.nombre ?? "").trim();
  return {
    nombre: apellido || nombre ? `${apellido || "—"}, ${nombre || "—"}` : "—",
    documento: String(d.documento ?? "").trim(),
  };
};
