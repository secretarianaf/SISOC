// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { DataTable } from "./DataTable";
import type { DataTableColumn } from "./DataTable";
import { RowAction, RowActions } from "./RowAction";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

interface Row {
  id: number;
  nombre: string;
  legajos: number;
}
const rows: Row[] = [
  { id: 1, nombre: "Corrientes", legajos: 26 },
  { id: 2, nombre: "Misiones", legajos: 12 },
];
const columns: DataTableColumn<Row>[] = [
  { id: "nombre", header: "Provincia", render: (r) => r.nombre },
  { id: "legajos", header: "Legajos", align: "right", render: (r) => r.legajos },
];

it("renderiza encabezados, filas y alinea las celdas numéricas a la derecha", () => {
  renderWithTheme(<DataTable aria-label="Expedientes" columns={columns} rows={rows} getRowId={(r) => r.id} />);
  expect(screen.getByRole("columnheader", { name: "Provincia" })).toBeTruthy();
  expect(screen.getByText("Corrientes")).toBeTruthy();
  expect(screen.getByRole("cell", { name: "26" }).className).toContain("MuiTableCell-alignRight");
});

it("la columna de acciones es sticky a la derecha con fondo paper y acciones con aria-label", () => {
  const onView = vi.fn();
  renderWithTheme(
    <DataTable
      aria-label="Expedientes"
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      actions={(r) => (
        <RowActions>
          <RowAction label={`Ver ${r.nombre}`} icon={<span>v</span>} onClick={onView} />
          <RowAction label={`Eliminar ${r.nombre}`} icon={<span>e</span>} color="error" />
        </RowActions>
      )}
    />,
  );
  expect(screen.getByRole("columnheader", { name: "Acciones" })).toBeTruthy();
  const cell = document.querySelector("[data-sticky-actions='true']") as HTMLElement;
  const style = getComputedStyle(cell);
  expect(style.position).toBe("sticky");
  expect(style.right).toBe("0px");
  expect(within(cell).getByRole("button", { name: "Ver Corrientes" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ver Misiones" }));
  expect(onView).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Eliminar Misiones" }).className).toContain("MuiIconButton-colorError");
});

it("el contenedor tiene scroll horizontal y la tabla el ancho mínimo pedido", () => {
  const { container } = renderWithTheme(
    <DataTable aria-label="T" columns={columns} rows={rows} getRowId={(r) => r.id} minWidth={900} />,
  );
  expect(getComputedStyle(container.querySelector(".MuiTableContainer-root") as HTMLElement).overflowX).toBe("auto");
  expect(getComputedStyle(screen.getByRole("table")).minWidth).toBe("900px");
});

it("la paginación está en español", () => {
  const onPageChange = vi.fn();
  renderWithTheme(
    <DataTable
      aria-label="T"
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      pagination={{ page: 0, rowsPerPage: 6, count: 140, onPageChange, rowsPerPageOptions: [6, 12] }}
    />,
  );
  expect(screen.getByText("Filas por página")).toBeTruthy();
  expect(screen.getByText("1–6 de 140")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Página anterior" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
  expect(onPageChange).toHaveBeenCalledExactlyOnceWith(1);
});

it("sin filas muestra el mensaje vacío ocupando todas las columnas", () => {
  renderWithTheme(
    <DataTable aria-label="T" columns={columns} rows={[]} getRowId={(r) => r.id} emptyMessage="No hay expedientes." />,
  );
  const cell = screen.getByText("No hay expedientes.").closest("td") as HTMLTableCellElement;
  expect(cell.colSpan).toBe(2);
});

it("cargando muestra el estado de carga y marca la tabla como ocupada", () => {
  renderWithTheme(<DataTable aria-label="T" columns={columns} rows={rows} getRowId={(r) => r.id} loading />);
  expect(screen.getByRole("status").textContent).toContain("Cargando");
  expect(screen.getByRole("table").getAttribute("aria-busy")).toBe("true");
  expect(screen.queryByText("Corrientes")).toBeNull();
});

it("RowAction deshabilitado sigue teniendo nombre accesible", () => {
  renderWithTheme(<RowAction label="Editar" icon={<span>x</span>} disabled />);
  expect((screen.getByRole("button", { name: "Editar" }) as HTMLButtonElement).disabled).toBe(true);
});

it("por defecto se dibuja sobre su propio Paper outlined; con surface none, sin superficie", () => {
  const { container, unmount } = renderWithTheme(
    <DataTable aria-label="Con superficie" columns={columns} rows={rows} getRowId={(r) => r.id} />,
  );
  expect(container.querySelector(".MuiPaper-outlined")).not.toBeNull();
  unmount();

  const sin = renderWithTheme(
    <DataTable aria-label="Sin superficie" surface="none" columns={columns} rows={rows} getRowId={(r) => r.id} />,
  );
  expect(sin.container.querySelector(".MuiPaper-root")).toBeNull();
});

it("una columna con secondary muestra la línea de apoyo bajo el valor", () => {
  renderWithTheme(
    <DataTable
      aria-label="Legajos"
      columns={[{ id: "n", header: "Persona", render: (r) => r.nombre, secondary: (r) => `${r.legajos} legajos` }]}
      rows={rows}
      getRowId={(r) => r.id}
    />,
  );
  expect(screen.getByText("26 legajos")).toBeTruthy();
});

it("isNested marca solo las filas anidadas con el marcador de subnivel", () => {
  renderWithTheme(
    <DataTable aria-label="Legajos" columns={columns} rows={rows} getRowId={(r) => r.id} isNested={(r) => r.id === 2} />,
  );
  expect(screen.getAllByTestId("ds-nested-marker")).toHaveLength(1);
  expect(within(screen.getByText("Misiones").closest("td")!).getByTestId("ds-nested-marker")).toBeTruthy();
});

it("las acciones de fila son primary por defecto y error para lo destructivo; la paginación ofrece Filas por página", () => {
  const onRows = vi.fn();
  renderWithTheme(
    <DataTable
      aria-label="Expedientes"
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      actions={() => (
        <RowActions>
          <RowAction label="Ver" icon={<span />} />
          <RowAction label="Borrar" color="error" icon={<span />} />
        </RowActions>
      )}
      pagination={{ page: 0, rowsPerPage: 10, count: 96, onPageChange: vi.fn(), onRowsPerPageChange: onRows }}
    />,
  );
  expect(screen.getAllByRole("button", { name: "Ver" })[0]!.className).toContain("MuiIconButton-colorPrimary");
  expect(screen.getAllByRole("button", { name: "Borrar" })[0]!.className).toContain("MuiIconButton-colorError");
  expect(screen.getByText("Filas por página")).toBeTruthy();
  expect(screen.getByText("1–10 de 96")).toBeTruthy();
});
