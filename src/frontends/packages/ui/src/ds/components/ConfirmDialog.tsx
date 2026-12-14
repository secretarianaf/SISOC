import { useId } from "react";
import type { FormEvent, ReactNode } from "react";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** Texto o contenido que explica la decisión. */
  body?: ReactNode;
  /** Campos de formulario (no un `form`: el diálogo ya es uno, con `noValidate`). */
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Acción destructiva: el botón va en color error. */
  destructive?: boolean;
  loading?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Diálogo de confirmación. Cancelar a la izquierda y la acción a la derecha.
 * El papel del diálogo es un `form noValidate`: Enter confirma y nunca aparecen
 * los globos de validación del navegador.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  children,
  confirmLabel,
  cancelLabel = "Cancelar",
  destructive = false,
  loading = false,
  confirmDisabled = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    // El diálogo se monta en un portal pero React propaga el submit al formulario padre.
    event.stopPropagation();
    if (!loading && !confirmDisabled) onConfirm();
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!loading) onClose();
      }}
      aria-labelledby={titleId}
      aria-describedby={body ? descriptionId : undefined}
      fullWidth
      maxWidth="sm"
      slotProps={{
        paper: { component: "form", noValidate: true, onSubmit: handleSubmit } as object,
      }}
    >
      <DialogTitle id={titleId} sx={{ pr: 7 }}>
        {title}
      </DialogTitle>
      <IconButton
        aria-label="Cerrar diálogo"
        onClick={onClose}
        disabled={loading}
        sx={{ position: "absolute", right: 12, top: 12 }}
      >
        <CloseIcon />
      </IconButton>
      <DialogContent>
        {body ? (
          <DialogContentText component="div" id={descriptionId}>
            {body}
          </DialogContentText>
        ) : null}
        {children}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose} disabled={loading}>
          {cancelLabel}
        </Button>
        <Button
          type="submit"
          variant="contained"
          color={destructive ? "error" : "primary"}
          loading={loading}
          disabled={confirmDisabled}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
