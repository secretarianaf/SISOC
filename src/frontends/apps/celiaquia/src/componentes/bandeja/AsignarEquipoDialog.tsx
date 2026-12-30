import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { mensajeDeError } from "@sisoc/api";
import type { Expediente } from "@sisoc/api";
import { ConfirmDialog } from "@sisoc/ui/ds";
import { api } from "../../api";
import { estadoExpediente } from "../../dominio/estados";

export function AsignarEquipoDialog({
  expediente,
  onClose,
  onAsignado,
  onQuitado,
}: {
  expediente: Expediente;
  onClose: () => void;
  onAsignado: (tecnico: string) => void;
  onQuitado: (tecnico: string) => void;
}) {
  const [elegido, setElegido] = useState("");

  const tecnicos = useQuery({
    queryKey: ["tecnicos"],
    queryFn: () => api.expedientes.tecnicos(),
    staleTime: Infinity,
  });
  const asignaciones = useQuery({
    queryKey: ["expediente", expediente.id, "asignaciones"],
    queryFn: () => api.expedientes.asignaciones(expediente.id),
  });

  const activas = (asignaciones.data ?? []).filter((a) => a.activa);
  const opciones = (tecnicos.data ?? []).filter((tecnico) =>
    !activas.some((a) => a.tecnico.id === tecnico.id)
  );

  const asignar = useMutation({
    mutationFn: () => api.expedientes.asignarTecnico(expediente.id, Number(elegido)),
    onSuccess: () => {
      onAsignado(opciones.find((t) => String(t.id) === elegido)?.nombre ?? "");
    },
  });
  const quitar = useMutation({
    mutationFn: (tecnico: { id: number; nombre: string }) =>
      api.expedientes.desasignarTecnico(expediente.id, tecnico.id),
    onSuccess: (_resultado, tecnico) => onQuitado(tecnico.nombre),
  });
  const pendiente = asignar.isPending || quitar.isPending;
  const error = asignar.error ?? quitar.error ?? tecnicos.error ?? asignaciones.error;

  return (
    <ConfirmDialog
      open
      title={`Asignar equipo técnico al expediente ${expediente.id}`}
      body={`${expediente.provincia} · ${estadoExpediente(expediente.estado).label}. El equipo técnico asignado revisa los legajos y pide las subsanaciones.`}
      confirmLabel="Agregar técnico"
      loading={pendiente}
      confirmDisabled={!opciones.some((t) => String(t.id) === elegido)}
      onConfirm={() => { quitar.reset(); asignar.mutate(); }}
      onClose={onClose}
    >
      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {mensajeDeError(error)}
        </Alert>
      )}
      {activas.map(({ tecnico }) => (
        <Stack key={tecnico.id} direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <span>{tecnico.nombre}</span>
          {activas.length > 1 && (
            <Button type="button" aria-label={`Quitar a ${tecnico.nombre}`} disabled={pendiente}
              onClick={() => { asignar.reset(); quitar.mutate(tecnico); }}>Quitar</Button>
          )}
        </Stack>
      ))}
      {tecnicos.isSuccess && asignaciones.isSuccess && opciones.length > 0 && (
        <TextField
          select
          fullWidth
          label="Técnico para agregar"
          value={elegido}
          onChange={(e) => setElegido(e.target.value)}
          disabled={pendiente}
          sx={{ mt: 2 }}
        >
          {opciones.map((t) => (
            <MenuItem key={t.id} value={String(t.id)}>
              {t.nombre}
            </MenuItem>
          ))}
        </TextField>
      )}
    </ConfirmDialog>
  );
}
