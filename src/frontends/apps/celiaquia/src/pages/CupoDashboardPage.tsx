import { useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import TuneIcon from "@mui/icons-material/Tune";
import { mensajeDeError } from "@sisoc/api";
import { PageHeader, SectionHeader, useNotify } from "@sisoc/ui/ds";
import { api } from "../api";
import { ConfigurarCupoDialog } from "../componentes/cupos/ConfigurarCupoDialog";
import { EncabezadoCupos } from "../componentes/cupos/EncabezadoCupos";
import { rutaDeProvincia } from "../componentes/cupos/rutas";
import { puedeGestionarCupo } from "../dominio/permisos";
import { useRol } from "../dominio/sesion";

/**
 * /cupos: entrada del Dashboard de cupos. Abre directo el dashboard de la primera
 * provincia con cupo (`/cupos/:cupoId`). Si la persona elige en el Select una
 * provincia sin cupo (`/cupos?provincia=ID`), muestra el estado vacío con
 * "Configurar cupo", que solo ve Coordinación.
 */
export function CupoDashboardPage() {
  const notify = useNotify();
  const rol = useRol();
  const gestiona = puedeGestionarCupo(rol);
  const [params] = useSearchParams();
  const elegida = params.get("provincia");
  const [configurando, setConfigurando] = useState(false);

  // `dashboard` trae **todas** las provincias, también las que no tienen cupo:
  // sin eso no hay forma de asignarle cupo a una provincia nueva.
  const consulta = useQuery({
    queryKey: ["cupos-dashboard"],
    queryFn: () => api.cupos.dashboard(),
  });

  if (consulta.isPending) {
    return (
      <Box role="status" sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress aria-label="Cargando" />
      </Box>
    );
  }
  if (consulta.isError) {
    return (
      <>
        <PageHeader title="Dashboard de cupos" backTo="/expedientes" />
        <Alert severity="error">{mensajeDeError(consulta.error)}</Alert>
      </>
    );
  }

  const filas = consulta.data;
  const pedida = elegida ? filas.find((f) => String(f.provincia_id) === elegida) : undefined;

  // Con cupo (ya configurado, o recién guardado): el dashboard vive en /cupos/:id.
  if (pedida?.cupo_id != null) return <Navigate to={rutaDeProvincia(pedida)} replace />;
  if (!pedida) {
    const primera = filas.find((f) => f.cupo_id != null);
    if (primera) return <Navigate to={rutaDeProvincia(primera)} replace />;
  }
  // Ninguna provincia tiene cupo todavía: se muestra la primera, para poder asignarle uno.
  const fila = pedida ?? filas[0];

  return (
    <>
      <EncabezadoCupos filas={filas} provinciaId={fila?.provincia_id} />
      {fila ? (
        <>
          <SectionHeader
            title={`Cupo de ${fila.provincia}`}
            action={
              gestiona ? (
                <Button variant="text" startIcon={<TuneIcon />} onClick={() => setConfigurando(true)}>
                  Configurar cupo
                </Button>
              ) : undefined
            }
          />
          <Alert severity="warning">La provincia no tiene cupo configurado.</Alert>
        </>
      ) : (
        <Alert severity="info">No hay provincias para mostrar.</Alert>
      )}

      {configurando && fila ? (
        <ConfigurarCupoDialog
          provincia={fila}
          onClose={() => setConfigurando(false)}
          onGuardado={(total) => {
            notify(`Cupo de ${fila.provincia} configurado: ${total.toLocaleString("es-AR")} lugares`);
            setConfigurando(false);
          }}
        />
      ) : null}
    </>
  );
}
