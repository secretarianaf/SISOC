import { z } from "zod";

/** Formato GDE: EX-año-número-APN-repartición (modulo-celiaquia.md, Validaciones). */
export const GDE_REGEX = /^EX-\d{4}-\d+-APN-[A-Z0-9]+#[A-Z0-9]+$/;

export const MENSAJE_GDE =
  "Revisá el formato: EX-año-número-APN-repartición. Por ejemplo, EX-2026-108480391-APN-DDNAYF#MCH.";

export const AYUDA_GDE =
  "Opcional; lo podés cargar después. Formato GDE, por ejemplo EX-2026-108480391-APN-DDNAYF#MCH.";

export const PLACEHOLDER_GDE = "EX-AAAA-NNNNNNNNN-APN-REPARTICIÓN";

export const AYUDA_ARCHIVO =
  "Obligatorio. Excel (.xlsx) de hasta 5 MB, armado con la plantilla. Municipio y localidad van con su ID.";

export const MENSAJE_ARCHIVO_OBLIGATORIO = AYUDA_ARCHIVO;

export const MAX_BYTES_EXCEL = 5 * 1024 * 1024;

export const nuevoExpedienteSchema = z.object({
  numero: z
    .string()
    .trim()
    .refine((valor) => valor === "" || GDE_REGEX.test(valor), MENSAJE_GDE),
  observaciones: z.string(),
  archivo: z.custom<File | null>().refine((f) => f instanceof File, MENSAJE_ARCHIVO_OBLIGATORIO),
});

export type NuevoExpedienteForm = z.input<typeof nuevoExpedienteSchema>;

/** "Revisá 1 campo" / "Revisá 2 campos". */
export const resumenDeErrores = (cantidad: number) =>
  `Revisá ${cantidad} ${cantidad === 1 ? "campo" : "campos"}`;

/** Detalle del resumen de errores, según qué campos fallaron. */
export const detalleDeErrores = (campos: string[]) =>
  campos
    .map((campo) =>
      campo === "numero"
        ? "El número de expediente no tiene el formato GDE. Corregilo o dejalo vacío para cargarlo después."
        : "Falta el archivo Excel con la nómina.",
    )
    .join(" ");

/** "Expediente 258 creado: se cargaron 24 legajos". */
export const textoExpedienteCreado = (id: number, legajos: number) =>
  `Expediente ${id} creado: ${
    legajos === 1 ? "se cargó 1 legajo" : `se cargaron ${legajos} legajos`
  }`;
