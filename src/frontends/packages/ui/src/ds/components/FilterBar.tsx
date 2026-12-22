import { useId, useState } from "react";
import type { KeyboardEvent } from "react";
import AddIcon from "@mui/icons-material/Add";
import SearchIcon from "@mui/icons-material/Search";
import InputAdornment from "@mui/material/InputAdornment";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { AppliedFilter } from "./AppliedFilter";

export interface FilterFieldOption {
  value: string;
  label: string;
}

export interface FilterField {
  /** Identificador estable del campo. */
  id: string;
  label: string;
  /** `text` (por defecto) es texto libre; `select` usa `options`. */
  type?: "text" | "select";
  options?: FilterFieldOption[];
  placeholder?: string;
}

export interface AppliedFilterValue {
  field: string;
  value: string;
}

export interface FilterBarProps {
  fields: FilterField[];
  /** Filtros aplicados (uno por campo). Se combinan con Y. */
  value: AppliedFilterValue[];
  onChange: (value: AppliedFilterValue[]) => void;
  /** Filtros rápidos (`FilterChipGroup`) entre la barra y los filtros aplicados. */
  quickFilters?: ReactNode;
  /** Muestra "Limpiar filtros" junto a los aplicados (deshabilitado si no hay). Default true. */
  showClear?: boolean;
  /** Línea de resultados bajo la barra, por ejemplo "96 expedientes". */
  resultCount?: ReactNode;
}

const firstUnused = (fields: FilterField[], applied: AppliedFilterValue[]) =>
  (fields.find((f) => !applied.some((a) => a.field === f.id)) ?? fields[0])?.id ?? "";

const displayValue = (field: FilterField | undefined, value: string) =>
  field?.type === "select" ? (field.options?.find((o) => o.value === value)?.label ?? value) : value;

/**
 * Barra de filtros: la barra solo carga y los chips muestran lo aplicado.
 * Enter o "Agregar filtro" crea el chip; un filtro nuevo del mismo campo reemplaza
 * al anterior. Al tocar un chip vuelve a la barra ("Actualizar filtro" y Cancelar);
 * Esc cancela la edición. API controlada.
 */
export function FilterBar({ fields, value, onChange, quickFilters, showClear = true, resultCount }: FilterBarProps) {
  const baseId = useId();
  const [fieldId, setFieldId] = useState(() => firstUnused(fields, value));
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const field = fields.find((f) => f.id === fieldId) ?? fields[0];
  const isSelect = field?.type === "select";
  const canSubmit = draft.trim() !== "";

  const reset = (next: AppliedFilterValue[]) => {
    setFieldId(firstUnused(fields, next));
    setDraft("");
    setEditing(null);
  };

  const submit = () => {
    if (!field || !canSubmit) return;
    const entry = { field: field.id, value: draft.trim() };
    const exists = value.some((f) => f.field === field.id);
    const next = exists ? value.map((f) => (f.field === field.id ? entry : f)) : [...value, entry];
    onChange(next);
    reset(next);
  };

  const cancel = () => reset(value);

  const edit = (applied: AppliedFilterValue) => {
    setFieldId(applied.field);
    setDraft(applied.value);
    setEditing(applied.field);
  };

  const remove = (id: string) => {
    const next = value.filter((f) => f.field !== id);
    onChange(next);
    if (editing === id) reset(next);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && editing) {
      event.stopPropagation();
      cancel();
    }
  };

  if (!field) return null;

  return (
    <Stack spacing={1.5} onKeyDown={onKeyDown}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ alignItems: { md: "flex-start" } }}>
        <TextField
          select
          id={`${baseId}-campo`}
          label="Filtrar por"
          value={field.id}
          disabled={editing !== null}
          onChange={(e) => {
            setFieldId(e.target.value);
            setDraft("");
          }}
          sx={{ width: { xs: "100%", md: 200 }, flexShrink: 0 }}
        >
          {fields.map((f) => (
            <MenuItem key={f.id} value={f.id}>
              {f.label}
            </MenuItem>
          ))}
        </TextField>
        {isSelect ? (
          <TextField
            select
            id={`${baseId}-valor`}
            label={field.label}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            sx={{ flex: 1, minWidth: 0 }}
          >
            {(field.options ?? []).map((o) => (
              <MenuItem key={o.value} value={o.value}>
                {o.label}
              </MenuItem>
            ))}
          </TextField>
        ) : (
          <TextField
            id={`${baseId}-valor`}
            placeholder={field.placeholder}
            slotProps={{
              htmlInput: { "aria-label": field.label },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
              },
            }}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            sx={{ flex: 1, minWidth: 0 }}
          />
        )}
        <Stack direction="row" spacing={1} sx={{ height: 56, alignItems: "center", flexShrink: 0 }}>
          <Button variant="outlined" startIcon={<AddIcon />} onClick={submit}>
            {editing ? "Actualizar filtro" : "Agregar filtro"}
          </Button>
          {editing ? (
            <Button variant="text" onClick={cancel}>
              Cancelar
            </Button>
          ) : null}
        </Stack>
      </Stack>
      {quickFilters}
      {value.length > 0 || showClear ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center" }}>
          {value.length > 0 ? (
            <Box role="group" aria-label="Filtros aplicados" sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
              {value.map((applied) => {
                const def = fields.find((f) => f.id === applied.field);
                return (
                  <AppliedFilter
                    key={applied.field}
                    field={def?.label ?? applied.field}
                    value={displayValue(def, applied.value)}
                    editing={editing === applied.field}
                    onEdit={() => edit(applied)}
                    onRemove={() => remove(applied.field)}
                  />
                );
              })}
            </Box>
          ) : null}
          {showClear ? (
            <Button
              variant="text"
              disabled={value.length === 0}
              onClick={() => {
                onChange([]);
                reset([]);
              }}
            >
              Limpiar filtros
            </Button>
          ) : null}
        </Box>
      ) : null}
      {resultCount ? (
        <Typography variant="body2" color="text.secondary">
          {resultCount}
        </Typography>
      ) : null}
    </Stack>
  );
}
