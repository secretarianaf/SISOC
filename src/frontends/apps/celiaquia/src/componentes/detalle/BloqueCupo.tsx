import { useQuery } from "@tanstack/react-query";
import Box from "@mui/material/Box";
import Grid from "@mui/material/Grid";
import Typography from "@mui/material/Typography";
import { StatCard } from "@sisoc/ui/ds";
import { api } from "../../api";
import { puedeGestionarCupo } from "../../dominio/permisos";
import type { Rol } from "../../dominio/permisos";

/**
 * Cupo provincial del expediente (solo Coordinación).
 *
 * Título como encabezado de sección y las Stat cards directo sobre el fondo,
 * sin una tarjeta que las envuelva: en oscuro, tarjeta sobre tarjeta no se
 * separa. Si la provincia no tiene cupo configurado no se dibuja nada.
 */
export function BloqueCupo({ rol, provincia }: { rol: Rol; provincia: string | null | undefined }) {
  const habilitado = puedeGestionarCupo(rol);
  const cupos = useQuery({
    queryKey: ["cupos", "dashboard"],
    queryFn: () => api.cupos.dashboard(),
    enabled: habilitado,
    retry: false,
  });

  const fila = cupos.data?.find((f) => f.provincia === provincia && f.configurado);
  if (!habilitado || !fila) return null;

  return (
    <Box component="section" aria-labelledby="cupo-provincial">
      <Typography id="cupo-provincial" variant="h6" component="h2">
        Cupo provincial
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {fila.provincia}
      </Typography>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Total" value={fila.total_asignado ?? 0} reference="lugares asignados" color="primary" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Usados" value={fila.usados ?? 0} reference="personas con cupo" color="info" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Disponibles" value={fila.disponibles ?? 0} reference="lugares libres" color="success" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Fuera de cupo" value={fila.fuera ?? 0} reference="en lista de espera" color="warning" />
        </Grid>
      </Grid>
    </Box>
  );
}
