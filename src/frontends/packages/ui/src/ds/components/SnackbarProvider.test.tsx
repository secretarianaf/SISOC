// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { SnackbarProvider, useNotify } from "./SnackbarProvider";
import type { NotifyOptions } from "./SnackbarProvider";
import { renderWithTheme } from "./testUtils";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Trigger({ messages }: { messages: { text: string; options?: NotifyOptions }[] }) {
  const notify = useNotify();
  return (
    <button
      type="button"
      onClick={() => messages.forEach((m) => notify(m.text, m.options))}
    >
      Disparar
    </button>
  );
}

const fire = () => fireEvent.click(screen.getByRole("button", { name: "Disparar" }));

it("muestra el mensaje como Alert filled success con la cruz", () => {
  renderWithTheme(
    <SnackbarProvider>
      <Trigger messages={[{ text: "Expediente 297 enviado a Nación" }]} />
    </SnackbarProvider>,
  );
  fire();
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("Expediente 297 enviado a Nación");
  expect(alert.className).toContain("MuiAlert-filled");
  expect(alert.className).toContain("MuiAlert-colorSuccess");
  expect(screen.getByRole("button", { name: "Cerrar" })).toBeTruthy();
});

it("la cruz cierra el aviso", async () => {
  renderWithTheme(
    <SnackbarProvider>
      <Trigger messages={[{ text: "Legajo 1661 aprobado" }]} />
    </SnackbarProvider>,
  );
  fire();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(screen.queryByText("Legajo 1661 aprobado")).toBeNull());
});

it("se cierra solo a los 6 segundos", async () => {
  vi.useFakeTimers();
  renderWithTheme(
    <SnackbarProvider>
      <Trigger messages={[{ text: "Legajo 1661 aprobado" }]} />
    </SnackbarProvider>,
  );
  fire();
  expect(screen.getByText("Legajo 1661 aprobado")).toBeTruthy();
  await vi.advanceTimersByTimeAsync(5900);
  expect(screen.getByText("Legajo 1661 aprobado")).toBeTruthy();
  await vi.advanceTimersByTimeAsync(1500);
  expect(screen.queryByText("Legajo 1661 aprobado")).toBeNull();
});

it("encola: muestra de a uno y pasa al siguiente al cerrar", async () => {
  renderWithTheme(
    <SnackbarProvider>
      <Trigger messages={[{ text: "Primero" }, { text: "Segundo" }]} />
    </SnackbarProvider>,
  );
  fire();
  expect(screen.getByText("Primero")).toBeTruthy();
  expect(screen.queryByText("Segundo")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(screen.getByText("Segundo")).toBeTruthy());
  expect(screen.queryByText("Primero")).toBeNull();
});

it("con acción muestra la acción y la cruz, y la acción se ejecuta", async () => {
  const onClick = vi.fn();
  renderWithTheme(
    <SnackbarProvider>
      <Trigger messages={[{ text: "Cupo cerrado", options: { action: { label: "Reprocesar cruce", onClick } } }]} />
    </SnackbarProvider>,
  );
  fire();
  expect(screen.getByRole("button", { name: "Cerrar" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reprocesar cruce" }));
  expect(onClick).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.queryByText("Cupo cerrado")).toBeNull());
});

it("admite severidad error", () => {
  renderWithTheme(
    <SnackbarProvider>
      <Trigger messages={[{ text: "No se pudo guardar", options: { severity: "error" } }]} />
    </SnackbarProvider>,
    "dark",
  );
  fire();
  const { className } = screen.getByRole("alert");
  expect(className).toContain("MuiAlert-filled");
  expect(className).toContain("MuiAlert-colorError");
});

it("useNotify fuera del provider falla con un mensaje claro", () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(() => renderWithTheme(<Trigger messages={[]} />)).toThrow("useNotify debe usarse dentro de <SnackbarProvider>.");
  spy.mockRestore();
});
