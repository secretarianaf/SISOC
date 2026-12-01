import type { FilaCupoProvincia } from "@sisoc/api";

/** Ruta del dashboard de una provincia: con cupo va por su id; sin cupo, por `?provincia=`. */
export const rutaDeProvincia = (f: FilaCupoProvincia) =>
  f.cupo_id != null ? `/cupos/${f.cupo_id}` : `/cupos?provincia=${f.provincia_id}`;
