import type { InputHTMLAttributes, ReactNode } from "react";
import { Alert, Box, Chip, Paper, TextField, type AlertColor, type ChipProps, type TextFieldProps } from "@mui/material";
import { alpha } from "@mui/material/styles";

/** Maps the projection tones (Django levels included) to MUI severities. */
export function severityOf(tone: string): AlertColor {
  if (tone === "danger" || tone === "error") return "error";
  if (tone === "warning" || tone === "success") return tone;
  return "info";
}

/** An inline notice that keeps the native role contract: `alert` for errors, `status` otherwise. */
export function NoticeAlert({ tone, children, role }: { tone: string; children: ReactNode; role?: "alert" | "status" }) {
  const severity = severityOf(tone);
  return <Alert severity={severity} role={role ?? (severity === "error" ? "alert" : "status")} sx={{ whiteSpace: "pre-line", my: 1 }}>{children}</Alert>;
}

const TONE_COLOR: Record<string, ChipProps["color"]> = { success: "success", warning: "warning", info: "info", danger: "error", error: "error" };
const STATE_COLOR: Record<string, ChipProps["color"]> = { aprobado: "success", rechazado: "error", subsanar: "warning", subsanado: "info" };

/** Small pill. `tone` or `estado` pick a theme palette color; without either it stays neutral. */
export function ToneChip({ label, tone, estado, title }: { label: ReactNode; tone?: string; estado?: string; title?: string }) {
  const color = (estado ? STATE_COLOR[estado.toLowerCase()] : tone ? TONE_COLOR[tone] : undefined) ?? "default";
  return <Chip component="span" size="small" color={color} label={label} title={title}
    sx={{ m: 0.25, height: "auto", minHeight: 24, "& .MuiChip-label": { whiteSpace: "normal" } }} />;
}

/** Bordered section of the detail screen. */
export function Panel({ children, labelledBy }: { children: ReactNode; labelledBy?: string }) {
  return <Paper component="section" variant="outlined" aria-labelledby={labelledBy} sx={{ p: 2, mb: 2 }}>{children}</Paper>;
}

/** Label/value pairs: label on top for narrow screens, two aligned columns from `sm` up. */
export function DefinitionList({ children }: { children: ReactNode }) {
  return <Box component="dl" sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(8rem, 35%) 1fr" }, columnGap: 2, rowGap: 1, alignContent: "start", m: 0 }}>{children}</Box>;
}

export function Term({ children }: { children: ReactNode }) {
  return <Box component="dt" sx={{ fontWeight: 600, color: "text.secondary", mt: { xs: 1, sm: 0 } }}>{children}</Box>;
}

export function Detail({ children }: { children: ReactNode }) {
  return <Box component="dd" sx={{ m: 0, minWidth: 0, overflowWrap: "anywhere" }}>{children}</Box>;
}

/** Responsive grid whose cells wrap on their own, one column on mobile. */
export function AutoGrid({ min, gap = 2, children }: { min: number; gap?: number; children: ReactNode }) {
  return <Box sx={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))`, gap }}>{children}</Box>;
}

/** Tinted block with a palette-colored border (warnings, boxes inside legajo detail). */
export function Callout({ children, tone, label }: { children: ReactNode; tone?: "warning"; label?: string }) {
  return <Paper component="section" variant="outlined" aria-label={label}
    sx={(theme) => ({ p: 1.5, my: 1, ...(tone ? { borderColor: `${tone}.main`, bgcolor: alpha(theme.palette[tone].main, 0.1) } : {}) })}>{children}</Paper>;
}

type FieldProps = Omit<TextFieldProps, "slotProps" | "variant" | "required"> & {
  required?: boolean;
  /** Attributes for the underlying `<input>`, `<select>` or `<textarea>`. */
  htmlInput?: InputHTMLAttributes<HTMLInputElement | HTMLTextAreaElement>;
};

/**
 * Outlined text field. `required` goes to the native control only (the label text
 * already carries its own asterisk), and `select` renders a native `<select>` so
 * FormData and accessible names stay what the native form produced.
 */
export function Field({ required, htmlInput, select, ...rest }: FieldProps) {
  return <TextField fullWidth size="small" margin="dense" select={select} {...rest}
    slotProps={{ inputLabel: { shrink: true }, htmlInput: { required, ...htmlInput }, ...(select ? { select: { native: true } } : {}) }} />;
}
