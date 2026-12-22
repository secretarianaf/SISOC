import type { ReactNode } from "react";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

export type NextStepKind = "advance" | "blocked" | "other-role" | "done";

export interface NextStepAlertProps {
  /**
   * advance: la persona puede avanzar (info) · blocked: algo bloquea o urge (warning) ·
   * other-role: el paso es de otro rol (info outlined) · done: no queda nada (success).
   */
  kind: NextStepKind;
  /** Una línea con el lead en negrita: "Próximo paso: ..." o "Nada pendiente: ...". */
  title: string;
  /** El porqué o la consecuencia, con datos concretos. */
  description?: ReactNode;
  /** Lo que bloquea, como lista. */
  blockers?: string[];
  /** Botón a la derecha dentro del aviso (por ejemplo "Cerrar relevamiento"). */
  action?: ReactNode;
}

const mapping = {
  advance: { severity: "info", variant: "standard" },
  blocked: { severity: "warning", variant: "standard" },
  "other-role": { severity: "info", variant: "outlined" },
  done: { severity: "success", variant: "standard" },
} as const;

/** Aviso de próximo paso, primer elemento debajo del encabezado. Sin volanta. */
export function NextStepAlert({ kind, title, description, blockers, action }: NextStepAlertProps) {
  const { severity, variant } = mapping[kind];
  return (
    <Alert severity={severity} variant={variant} role="status" action={action}>
      <AlertTitle sx={{ mb: description || blockers?.length ? undefined : 0 }}>{title}</AlertTitle>
      {description ? <Typography variant="body2">{description}</Typography> : null}
      {blockers && blockers.length > 0 ? (
        <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
          {blockers.map((blocker) => (
            <Typography key={blocker} component="li" variant="body2">
              {blocker}
            </Typography>
          ))}
        </Box>
      ) : null}
    </Alert>
  );
}
