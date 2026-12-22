import { useQuery } from "@tanstack/react-query";
import type { Sesion } from "@sisoc/api";
import { api } from "../api";
import type { Rol } from "./permisos";

export const CLAVE_SESION = ["celiaquia", "sesion"] as const;

/**
 * Who is using the module. Fetched once per page load: the role does not
 * change while the page is open, and every screen reads it from this cache.
 */
export function useSesion() {
  return useQuery<Sesion>({
    queryKey: CLAVE_SESION,
    queryFn: () => api.sesion.obtener(),
    staleTime: Infinity,
  });
}

/** Role only, `undefined` while it loads: callers draw no role-specific action until then. */
export function useRol(): Rol {
  return useSesion().data?.rol;
}
