import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import CloseIcon from "@mui/icons-material/Close";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Snackbar from "@mui/material/Snackbar";
import type { SnackbarCloseReason } from "@mui/material/Snackbar";

export interface NotifyOptions {
  severity?: "success" | "error" | "info";
  /** Paso recomendado: reemplaza la cruz por la acción más la cruz. */
  action?: { label: string; onClick: () => void };
}

export type Notify = (message: ReactNode, options?: NotifyOptions) => void;

interface QueuedNotice extends NotifyOptions {
  id: number;
  message: ReactNode;
}

const NotifyContext = createContext<Notify | null>(null);

/** Muestra un aviso breve. Los avisos se encolan y se muestran de a uno. */
export function useNotify(): Notify {
  const notify = useContext(NotifyContext);
  if (!notify) throw new Error("useNotify debe usarse dentro de <SnackbarProvider>.");
  return notify;
}

/**
 * Snackbar del DS: abajo a la izquierda, Alert filled con elevation 6, 520px de ancho
 * (100% en móvil) y 6 segundos. Sin acción lleva la cruz; con acción, acción y cruz.
 */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<QueuedNotice[]>([]);
  const [closing, setClosing] = useState(false);
  const nextId = useRef(0);

  const notify = useCallback<Notify>((message, options) => {
    const id = nextId.current++;
    setQueue((q) => [...q, { id, message, ...options }]);
  }, []);

  const current = queue[0];
  const open = current !== undefined && !closing;

  const close = (_?: unknown, reason?: SnackbarCloseReason) => {
    if (reason === "clickaway") return;
    setClosing(true);
  };

  const handleExited = () => {
    setQueue((q) => q.slice(1));
    setClosing(false);
  };

  const closeButton = (
    <IconButton size="small" color="inherit" aria-label="Cerrar" onClick={() => close()}>
      <CloseIcon fontSize="small" />
    </IconButton>
  );

  return (
    <NotifyContext.Provider value={useMemo(() => notify, [notify])}>
      {children}
      {current ? (
        <Snackbar
          key={current.id}
          open={open}
          autoHideDuration={6000}
          onClose={close}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          slotProps={{ transition: { onExited: handleExited } }}
          sx={{ width: { xs: "calc(100% - 32px)", sm: 520 }, maxWidth: "100%" }}
        >
          <Alert
            variant="filled"
            elevation={6}
            severity={current.severity ?? "success"}
            sx={{ width: "100%" }}
            action={
              current.action ? (
                <>
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => {
                      current.action?.onClick();
                      close();
                    }}
                  >
                    {current.action.label}
                  </Button>
                  {closeButton}
                </>
              ) : (
                closeButton
              )
            }
          >
            {current.message}
          </Alert>
        </Snackbar>
      ) : null}
    </NotifyContext.Provider>
  );
}
