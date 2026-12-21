import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@sisoc/ui";
import { DsAppShell } from "@sisoc/ui/ds";
import type { ReactNode } from "react";
import { CANONICAL_REPORT_PATH, navegacion, seccionesCanonicas } from "./navegacion";
import { useSesion } from "./dominio/sesion";
import { etiquetaRol } from "./dominio/permisos";
import { ExpedienteListPage } from "./pages/ExpedienteListPage";
import { ExpedienteFormPage } from "./pages/ExpedienteFormPage";
import { ExpedienteDetailPage } from "./pages/ExpedienteDetailPage";
import { LegajoPage } from "./pages/LegajoPage";
import { CupoDashboardPage } from "./pages/CupoDashboardPage";
import { CupoProvinciaPage } from "./pages/CupoProvinciaPage";
import { PagoListPage } from "./pages/PagoListPage";
import { PagoDetailPage } from "./pages/PagoDetailPage";
import { ReportePage } from "./pages/ReportePage";
import { ReporteCanonicoPage } from "./pages/ReporteCanonicoPage";
import { SinPermisoPage } from "./pages/SinPermisoPage";
import { CanonicalExpedientesList } from "./canonicalExpedientes";
import type { matchCanonicalScreen } from "./canonical/screens";

type AppProps = {
  canonicalReport?: boolean;
  canonicalExpedientes?: boolean;
  canonicalScreen?: ReturnType<typeof matchCanonicalScreen>;
};

export function App({ canonicalReport = false, canonicalExpedientes = false, canonicalScreen = null }: AppProps = {}) {
  if (canonicalScreen) {
    return <CanonicalShell><canonicalScreen.Component params={canonicalScreen.params} /></CanonicalShell>;
  }
  if (canonicalExpedientes) return <CanonicalShell><CanonicalExpedientesList /></CanonicalShell>;
  if (canonicalReport) {
    return (
      <CanonicalShell>
        <Routes>
          <Route path={CANONICAL_REPORT_PATH} element={<ReporteCanonicoPage />} />
        </Routes>
      </CanonicalShell>
    );
  }
  return <AppV2 />;
}

/** Initials for the header avatar, from the session name. */
function iniciales(nombre?: string) {
  const letras = (nombre ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((parte) => parte[0]!.toUpperCase());
  return letras.length ? letras.join("") : undefined;
}

/** Legacy URLs served by React keep the SISOC frame and the legacy theme (#3096). */
function CanonicalShell({ children }: { children: ReactNode }) {
  const { data: sesion } = useSesion();
  return (
    <AppShell modulo="Celiaquía" secciones={seccionesCanonicas(sesion?.accesos)} iniciales={iniciales(sesion?.nombre)}>
      {children}
    </AppShell>
  );
}

/** The /v2/celiaquia/ app on the Nuevo DS SISOC shell. */
function AppV2() {
  const { data: sesion } = useSesion();
  const user = sesion ? { name: sesion.nombre, roleLabel: etiquetaRol(sesion.rol) } : undefined;
  return (
    <DsAppShell moduleName="Celiaquía" navigation={navegacion(sesion?.accesos)} user={user}>
      <Routes>
        <Route path="/" element={<Navigate to="/expedientes" replace />} />
        <Route path="expedientes" element={<ExpedienteListPage />} />
        <Route path="expedientes/nuevo" element={<ExpedienteFormPage />} />
        <Route path="expedientes/:id" element={<ExpedienteDetailPage />} />
        <Route path="expedientes/:id/legajos/:legajoId" element={<LegajoPage />} />
        <Route path="cupos" element={<CupoDashboardPage />} />
        <Route path="cupos/:provinciaId" element={<CupoProvinciaPage />} />
        <Route path="pagos/:provinciaId" element={<PagoListPage />} />
        <Route path="pagos/expediente/:id" element={<PagoDetailPage />} />
        <Route path="reporte" element={<ReportePage />} />
        <Route path="sin-permiso" element={<SinPermisoPage />} />
        <Route path="*" element={<Navigate to="/expedientes" replace />} />
      </Routes>
    </DsAppShell>
  );
}
