import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-500.css";
import { EncuestaConTema } from "./App";

/**
 * Entrada pública de la Encuesta de satisfacción de CDI (sin login).
 * Es un bundle aparte de la app SISOC (encuesta-cdi.html) para que la página
 * pese poco en un celular (RNF-05).
 */
const raiz = document.getElementById("root");
if (!raiz) throw new Error("Falta el elemento raíz de React.");
createRoot(raiz).render(
  <StrictMode>
    <EncuestaConTema />
  </StrictMode>,
);
