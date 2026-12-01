import { z } from "zod";

/** Formato GDE: EX-año-número-APN-repartición (modulo-celiaquia.md, Validaciones). */
export const GDE_REGEX = /^EX-\d{4}-\d+-APN-[A-Z0-9]+#[A-Z0-9]+$/;

export const MENSAJE_GDE =
  "Revisá el formato: EX-año-número-APN-repartición. Por ejemplo, EX-2026-108480391-APN-DDNAYF#MCH";

export const AYUDA_GDE =
  "Opcional. Formato: EX-año-número-APN-repartición. Por ejemplo, EX-2026-108480391-APN-DDNAYF#MCH";

export const AYUDA_ARCHIVO = "Excel (.xlsx) de hasta 5 MB, armado con la plantilla";

export const MENSAJE_ARCHIVO_OBLIGATORIO =
  "Obligatorio. Excel (.xlsx) de hasta 5 MB, armado con la plantilla";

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

/** "Expediente 258 creado: se cargaron 24 legajos". */
export const textoExpedienteCreado = (id: number, legajos: number) =>
  `Expediente ${id} creado: ${
    legajos === 1 ? "se cargó 1 legajo" : `se cargaron ${legajos} legajos`
  }`;
