import { useQuery } from "@tanstack/react-query";
import Box from "@mui/material/Box";
import Grid from "@mui/material/Grid";
import { SectionHeader, StatCard } from "@sisoc/ui/ds";
import { api } from "../../api";
import type { Rol } from "../../dominio/permisos";

/**
 * Cupo provincial del expediente (Nación).
 *
 * Provincia no lo ve: `cupos/dashboard` exige el permiso del dashboard de cupos,
 * que el seed de permisos no le da a los perfiles estrictamente provinciales.
 * Sin ese dato el bloque no se dibuja, y tampoco si la provincia no tiene cupo
 * configurado. Las Stat cards van directo sobre el fondo (en oscuro, tarjeta sobre
 * tarjeta no se separa).
 */
export function BloqueCupo({ rol, provincia }: { rol: Rol; provincia: string | null | undefined }) {
  const habilitado = rol === "coordinacion" || rol === "tecnico";
  const cupos = useQuery({
    queryKey: ["cupos", "dashboard"],
    queryFn: () => api.cupos.dashboard(),
    enabled: habilitado,
    retry: false,
  });

  const fila = cupos.data?.find((f) => f.provincia === provincia && f.configurado);
  if (!habilitado || !fila) return null;

  const total = fila.total_asignado ?? 0;

  return (
    <Box component="section" aria-labelledby="cupo-provincial">
      <SectionHeader title={<span id="cupo-provincial">Cupo provincial</span>} subtitle={`${fila.provincia} · cupo vigente`} />
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Total asignado" value={total} reference="cupos" color="primary" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Usados" value={fila.usados ?? 0} reference={`de ${total}`} color="secondary" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Disponibles" value={fila.disponibles ?? 0} reference={`de ${total}`} color="success" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard volanta="Fuera de cupo" value={fila.fuera ?? 0} reference="personas" color="warning" />
        </Grid>
      </Grid>
    </Box>
  );
}
