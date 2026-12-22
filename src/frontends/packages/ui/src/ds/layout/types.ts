import type { ReactElement } from "react";

/**
 * Item de navegacion. El arbol tiene hasta 3 niveles:
 * seccion (Modulos) > modulo > tarea. El nivel lo da la profundidad.
 */
export type DsNavItem = {
  label: string;
  /** Ruta de react-router. Un item con `children` solo despliega; sin `children` navega. */
  to?: string;
  /** Icono de nivel 1 y 2 (nivel 2 sin icono muestra un punto). El nivel 3 usa siempre el marcador de subnivel. */
  icon?: ReactElement;
  /** Solo coincide con la ruta exacta (como `end` de NavLink). */
  end?: boolean;
  /** Rutas adicionales (prefijos) que también marcan el item como activo, por ejemplo páginas hijas con otra raíz. */
  alsoActiveFor?: string[];
  children?: DsNavItem[];
};

export type DsUser = {
  name: string;
  roleLabel?: string;
  /** Iniciales del avatar; por defecto salen del nombre. */
  initials?: string;
};
