/* eslint-disable react-refresh/only-export-components -- shared loader and frame of the CDF route modules. */
import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { useDsColorMode } from "@sisoc/ui/ds";
import { crearCliente, leerCookie } from "@sisoc/api";
import InsumosAccessError from "../InsumosAccessError";
import { InsumosToastList } from "../InsumosToast";
import { registerVisit, resolveBackHref } from "../volver";
import { prerequisiteFromForbidden, safeInternalPath, type WebPrerequisite } from "../webAccess";
import SisocShell from "./SisocShell";
import type { NavigationNode } from "./types";
import { useSituacionCalleSession } from "./situacionCalle/shellContext";
import { HITOS_STYLESHEET } from "./userImport";

/**
 * CDF pages extend `includes/main.html` (dark business layout). Their data comes
 * from the vertical's G1 web API (`/api/web/cdf/...`, forwarded by the core);
 * the frame (menu, user, footer) from the core session, like the CDI screens.
 */
export type CdfMessage = { message: string; level: "success" | "error" | "warning" | "info" };
export type CdfSession = {
  user: { username: string; display_name: string; avatar_initial: string; role_label: string };
  navigation: NavigationNode[];
  footer_version_label: string;
};
export type CdfState<T> =
  | { status: "loading" }
  | { status: "error" }
  | { status: "notfound" }
  | { status: "forbidden"; prerequisite: WebPrerequisite | null }
  | { status: "ready"; data: T; session: CdfSession };

export const client = crearCliente("/api");
/** Full-page navigation (native reloads, confirmed POSTs); replaceable in tests. */
export const navigation = {
  assign: (to: string) => window.location.assign(to),
  confirm: (message: string) => window.confirm(message),
};
export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
export const text = (v: unknown): v is string => typeof v === "string";
export const nullableText = (v: unknown): v is string | null => v === null || typeof v === "string";
export const integer = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
export const internal = (v: unknown): v is string => safeInternalPath(v) !== null;
export const csrfToken = () => leerCookie("csrftoken") ?? "";
const accepted = (status: number) => (status >= 200 && status < 300) || status === 403 || status === 404;

function nodeValid(n: unknown): n is NavigationNode {
  return record(n) && text(n.id) && text(n.label) && (n.href === null || safeInternalPath(n.href) !== null) &&
    Array.isArray(n.children) && n.children.every(nodeValid);
}
export function sessionValid(v: unknown): v is CdfSession {
  return record(v) && record(v.user) && ["username", "display_name", "avatar_initial", "role_label"].every((k) => text((v.user as Record<string, unknown>)[k])) &&
    Array.isArray(v.navigation) && v.navigation.every(nodeValid) && text(v.footer_version_label);
}
export const messagesValid = (v: unknown): v is CdfMessage[] => Array.isArray(v) &&
  v.every((m) => record(m) && text(m.message) && ["success", "error", "warning", "info"].includes(m.level as string));

/** Session and page data in one round trip; one GET each per mount, never retried. */
export function useCdfPage<T>(endpoint: string, valid: (v: unknown) => v is T) {
  const [state, setState] = useState<CdfState<T>>({ status: "loading" });
  // Inside the Situación de Calle DS shell the session is already loaded: only the page is requested.
  const shellSession = useSituacionCalleSession();
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, validateStatus: accepted };
    const sessionRequest: Promise<{ data: unknown; status?: number }> = shellSession
      ? Promise.resolve({ data: shellSession, status: 200 })
      : client.get("web/session/", options);
    Promise.all([sessionRequest, client.get(endpoint, options)])
      .then(([session, page]: { data: unknown; status?: number }[]) => {
        if (controller.signal.aborted) return;
        if (session.status === 403 || page.status === 403) {
          setState({ status: "forbidden", prerequisite: prerequisiteFromForbidden(session.status === 403 ? session.data : page.data) });
        } else if (page.status === 404) setState({ status: "notfound" });
        else if (sessionValid(session.data) && valid(page.data)) setState({ status: "ready", data: page.data, session: session.data });
        else setState({ status: "error" });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ status: "error" }); });
    return () => controller.abort();
  }, [endpoint, valid, shellSession]);
  return state;
}

/** AdminLTE marks the body `app-loaded` once its scripts run; undone on unmount. */
function AppLoadedBody() {
  useLayoutEffect(() => {
    const body = document.body;
    const hadLoaded = body.classList.contains("app-loaded");
    body.classList.add("app-loaded");
    return () => {
      if (!hadLoaded) body.classList.remove("app-loaded");
    };
  }, []);
  return null;
}

export const SITUACION_CALLE_CONSULTAS_URL = "https://consultas.capitalhumano.gob.ar/canales/equipo-situacion-de-calle";

/**
 * `includes/header.html` adds the Situación de Calle "Consultas" (Mesa de Ayuda, #2938) before the
 * logout item on every `dispositivos` and `datacalle` route; the CDF screens of this frame get none.
 */
export function headerItemsFor(pathname: string): ReactNode {
  if (!/^\/(dispositivos|datacalle)\//.test(pathname)) return undefined;
  return (
    <li className="nav-item">
      <a className="btn btn-outline-light btn-sm text-nowrap" href={SITUACION_CALLE_CONSULTAS_URL} target="_blank" rel="noopener noreferrer"
        aria-label="Consultas (se abre en una nueva pestaña)">Consultas</a>
    </li>
  );
}

export type CdfPage = {
  title: string; heading?: string; breadcrumb: ReactNode; content: ReactNode; overlays?: ReactNode; backHref?: string;
  /** DS shell only: actions on the right of the "Volver" row. */
  headerActions?: ReactNode;
  /** DS shell only: no "Volver" button (the form has none in Figma). */
  hideBack?: boolean;
};

/** DOM slot on the right of the "Volver" row; `undefined` outside the DS frame, `null` until it mounts. */
const CdfHeaderSlot = createContext<HTMLElement | null | undefined>(undefined);

/**
 * Page actions that sit on the same row as "Volver" (right side). Screens render it next to their
 * `PageHeader` so their handlers stay local; outside the DS frame it renders the actions inline.
 */
export function CdfHeaderActions({ children }: { children: ReactNode }) {
  const slot = useContext(CdfHeaderSlot);
  if (slot === undefined) {
    return <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 1 }}>{children}</Box>;
  }
  return slot ? createPortal(children, slot) : null;
}

/** Content-only frame inside the DS shell: no legacy frame, no breadcrumb; the DS shell owns the chrome. */
function CdfDsContent({ page, messages }: { page: CdfPage; messages: CdfMessage[] }) {
  const { title, heading = "", content, overlays, backHref, headerActions, hideBack } = page;
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const { mode } = useDsColorMode();
  // The current screen never counts as its own "Volver" target, so reading before registering is equivalent.
  const backTo = resolveBackHref(backHref);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `SISOC - ${title}`;
    return () => { document.title = previousTitle; };
  }, [title]);
  useEffect(() => {
    registerVisit();
  }, []);
  return (
    <Box data-bs-theme={mode}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1, mb: 2, "&:not(:has(a, button))": { display: "none" } }}>
        {hideBack ? <span /> : <Button variant="outlined" href={backTo}>Volver</Button>}
        <Box ref={setSlot} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", gap: 1, ml: "auto" }}>{headerActions}</Box>
      </Box>
      {heading ? <Typography variant="h4" component="h1" sx={{ mb: 2 }}>{heading}</Typography> : null}
      {HITOS_STYLESHEET}
      <AppLoadedBody />
      <InsumosToastList messages={messages} />
      {overlays}
      <CdfHeaderSlot.Provider value={slot}>{content}</CdfHeaderSlot.Provider>
    </Box>
  );
}

function CdfFrame<T extends { messages: CdfMessage[] }>({ state, page }: { state: CdfState<T>; page: CdfPage | null }) {
  const inDsShell = useSituacionCalleSession() !== null;
  if (state.status === "loading") return <main role="status">Cargando…</main>;
  if (state.status === "error") return <main role="alert">No se pudo cargar la página.</main>;
  if (state.status === "notfound") return <main role="alert">No se encontró la página.</main>;
  if (state.status === "forbidden") return <InsumosAccessError prerequisite={state.prerequisite} />;
  if (!page) return null;
  if (inDsShell) return <CdfDsContent page={page} messages={state.data.messages} />;
  const { title, heading = "", content, breadcrumb, overlays, backHref } = page;
  return (
    <SisocShell
      context={state.session}
      pageTitle={title}
      heading={heading}
      breadcrumb={breadcrumb}
      previewLinks={false}
      headerItems={headerItemsFor(window.location.pathname)}
      overlays={overlays}
      backHref={backHref}
      content={<>{HITOS_STYLESHEET}<AppLoadedBody /><InsumosToastList messages={state.data.messages} />{content}</>}
    />
  );
}

export function renderCdf<T extends { messages: CdfMessage[] }>(state: CdfState<T>, render: (data: T) => CdfPage) {
  // `render` runs here (not in CdfFrame) so callers keep owning any hooks it uses.
  return <CdfFrame state={state} page={state.status === "ready" ? render(state.data) : null} />;
}
