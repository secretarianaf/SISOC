import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import { StateChip, useNotify } from "@sisoc/ui/ds";
import { mensajeDeError, SinPermiso } from "@sisoc/api";
import type { AsignacionTecnico as Asignacion } from "@sisoc/api";
import { api } from "../api";

/**
 * Technical team assigned to an expediente (modulo-celiaquia.md, "Asignar equipo técnico").
 *
 * The backend keeps one active technician and `asignar-tecnico` replaces it, so
 * replacing is "assign the new one". There is no "remove" action: N5 says at
 * least one person always stays assigned, and removing the only one would break it.
 *
 * Who can assign is decided by the server: if the technicians endpoint answers
 * 403 the card is read-only. The page decides whether to show the card at all.
 */
export function AsignacionTecnico({
  expedienteId,
  asignaciones,
}: {
  expedienteId: number;
  asignaciones: Asignacion[];
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [tecnicoId, setTecnicoId] = useState("");
  const [error, setError] = useState("");

  const tecnicos = useQuery({
    queryKey: ["tecnicos"],
    queryFn: () => api.expedientes.tecnicos(),
    staleTime: Infinity,
    // A 403 here means "you don't assign", not a failure: don't retry.
    retry: (fallos, e) => !(e instanceof SinPermiso) && fallos < 2,
  });

  const puedeAsignar = tecnicos.isSuccess;
  const activa = asignaciones.find((a) => a.activa);

  const asignar = useMutation({
    mutationFn: () => api.expedientes.asignarTecnico(expedienteId, Number(tecnicoId)),
    onSuccess: () => {
      const elegido = tecnicos.data?.find((t) => String(t.id) === tecnicoId);
      setError("");
      setTecnicoId("");
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
      notify(`Equipo técnico asignado al expediente ${expedienteId}${elegido ? `: ${elegido.nombre}` : ""}`);
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  return (
    <Paper variant="outlined" component="section" aria-labelledby="equipo-tecnico-titulo" sx={{ p: 3 }}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <Typography id="equipo-tecnico-titulo" variant="h6" component="h2">
            Equipo técnico
          </Typography>
          {activa ? (
            <StateChip label={activa.tecnico.nombre} color="success" />
          ) : (
            <StateChip label="Sin asignar" color="warning" />
          )}
        </Stack>
        {activa ? null : (
          <Typography variant="body2" color="text.secondary">
            La revisión de los legajos empieza cuando se asigna el equipo técnico.
          </Typography>
        )}

        {error ? (
          <Alert severity="error" onClose={() => setError("")}>
            {error}
          </Alert>
        ) : null}

        {puedeAsignar ? (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap sx={{ alignItems: { sm: "center" } }}>
            <TextField
              select
              label={activa ? "Reemplazar por" : "Técnico"}
              value={tecnicoId}
              onChange={(e) => setTecnicoId(e.target.value)}
              sx={{ minWidth: 260 }}
              disabled={asignar.isPending}
            >
              {(tecnicos.data ?? []).map((t) => (
                <MenuItem key={t.id} value={String(t.id)}>
                  {t.nombre}
                </MenuItem>
              ))}
            </TextField>
            <Button
              variant="contained"
              startIcon={<PersonAddIcon />}
              disabled={!tecnicoId || asignar.isPending}
              onClick={() => asignar.mutate()}
            >
              {asignar.isPending ? "Asignando…" : "Asignar"}
            </Button>
          </Stack>
        ) : null}

        {asignaciones.some((a) => !a.activa) ? (
          <Stack spacing={0.5}>
            <Typography variant="overline" color="text.secondary">
              Asignaciones anteriores
            </Typography>
            {asignaciones
              .filter((a) => !a.activa)
              .map((a) => (
                <Typography key={a.id} variant="body2" color="text.secondary">
                  {a.tecnico.nombre}
                </Typography>
              ))}
          </Stack>
        ) : null}
      </Stack>
    </Paper>
  );
}
