import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import TextField from "@mui/material/TextField";
import { mensajeDeError } from "@sisoc/api";
import { ConfirmDialog } from "@sisoc/ui/ds";
import { api } from "../../api";

/**
 * Tope de `ProvinciaCupo.total_asignado`: la columna es un entero sin signo y
 * pasarse hacía que MySQL tirara "Out of range value", que llegaba como un 500.
 * El back valida igual; esto evita el viaje y avisa mientras se escribe.
 */
export const CUPO_MAXIMO = 4294967295;

export type ProvinciaConfigurable = {
  provincia_id: number;
  provincia: string;
  total_asignado?: number | null;
  usados?: number | null;
};

/** Asignar o editar el cupo total de una provincia (solo Coordinación). */
export function ConfigurarCupoDialog({
  provincia,
  onClose,
  onGuardado,
}: {
  provincia: ProvinciaConfigurable;
  onClose: () => void;
  onGuardado: (total: number) => void;
}) {
  const queryClient = useQueryClient();
  const configurado = provincia.total_asignado != null;
  const [total, setTotal] = useState(configurado ? String(provincia.total_asignado) : "");

  const numero = Number(total);
  const invalido = total === "" || !Number.isInteger(numero) || numero < 0 || numero > CUPO_MAXIMO;
  const mostrarError = total !== "" && invalido;

  const guardar = useMutation({
    // Por id de provincia, no por el del cupo: una provincia sin configurar no tiene cupo todavía.
    mutationFn: () => api.cupos.configurar(provincia.provincia_id, numero),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cupos-dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["cupos"] });
      queryClient.invalidateQueries({ queryKey: ["cupo"] });
      onGuardado(numero);
    },
  });

  return (
    <ConfirmDialog
      open
      title={`${configurado ? "Editar cupo" : "Asignar cupo"} — ${provincia.provincia}`}
      confirmLabel="Guardar"
      loading={guardar.isPending}
      confirmDisabled={invalido}
      onConfirm={() => guardar.mutate()}
      onClose={onClose}
    >
      {guardar.isError ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {mensajeDeError(guardar.error)}
        </Alert>
      ) : null}
      <TextField
        autoFocus
        fullWidth
        type="number"
        label="Cupo total"
        value={total}
        onChange={(e) => setTotal(e.target.value)}
        error={mostrarError}
        slotProps={{ htmlInput: { min: 0, max: CUPO_MAXIMO, step: 1 } }}
        helperText={
          mostrarError
            ? `Tiene que ser un entero entre 0 y ${CUPO_MAXIMO.toLocaleString("es-AR")}`
            : configurado
              ? `Usados actualmente: ${provincia.usados ?? 0}`
              : "Cantidad de titulares que la provincia puede tener activos"
        }
        sx={{ mt: 2 }}
      />
    </ConfirmDialog>
  );
}
