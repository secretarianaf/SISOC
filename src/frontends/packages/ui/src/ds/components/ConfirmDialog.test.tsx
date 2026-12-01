// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { ConfirmDialog } from "./ConfirmDialog";
import { renderWithTheme } from "./testUtils";

afterEach(cleanup);

const base = { open: true, title: "¿Eliminar el expediente 290?", confirmLabel: "Eliminar expediente" };

it("está nombrado por su título y descrito por el cuerpo", () => {
  renderWithTheme(<ConfirmDialog {...base} body="Esta acción no se puede deshacer." onConfirm={vi.fn()} onClose={vi.fn()} />);
  const dialog = screen.getByRole("dialog", { name: "¿Eliminar el expediente 290?" });
  expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
  expect(document.getElementById(dialog.getAttribute("aria-describedby")!)?.textContent).toBe(
    "Esta acción no se puede deshacer.",
  );
});

it("el botón de acción llama a onConfirm y Cancelar a onClose", () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  renderWithTheme(<ConfirmDialog {...base} onConfirm={onConfirm} onClose={onClose} />);
  fireEvent.click(screen.getByRole("button", { name: "Eliminar expediente" }));
  expect(onConfirm).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(onClose).toHaveBeenCalledOnce();
});

it("Cancelar queda a la izquierda de la acción", () => {
  renderWithTheme(<ConfirmDialog {...base} onConfirm={vi.fn()} onClose={vi.fn()} />);
  // The close X is a separate icon button; the action row keeps Cancelar before the action.
  const acciones = screen.getAllByRole("button").filter((b) => b.textContent);
  expect(acciones.map((b) => b.textContent)).toEqual(["Cancelar", "Eliminar expediente"]);
});

it("destructivo usa el color error", () => {
  renderWithTheme(<ConfirmDialog {...base} destructive onConfirm={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Eliminar expediente" }).className).toContain("colorError");
});

it("confirmDisabled impide confirmar", () => {
  const onConfirm = vi.fn();
  renderWithTheme(<ConfirmDialog {...base} confirmDisabled onConfirm={onConfirm} onClose={vi.fn()} />);
  const button = screen.getByRole("button", { name: "Eliminar expediente" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(onConfirm).not.toHaveBeenCalled();
});

it("cargando bloquea Cancelar y la confirmación", () => {
  const onConfirm = vi.fn();
  renderWithTheme(<ConfirmDialog {...base} loading onConfirm={onConfirm} onClose={vi.fn()} />);
  expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: /Eliminar expediente/ }) as HTMLButtonElement).disabled).toBe(true);
});

it("los campos hijos van dentro de un formulario noValidate y Enter confirma", () => {
  const onConfirm = vi.fn();
  renderWithTheme(
    <ConfirmDialog {...base} onConfirm={onConfirm} onClose={vi.fn()}>
      <input aria-label="Motivo" required />
    </ConfirmDialog>,
  );
  const form = screen.getByLabelText("Motivo").closest("form") as HTMLFormElement;
  expect(form.noValidate).toBe(true);
  fireEvent.submit(form);
  expect(onConfirm).toHaveBeenCalledOnce();
});

it("cerrado no renderiza el diálogo", () => {
  renderWithTheme(<ConfirmDialog {...base} open={false} onConfirm={vi.fn()} onClose={vi.fn()} />);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("tiene un boton Cerrar arriba a la derecha que llama a onClose", () => {
  const onClose = vi.fn();
  renderWithTheme(
    <ConfirmDialog open title="Titulo" confirmLabel="Confirmar" onConfirm={vi.fn()} onClose={onClose} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cerrar diálogo" }));
  expect(onClose).toHaveBeenCalled();
});
