import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { useTheme } from "@mui/material/styles";

/**
 * Cloudflare Turnstile en modo explícito y "solo si hace falta interactuar":
 * verifica en segundo plano y se muestra únicamente cuando necesita un clic
 * (RF-14: captcha invisible o de bajo esfuerzo). Sigue el modo de la página y
 * ocupa todo el ancho. La CSP habilita
 * challenges.cloudflare.com solo en las rutas de la encuesta
 * (src/backends/config/middlewares/csp.py).
 */
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (
    contenedor: HTMLElement,
    opciones: {
      sitekey: string;
      language: string;
      theme: "light" | "dark";
      size: "flexible";
      appearance: "interaction-only";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widget: string) => void;
  remove: (widget: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let cargando: Promise<Turnstile> | null = null;

function cargarTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!cargando) {
    cargando = new Promise((resolver, rechazar) => {
      const script = document.createElement("script");
      script.src = SCRIPT;
      script.async = true;
      script.onload = () => (window.turnstile ? resolver(window.turnstile) : rechazar(new Error("turnstile")));
      script.onerror = () => {
        cargando = null;
        rechazar(new Error("turnstile"));
      };
      document.head.appendChild(script);
    });
  }
  return cargando;
}

export type CaptchaHandle = { reiniciar: () => void };

type Props = { siteKey: string; onToken: (token: string) => void };

export const Captcha = forwardRef<CaptchaHandle, Props>(function Captcha({ siteKey, onToken }, ref) {
  const contenedor = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const turnstile = useRef<Turnstile | null>(null);
  const modo = useTheme().palette.mode;
  const onTokenActual = useRef(onToken);
  onTokenActual.current = onToken;

  useImperativeHandle(ref, () => ({
    reiniciar: () => {
      onTokenActual.current("");
      if (turnstile.current && widget.current) turnstile.current.reset(widget.current);
    },
  }));

  useEffect(() => {
    let vigente = true;
    cargarTurnstile()
      .then((api) => {
        if (!vigente || !contenedor.current) return;
        turnstile.current = api;
        widget.current = api.render(contenedor.current, {
          sitekey: siteKey,
          language: "es",
          theme: modo,
          size: "flexible",
          appearance: "interaction-only",
          callback: (token) => onTokenActual.current(token),
          "expired-callback": () => onTokenActual.current(""),
          "error-callback": () => onTokenActual.current(""),
        });
      })
      .catch(() => onTokenActual.current(""));
    return () => {
      vigente = false;
      if (turnstile.current && widget.current) turnstile.current.remove(widget.current);
      widget.current = null;
    };
  }, [siteKey, modo]);

  return <div ref={contenedor} data-testid="captcha" />;
});
