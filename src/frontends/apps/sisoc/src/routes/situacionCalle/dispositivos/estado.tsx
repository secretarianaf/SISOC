/* eslint-disable react-refresh/only-export-components -- shared module: chip, dialog and the state-change hook of a dispositivo. */
import { useCallback, useState } from "react";
import { ConfirmDialog, StateChip } from "@sisoc/ui/ds";
import { client, record, text } from "../../cdfFrame";

/**
 * Baja lógica de dispositivos (RN-18, HU-D08), shared by the bandeja and the legajo.
 * The server owns the rules: dar de baja can answer 409 when the dispositivo has DataCalle operativos.
 */

/** Activo is success, Baja is neutral (doc "Estados"). `label` is the server `estado_display`. */
export function EstadoDispositivoChip({ estado, label }: { estado: string; label: string }) {
  return <StateChip label={label} color={estado === "baja" ? "neutral" : "success"} />;
}

export type DarDeBajaDialogProps = {
  open: boolean;
  nombre: string;
  tipo?: string | null;
  provincia?: string | null;
  municipio?: string | null;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

const CONSECUENCIA = "Pasa a Baja: se conserva con todos sus datos, pero no se puede elegir para operativos nuevos. Lo podés reactivar cuando quieras.";

/** Destructive confirmation of "Dar de baja"; missing parts of the "tipo · provincia · municipio" prefix are skipped. */
export function DarDeBajaDialog({ open, nombre, tipo, provincia, municipio, loading = false, onConfirm, onClose }: DarDeBajaDialogProps) {
  const prefijo = [tipo, provincia, municipio].filter((p): p is string => !!p).join(" · ");
  return (
    <ConfirmDialog
      open={open}
      title={`¿Dar de baja el dispositivo ${nombre}?`}
      body={prefijo ? `${prefijo}. ${CONSECUENCIA}` : CONSECUENCIA}
      confirmLabel="Dar de baja"
      destructive
      loading={loading}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

export type CambioEstadoResult = { ok: boolean; message: string; level: "success" | "error" | "info" | "warning" };

const UNCERTAIN = "No se pudo confirmar el resultado. Verificá el estado antes de reintentar.";
const LEVELS = ["success", "error", "info", "warning"];

/**
 * POST once to `urls.dar_de_baja` or `urls.reactivar`; never retried. 2xx returns the server
 * `message`; 409 returns `motivo_baja_bloqueada` (or `detail`) as an error.
 */
export async function postCambioEstado(url: string): Promise<CambioEstadoResult> {
  try {
    // The server sends absolute `/api/...` URLs; the client already has baseURL `/api`.
    const path = url.startsWith("/api/") ? url.slice("/api/".length) : url;
    const { data, status } = await client.post(path, undefined, { validateStatus: () => true });
    const body = record(data) ? data : {};
    if (status >= 200 && status < 300 && text(body.message)) {
      const level = LEVELS.includes(body.level as string) ? (body.level as CambioEstadoResult["level"]) : "success";
      return { ok: true, message: body.message, level };
    }
    if (status === 409 || status === 403 || status === 404) {
      const reason = text(body.motivo_baja_bloqueada) ? body.motivo_baja_bloqueada : text(body.detail) ? body.detail : UNCERTAIN;
      return { ok: false, message: reason, level: "error" };
    }
    return { ok: false, message: UNCERTAIN, level: "error" };
  } catch {
    return { ok: false, message: UNCERTAIN, level: "error" };
  }
}

/** `cambiar(url)` runs one state change; `loading` is true meanwhile and a second call is ignored. */
export function useCambiarEstadoDispositivo() {
  const [loading, setLoading] = useState(false);
  const cambiar = useCallback(async (url: string): Promise<CambioEstadoResult | null> => {
    if (loading) return null;
    setLoading(true);
    try {
      return await postCambioEstado(url);
    } finally {
      setLoading(false);
    }
  }, [loading]);
  return { cambiar, loading };
}
