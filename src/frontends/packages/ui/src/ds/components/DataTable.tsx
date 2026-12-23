import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import CircularProgress from "@mui/material/CircularProgress";
import SubdirectoryArrowRight from "@mui/icons-material/SubdirectoryArrowRight";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";

export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  width?: number | string;
  align?: "left" | "right" | "center";
  render: (row: T) => ReactNode;
  /** Línea secundaria (caption) debajo del valor, por ejemplo "1 hijo a cargo". */
  secondary?: (row: T) => ReactNode;
}

export interface DataTablePagination {
  /** Página actual, desde 0. */
  page: number;
  rowsPerPage: number;
  /** Total de filas del conjunto, no de la página. */
  count: number;
  onPageChange: (page: number) => void;
  onRowsPerPageChange?: (rowsPerPage: number) => void;
  rowsPerPageOptions?: number[];
  showPageCount?: boolean;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string | number;
  /** Última columna fija a la derecha, con las acciones de la fila. */
  actions?: (row: T) => ReactNode;
  actionsHeader?: string;
  actionsWidth?: number | string;
  /** Ancho mínimo útil: por debajo hay scroll horizontal. */
  minWidth?: number;
  /**
   * "outlined" (default) draws the table on its own outlined Paper, so the sticky
   * actions column (background.paper) matches the rows on any page background.
   * Use "none" when the table already lives inside a Card, Paper or Dialog.
   */
  surface?: "outlined" | "none";
  /** Filas anidadas: muestran el marcador de subnivel antes del valor de la primera columna. */
  isNested?: (row: T) => boolean;
  pagination?: DataTablePagination;
  loading?: boolean;
  emptyMessage?: ReactNode;
  /** Nombre accesible de la tabla. */
  "aria-label": string;
}

const stickyActions = {
  position: "sticky",
  right: 0,
  bgcolor: "background.paper",
  zIndex: 1,
} as const;

/** Tabla del DS: scroll horizontal, columna de acciones fija, paginación en español. */
export function DataTable<T>({
  columns,
  rows,
  getRowId,
  actions,
  actionsHeader = "Acciones",
  actionsWidth,
  minWidth = 720,
  pagination,
  loading = false,
  emptyMessage = "No hay resultados.",
  "aria-label": ariaLabel,
  surface = "outlined",
  isNested,
}: DataTableProps<T>) {
  const colSpan = columns.length + (actions ? 1 : 0);
  const superficie =
    surface === "outlined" ? { component: Paper, variant: "outlined" as const, sx: { overflow: "hidden" } } : {};
  return (
    <Box {...superficie}>
      <TableContainer sx={{ overflowX: "auto" }}>
        <Table aria-label={ariaLabel} aria-busy={loading} sx={{ minWidth }}>
          <TableHead>
            <TableRow>
              {columns.map((col) => (
                <TableCell key={col.id} align={col.align} sx={{ width: col.width }}>
                  {col.header}
                </TableCell>
              ))}
              {actions ? (
                <TableCell align="right" sx={{ ...stickyActions, width: actionsWidth }}>
                  {actionsHeader}
                </TableCell>
              ) : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={colSpan} align="center">
                  <Box role="status" sx={{ display: "inline-flex", alignItems: "center", gap: 1, py: 2 }}>
                    <CircularProgress size={20} aria-hidden="true" />
                    <Typography variant="body2" color="text.secondary">
                      Cargando…
                    </Typography>
                  </Box>
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colSpan} align="center">
                  <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                    {emptyMessage}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={getRowId(row)} hover sx={{
                  "&:hover > [data-sticky-actions='true']": {
                    backgroundImage: (theme) => `linear-gradient(${theme.palette.action.hover}, ${theme.palette.action.hover})`,
                  },
                }}>
                  {columns.map((col, index) => {
                    const secondary = col.secondary?.(row);
                    const nested = index === 0 && isNested?.(row) === true;
                    return (
                      <TableCell key={col.id} align={col.align}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1, justifyContent: col.align === "right" ? "flex-end" : "flex-start" }}>
                          {nested ? (
                            <SubdirectoryArrowRight
                              fontSize="small"
                              data-testid="ds-nested-marker"
                              sx={{ color: "text.secondary", flexShrink: 0 }}
                            />
                          ) : null}
                          <Box sx={{ minWidth: 0 }}>
                            {col.render(row)}
                            {secondary ? (
                              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                                {secondary}
                              </Typography>
                            ) : null}
                          </Box>
                        </Box>
                      </TableCell>
                    );
                  })}
                  {actions ? (
                    <TableCell align="right" sx={stickyActions} data-sticky-actions="true">
                      {actions(row)}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>
      {pagination ? (
        <TablePagination
          component="div"
          count={pagination.count}
          page={pagination.page}
          rowsPerPage={pagination.rowsPerPage}
          rowsPerPageOptions={pagination.rowsPerPageOptions ?? [10, 25, 50]}
          onPageChange={(_, page) => pagination.onPageChange(page)}
          onRowsPerPageChange={
            pagination.onRowsPerPageChange
              ? (e) => pagination.onRowsPerPageChange?.(Number(e.target.value))
              : undefined
          }
          labelRowsPerPage="Filas por página"
          labelDisplayedRows={({ from, to, count, page }) => {
            const rango = `${from}–${to} de ${count !== -1 ? count : `más de ${to}`}`;
            if (!pagination.showPageCount || count === -1) return rango;
            const total = Math.ceil(count / pagination.rowsPerPage);
            return `${rango} · Página ${total ? page + 1 : 0} de ${total}`;
          }}
          getItemAriaLabel={(type) =>
            ({ first: "Primera página", last: "Última página", next: "Página siguiente", previous: "Página anterior" })[type]
          }
        />
      ) : null}
    </Box>
  );
}
