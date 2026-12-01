import { useNavigate } from "react-router-dom";
import DashboardIcon from "@mui/icons-material/Dashboard";
import type { FilaCupoProvincia } from "@sisoc/api";
import { PageHeader } from "@sisoc/ui/ds";
import { rutaDeProvincia } from "./rutas";
import { SelectorProvincia } from "./SelectorProvincia";

/** Encabezado del Dashboard de cupos: ícono, título, subtítulo y el Select de provincia. */
export function EncabezadoCupos({
  filas,
  provinciaId,
  fallback,
}: {
  filas: FilaCupoProvincia[];
  provinciaId: number | undefined;
  fallback?: { id: number; nombre: string };
}) {
  const navigate = useNavigate();
  return (
    <PageHeader
      title="Dashboard de cupos"
      subtitle="Celiaquía · cupo por provincia"
      icon={<DashboardIcon />}
      backTo="/expedientes"
      status={
        <SelectorProvincia
          filas={filas}
          provinciaId={provinciaId}
          fallback={fallback}
          onChange={(f) => navigate(rutaDeProvincia(f))}
        />
      }
    />
  );
}
