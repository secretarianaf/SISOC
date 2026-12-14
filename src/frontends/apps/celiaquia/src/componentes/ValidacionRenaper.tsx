import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import PersonIcon from "@mui/icons-material/Person";
import { ConfirmDialog, StateChip, useNotify } from "@sisoc/ui/ds";
import { mensajeDeError } from "@sisoc/api";
import type { ValidacionRenaper as Comparacion } from "@sisoc/api";
import { api } from "../api";

/** Etiquetas de los campos que compara el back; el resto se arma desde el nombre. */
const ETIQUETAS: Record<string, string> = {
  documento: "DNI",
  fecha_nacimiento: "Fecha de nacimiento",
  codigo_postal: "Código postal",
  piso_departamento: "Piso y departamento",
};

const etiqueta = (campo: string) =>
  ETIQUETAS[campo] ?? campo.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** "B · vigente hasta el 12/03/2031": lo que informa RENAPER sobre el ejemplar del DNI. */
function lineaEjemplar(datos: Record<string, unknown> | undefined): string {
  if (!datos) return "";
  const { ejemplar, vencimiento, vencido } = datos as { ejemplar?: string; vencimiento?: string; vencido?: boolean };
  const vigencia = vencimiento ? `${vencido ? "vencido el" : "vigente hasta el"} ${vencimiento}` : "";
  return [ejemplar, vigencia].filter(Boolean).join(" · ");
}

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

  const consultar = useMutation({
    mutationFn: () => api.legajos.validarRenaper(legajoId),
    onSuccess: (datos) => {
      setComparacion(datos);
    },
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const aceptar = useMutation({
    mutationFn: () => api.legajos.guardarValidacionRenaper(legajoId, "1"),
    onSuccess: () => {
      notify(`Identidad de ${comparacion?.ciudadano_nombre ?? "la persona"} aceptada: quedó guardada en el legajo`);
      setComparacion(null);
      queryClient.invalidateQueries({ queryKey: ["expediente", expedienteId] });
    },
    onError: (e) => notify(mensajeDeError(e), { severity: "error" }),
  });

  const campos = comparacion
    ? [...new Set([...Object.keys(comparacion.datos_provincia ?? {}), ...Object.keys(comparacion.datos_renaper ?? {})])]
    : [];
  const ejemplar = lineaEjemplar(comparacion?.datos_ejemplar);

  return (
    <>
      <Button
        variant="text"
        startIcon={<PersonIcon />}
        disabled={deshabilitado || consultar.isPending}
        onClick={() => consultar.mutate()}
      >
        {consultar.isPending ? "Consultando…" : "Validar RENAPER"}
      </Button>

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
        {ejemplar ? (
          <Stack sx={{ mt: 2 }}>
            <Typography variant="caption" color="text.secondary">
              Ejemplar del DNI
            </Typography>
            <Typography variant="body2" color="text.primary">
              {ejemplar}
            </Typography>
          </Stack>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
