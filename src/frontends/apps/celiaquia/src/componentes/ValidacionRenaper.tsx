import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import BadgeIcon from "@mui/icons-material/Badge";
import { ConfirmDialog, DataField, DataFieldGroup, StateChip, useNotify } from "@sisoc/ui/ds";
import { mensajeDeError } from "@sisoc/api";
import type { ValidacionRenaper as Comparacion } from "@sisoc/api";
import { api } from "../api";

/** Etiqueta legible de cada campo comparado. */
const etiqueta = (campo: string) => campo.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const normalizar = (valor: unknown) => String(valor ?? "").trim().toLowerCase();

/**
 * Validación de un legajo contra RENAPER (N7).
 *
 * Son dos pasos: primero se consulta y se muestra la comparación contra lo que
 * cargó la provincia, y recién después se acepta la identidad. `validar-renaper`
 * no guarda nada (es del back): confirmar sin ver la comparación sería firmar a
 * ciegas. Si hay que corregir algo no hay un flujo aparte: se pide con Pedir
 * subsanación, marcando Identidad (RENAPER).
 */
export function ValidacionRenaper({
  legajoId,
  expedienteId,
  deshabilitado = false,
}: {
  legajoId: number;
  expedienteId: number;
  deshabilitado?: boolean;
}) {
  const queryClient = useQueryClient();
  const notify = useNotify();
  const [comparacion, setComparacion] = useState<Comparacion | null>(null);
  const [error, setError] = useState("");

  const consultar = useMutation({
    mutationFn: () => api.legajos.validarRenaper(legajoId),
    onSuccess: (datos) => {
      setError("");
      setComparacion(datos);
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  const aceptar = useMutation({
    mutationFn: () => api.legajos.guardarValidacionRenaper(legajoId, "1"),
    onSuccess: () => {
      notify(`Identidad de ${comparacion?.ciudadano_nombre ?? "la persona"} aceptada: quedó guardada en el legajo`);
      setError("");
      setComparacion(null);
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId, "legajos"] });
    },
    onError: (e) => setError(mensajeDeError(e)),
  });

  const campos = comparacion
    ? [...new Set([...Object.keys(comparacion.datos_provincia ?? {}), ...Object.keys(comparacion.datos_renaper ?? {})])]
    : [];
  const ejemplar = Object.entries(comparacion?.datos_ejemplar ?? {}).filter(([, v]) => v);

  return (
    <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
      <Button
        variant="outlined"
        startIcon={<BadgeIcon />}
        disabled={deshabilitado || consultar.isPending}
        onClick={() => consultar.mutate()}
      >
        {consultar.isPending ? "Consultando…" : "Validar con RENAPER"}
      </Button>

      {error ? (
        <Alert severity="error" onClose={() => setError("")} sx={{ alignSelf: "stretch" }}>
          {error}
        </Alert>
      ) : null}

      <ConfirmDialog
        open={Boolean(comparacion)}
        title={`Validación RENAPER · ${comparacion?.ciudadano_nombre ?? ""}`}
        body="Datos cargados por la provincia comparados con RENAPER. Si las diferencias no cambian la identidad, aceptala: el resultado queda guardado en el legajo. Si hay que corregir algo, pedilo con Pedir subsanación."
        confirmLabel="Aceptar identidad"
        cancelLabel="Cerrar"
        loading={aceptar.isPending}
        onClose={() => setComparacion(null)}
        onConfirm={() => aceptar.mutate()}
      >
        <Table size="small" aria-label="Comparación con RENAPER" sx={{ mt: 2 }}>
          <TableHead>
            <TableRow>
              <TableCell>Campo</TableCell>
              <TableCell>Provincia</TableCell>
              <TableCell>RENAPER</TableCell>
              <TableCell>Resultado</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {campos.map((campo) => {
              const cargado = comparacion?.datos_provincia?.[campo] ?? "";
              const renaper = comparacion?.datos_renaper?.[campo] ?? "";
              const coincide = normalizar(cargado) === normalizar(renaper);
              return (
                <TableRow key={campo}>
                  <TableCell>{etiqueta(campo)}</TableCell>
                  <TableCell>{String(cargado) || "—"}</TableCell>
                  <TableCell>{String(renaper) || "—"}</TableCell>
                  <TableCell>
                    {/* Texto y color: el resultado nunca depende solo del color. */}
                    <StateChip label={coincide ? "Coincide" : "Difiere"} color={coincide ? "success" : "warning"} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {ejemplar.length > 0 ? (
          <Stack sx={{ mt: 2 }}>
            <DataFieldGroup title="Ejemplar del DNI">
              {ejemplar.map(([campo, valor]) => (
                <DataField key={campo} label={etiqueta(campo)} value={String(valor)} />
              ))}
            </DataFieldGroup>
          </Stack>
        ) : null}
      </ConfirmDialog>
    </Stack>
  );
}
