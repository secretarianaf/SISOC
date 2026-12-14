import {
  puedeAsignarTecnico,
  puedeConfirmarEnvio,
  puedeEditarExpediente,
  puedeEliminarExpediente,
  puedeRecepcionar,
  type Rol,
} from "../../dominio/permisos";

export type AccionFila = "editar" | "confirmar" | "recepcionar" | "asignar" | "eliminar";

/**
 * Role actions of a bandeja row, in drawing order (modulo-celiaquia.md,
 * "Acciones de la fila"). The page always draws Ver, plus Descargar Excel
 * original where the server allows it (Coordinación), so at most two of these
 * appear and the row never exceeds four.
 */
export const accionesFila = (rol: Rol, estado: string): AccionFila[] => {
  const acciones: AccionFila[] = [];
  if (puedeEditarExpediente(rol, estado)) acciones.push("editar");
  if (puedeConfirmarEnvio(rol, estado)) acciones.push("confirmar");
  if (puedeRecepcionar(rol, estado)) acciones.push("recepcionar");
  if (puedeAsignarTecnico(rol, estado)) acciones.push("asignar");
  if (puedeEliminarExpediente(rol)) acciones.push("eliminar");
  return acciones;
};
