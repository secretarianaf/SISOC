/* eslint-disable react-refresh/only-export-components -- the shell and its route wrapper live together. */
/**
 * Nuevo DS frame for the Situación de Calle screens (DataCalle and Dispositivos, #3060).
 *
 * Decision: a route-level wrapper (`withSituacionCalleShell`) owns the DS frame and the web
 * session. Screens read the session with `useSituacionCalleSession()`; `useCdfPage` reuses it, so
 * `web/session/` is requested once per page. Inside the shell `renderCdf` renders content only, so
 * screens rewritten for the redesign render just their content and never the legacy `SisocShell`.
 * Other modules keep `SisocShell`. The login `?next=` behavior is untouched (server-side redirect).
 *
 * The app has no client router: `DsAppShell` gets a `BrowserRouter` only for its active-link
 * logic and `reloadDocument`, so every menu link is a full-page navigation.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BrowserRouter } from "react-router-dom";
import Button from "@mui/material/Button";
import { DsAppShell, DsThemeProvider } from "@sisoc/ui/ds";
import InsumosAccessError from "../../InsumosAccessError";
import { prerequisiteFromForbidden, type WebPrerequisite } from "../../webAccess";
import { client, SITUACION_CALLE_CONSULTAS_URL, sessionValid, type CdfSession } from "../cdfFrame";
import type { RouteDefinition } from "../types";
import { accountHrefOf, toDsNavigation } from "./navigation";
import { SituacionCalleShellContext } from "./shellContext";

type ShellState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "forbidden"; prerequisite: WebPrerequisite | null }
  | { status: "ready"; session: CdfSession };

const accepted = (status: number) => (status >= 200 && status < 300) || status === 403;

function ConsultasButton() {
  return (
    <Button
      component="a"
      variant="outlined"
      size="small"
      href={SITUACION_CALLE_CONSULTAS_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Consultas (se abre en una nueva pestaña)"
      sx={{ color: "nav.text", borderColor: "nav.text", whiteSpace: "nowrap" }}
    >
      Consultas
    </Button>
  );
}

export function SituacionCalleShell({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ShellState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    client
      .get("web/session/", { signal: controller.signal, validateStatus: accepted })
      .then((res: { data: unknown; status?: number }) => {
        if (controller.signal.aborted) return;
        if (res.status === 403) setState({ status: "forbidden", prerequisite: prerequisiteFromForbidden(res.data) });
        else if (sessionValid(res.data)) setState({ status: "ready", session: res.data });
        else setState({ status: "error" });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ status: "error" }); });
    return () => controller.abort();
  }, []);

  const session = state.status === "ready" ? state.session : null;
  const navigation = useMemo(() => (session ? toDsNavigation(session.navigation) : []), [session]);

  if (state.status === "loading") return <main role="status">Cargando…</main>;
  if (state.status === "error") return <main role="alert">No se pudo cargar la página.</main>;
  if (state.status === "forbidden") return <InsumosAccessError prerequisite={state.prerequisite} />;

  const { user } = state.session;
  return (
    <DsThemeProvider>
      <BrowserRouter>
        <DsAppShell
          moduleName="Situación de Calle"
          navigation={navigation}
          user={{ name: user.display_name, roleLabel: user.role_label, initials: user.avatar_initial || undefined }}
          reloadDocument
          brandHref="/inicio/"
          modulesLink={null}
          logoutAction="/logout/"
          accountHref={accountHrefOf(state.session.navigation)}
          headerActions={<ConsultasButton />}
        >
          <SituacionCalleShellContext.Provider value={state.session}>{children}</SituacionCalleShellContext.Provider>
        </DsAppShell>
      </BrowserRouter>
    </DsThemeProvider>
  );
}

/** Same route, rendered inside the Situación de Calle DS shell. */
export function withSituacionCalleShell<P>(route: RouteDefinition<P>): RouteDefinition<P> {
  return {
    name: route.name,
    match: (pathname) => route.match(pathname),
    render: (params) => <SituacionCalleShell>{route.render(params)}</SituacionCalleShell>,
  };
}
