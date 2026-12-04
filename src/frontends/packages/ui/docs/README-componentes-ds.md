# Componentes del DS (`ds/components`)

Composiciones del Nuevo DS SISOC, sin lógica de módulo. Se importan desde `ds/components`
(`index.ts`). Todo el color sale de `theme.palette`; los textos por defecto están en español.
Detalle de diseño: `nucleo-componentes.md` (§3) y `especificacion-theme.md`.

| Componente | DS | Props principales | Ejemplo |
|-|-|-|-|
| `DataField`, `DataFieldGroup` | Sisoc/Data field | `label`, `value` (vacío muestra —); grupo: `title` | `<DataFieldGroup title="Persona"><DataField label="CUIL" value={cuil} /></DataFieldGroup>` |
| `StateChip` | Sisoc/State chip | `label`, `color` (success, warning, error, info, neutral, primary), `dot` | `<StateChip label="Asignado" color="primary" />` |
| `StatCard`, `KeyFigure` | Sisoc/Stat card, Key figure | `volanta`, `value`, `reference`, `color`; `value`, `label`, `divider` | `<StatCard volanta="Cupo" value={120} reference="de 150" color="success" />` |
| `FilterChipGroup` | Sisoc/Filter chip | `options` (`value`, `label`, `count`), `value`, `onChange`, `variant`, `aria-label` | `<FilterChipGroup aria-label="Estado" options={o} value={v} onChange={setV} />` |
| `FilterBar`, `AppliedFilter` | Sisoc/Filter bar, Applied filter | `fields` (`id`, `label`, `type`, `options`), `value: AppliedFilterValue[]`, `onChange` | `<FilterBar fields={f} value={filtros} onChange={setFiltros} />` |
| `FileField` | Sisoc/File field | `value: File \| null`, `onChange`, `accept`, `maxSizeBytes`, `required`, `label`, `helperText`, `error` | `<FileField label="Excel" accept=".xlsx" maxSizeBytes={5e6} value={f} onChange={setF} />` |
| `NoticeItem` | Sisoc/Notice item | `title`, `description`, `chip` (props de `StateChip`), `meta` | `<NoticeItem title="ANSES" chip={{ label: "Nueva", color: "warning" }} meta="12/11/2026" />` |
| `BarRow` | Sisoc/Bar row | `label`, `value`, `max`, `valueLabel` | `<BarRow label="Chaco" value={50} max={200} />` |
| `DataTable`, `RowAction`, `RowActions` | Patrón de filas de tabla | `columns` (`id`, `header`, `width`, `align`, `render`), `rows`, `getRowId`, `actions`, `minWidth`, `surface`, `pagination`, `loading`, `emptyMessage`; acción: `label` (obligatorio), `icon`, `color` | `<DataTable aria-label="Expedientes" columns={c} rows={r} getRowId={(x) => x.id} actions={(x) => <RowActions><RowAction label="Ver" icon={<Visibility />} /></RowActions>} />` |
| `NextStepAlert` | MUI/Alert (próximo paso) | `kind` (advance, blocked, other-role, done), `title`, `description`, `blockers` | `<NextStepAlert kind="advance" title="Próximo paso: confirmá el envío" />` |
| `ConfirmDialog` | MUI/Dialog | `open`, `title`, `body`, `children`, `confirmLabel`, `destructive`, `loading`, `confirmDisabled`, `onConfirm`, `onClose` | `<ConfirmDialog open title="¿Eliminar?" confirmLabel="Eliminar" destructive onConfirm={f} onClose={g} />` |
| `SnackbarProvider`, `useNotify` | MUI/Snackbar | `notify(mensaje, { severity, action })` | `const notify = useNotify(); notify("Legajo aprobado");` |
| `PageHeader`, `ProgramIcon`, `SectionHeader` | Encabezado de página y de sección | `PageHeader`: `title`, `subtitle`, `backTo` / `onBack` (botón "Volver" outlined), `actions` (misma fila que Volver, a la derecha), `icon` (`ProgramIcon`), `status`, `breadcrumbs`, `titleVariant` (default `h4`); `SectionHeader`: `title`, `subtitle`, `action` | `<PageHeader title="Expediente 294" backTo="/expedientes" actions={<Button>Historial</Button>} status={<StateChip label="Asignado" />} />` |
| `DataPanel` | Panel "Datos generales" | `title`, `subtitle`, `columns` (default 3), hijos `DataFieldGroup` | `<DataPanel title="Datos generales" subtitle="Última actualización: 13/10/2026">…</DataPanel>` |

Notas de uso:

- `DataTable`: la columna `actions` queda fija a la derecha; la tabla hace scroll horizontal por debajo de `minWidth`. Por defecto se dibuja sobre su propio `Paper` outlined (`surface="outlined"`), para que la columna fija coincida con las filas; dentro de un `Card`, `Paper` o `Dialog` usar `surface="none"`.
- `ConfirmDialog`: el papel es un `form noValidate`; Enter confirma. Los hijos son campos, no otro `form`.
- `SnackbarProvider` va una vez en la raíz; encola los avisos y muestra uno por vez (6 s, abajo a la izquierda).
- `PageHeader` usa `react-router-dom` para los enlaces: debe estar dentro de un router.
- Paridad con Figma (Nuevo DS SISOC): `StateChip` lleva el punto por defecto (`dot={false}` lo quita); `FilterChipGroup` es `outlined` por defecto y rotula "Etiqueta · N"; `StatCard` tiene borde izquierdo de acento de 4 px y elevación; `RowAction` es `primary` por defecto (`error` para borrar).
- `DataTable`: cada columna admite `secondary(row)` (línea caption bajo el valor) y la tabla `isNested(row)` (marcador de subnivel en la primera columna); la paginación trae "Filas por página".
- `FilterChipGroup` es el componente de Sisoc/Filter chip: vive en el core (no quedó pendiente en el módulo Celiaquía), y la bandeja lo usa para los filtros rápidos por estado.
- `DsHeader`: el avatar del usuario usa tokens de navegación (`nav.textMuted` de fondo, iniciales en `nav.surface`) en lugar de `grey.*`, que no se usa directo en componentes; ambos modos superan 3:1.
- `FilterBar`: el campo de texto lleva lupa y `placeholder` (el nombre accesible es la etiqueta del campo); "Agregar filtro" no hace nada sin valor; `quickFilters` (slot para `FilterChipGroup`), "Limpiar filtros" (`showClear`, default true) y `resultCount` ("96 expedientes").
