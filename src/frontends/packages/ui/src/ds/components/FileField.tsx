import { useId, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import CloseIcon from "@mui/icons-material/Close";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";

export interface FileFieldProps {
  value: File | null;
  savedName?: string;
  onChange: (file: File | null) => void;
  label?: string;
  /** Regla de formato y tamaño, antes de que haya un error. */
  helperText?: string;
  /** Mismo formato que el atributo `accept` de un input file. */
  accept?: string;
  /** Tamaño máximo en bytes; si se supera, no se llama a onChange y se muestra el error. */
  maxSizeBytes?: number;
  /** Archivo obligatorio: no se puede quitar, solo reemplazar. */
  required?: boolean;
  disabled?: boolean;
  /** Mensaje de error de afuera (por ejemplo, del servidor). */
  error?: string;
  name?: string;
}

const formatSize = (bytes: number) => {
  if (bytes >= 1024 * 1024) return `${+(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
};

const matchesAccept = (file: File, accept?: string) => {
  if (!accept) return true;
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return tokens.some((token) => {
    if (token.startsWith(".")) return name.endsWith(token);
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1));
    return type === token;
  });
};

/**
 * Campo de archivo: caja de solo lectura de 56px con AttachFile, y a la derecha
 * Seleccionar/Cambiar (un `label` que envuelve el input file) y Quitar.
 */
export function FileField({
  value,
  savedName,
  onChange,
  label,
  helperText,
  accept,
  maxSizeBytes,
  required = false,
  disabled = false,
  error,
  name,
}: FileFieldProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const shownError = error ?? localError;
  const fileName = value?.name ?? savedName;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!matchesAccept(file, accept)) {
      setLocalError("El formato del archivo no es válido.");
      return;
    }
    if (maxSizeBytes !== undefined && file.size > maxSizeBytes) {
      setLocalError(`El archivo supera el tamaño máximo de ${formatSize(maxSizeBytes)}.`);
      return;
    }
    setLocalError(null);
    onChange(file);
  };

  const remove = () => {
    setLocalError(null);
    onChange(null);
  };

  // Un `label` con tabindex no abre el selector con el teclado por sí solo.
  const openWithKeyboard = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <TextField
      id={id}
      label={label}
      // Shows the "*" of a required field, as Figma does; forms are noValidate.
      required={required}
      value={fileName ?? ""}
      placeholder="Ningún archivo seleccionado"
      error={Boolean(shownError)}
      helperText={shownError ?? helperText}
      disabled={disabled}
      fullWidth
      slotProps={{
        inputLabel: { shrink: label ? true : undefined },
        htmlInput: { readOnly: true, "aria-label": label ? undefined : "Archivo", title: fileName },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <AttachFileIcon />
            </InputAdornment>
          ),
          endAdornment: (
            <InputAdornment position="end" sx={{ gap: 0.5, ml: 1 }}>
              {fileName && !required ? (
                <IconButton size="small" aria-label="Quitar archivo" onClick={remove} disabled={disabled}>
                  <CloseIcon />
                </IconButton>
              ) : null}
              <Button
                component="label"
                variant="outlined"
                size="small"
                disabled={disabled}
                onKeyDown={openWithKeyboard}
                sx={{ flexShrink: 0 }}
              >
                {fileName ? "Cambiar" : "Seleccionar"}
                <input
                  ref={inputRef}
                  hidden
                  type="file"
                  name={name}
                  accept={accept}
                  onChange={handleChange}
                  data-testid="file-field-input"
                />
              </Button>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
