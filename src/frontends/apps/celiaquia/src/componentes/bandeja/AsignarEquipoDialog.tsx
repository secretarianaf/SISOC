import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { mensajeDeError } from "@sisoc/api";
import type { Expediente } from "@sisoc/api";
import { ConfirmDialog } from "@sisoc/ui/ds";
import { api } from "../../api";
import { estadoExpediente } from "../../dominio/estados";

/**
 * Asignar equipo técnico (modulo-celiaquia.md, "Diálogos").
 *
 * The API keeps one active technician per expediente and `asignar-tecnico`
 * replaces it, so there is always exactly one person assigned (N5) and the
 * picker is a single select. A multi-select needs a backend that keeps several
 * active assignments.
 */
export function AsignarEquipoDialog({
  expediente,
  onClose,
  onAsignado,
}: {
  expediente: Expediente;
  onClose: () => void;
  onAsignado: (tecnico: string) => void;
}) {
  const [elegido, setElegido] = useState<string | null>(null);

  const tecnicos = useQuery({
    queryKey: ["tecnicos"],
    queryFn: () => api.expedientes.tecnicos(),
    staleTime: Infinity,
  });
  const asignaciones = useQuery({
    queryKey: ["expediente", expediente.id, "asignaciones"],
    queryFn: () => api.expedientes.asignaciones(expediente.id),
  });

  const activaId = String(asignaciones.data?.find((a) => a.activa)?.tecnico.id ?? "");
  const valor = elegido ?? activaId;
  const opciones = tecnicos.data ?? [];

  const asignar = useMutation({
    mutationFn: () => api.expedientes.asignarTecnico(expediente.id, Number(valor)),
    onSuccess: () => {
      onAsignado(opciones.find((t) => String(t.id) === valor)?.nombre ?? "");
    },
  });

  return (
    <ConfirmDialog
      open
      title={`Asignar equipo técnico al expediente ${expediente.id}`}
      body={`${expediente.provincia} · ${estadoExpediente(expediente.estado).label}. El equipo técnico asignado revisa los legajos y pide las subsanaciones.`}
      confirmLabel="Guardar asignación"
      loading={asignar.isPending}
      confirmDisabled={!valor || valor === activaId}
      onConfirm={() => asignar.mutate()}
      onClose={onClose}
    >
      {asignar.isError ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {mensajeDeError(asignar.error)}
        </Alert>
      ) : null}
      {tecnicos.isError ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {mensajeDeError(tecnicos.error)}
        </Alert>
      ) : (
        <TextField
          select
          fullWidth
          label="Equipo técnico"
          value={tecnicos.isSuccess ? valor : ""}
          onChange={(e) => setElegido(e.target.value)}
          disabled={!tecnicos.isSuccess}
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
