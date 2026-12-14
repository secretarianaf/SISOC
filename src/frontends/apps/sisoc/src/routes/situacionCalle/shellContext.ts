import { createContext, useContext } from "react";
import type { CdfSession } from "../cdfFrame";

/** Session loaded once by the Situación de Calle DS shell; `null` outside of it (legacy frame). */
export const SituacionCalleShellContext = createContext<CdfSession | null>(null);

export function useSituacionCalleSession(): CdfSession | null {
  return useContext(SituacionCalleShellContext);
}
