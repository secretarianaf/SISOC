import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import { EditarDatosLegajo } from "../componentes/legajo/EditarDatosLegajo";

const m = vi.hoisted(() => ({
  datos: vi.fn(),
  actualizar: vi.fn(),
  catalogos: vi.fn(),
  municipios: vi.fn(),
  localidades: vi.fn(),
}));

vi.mock("../api", () => ({
  api: {
    legajos: { datos: m.datos, actualizarDatos: m.actualizar },
    expedientes: {
      catalogos: m.catalogos,
      municipios: m.municipios,
      localidades: m.localidades,
    },
  },
}));

const completar = vi.fn();
const renderizar = (autorizado = true) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DsThemeProvider>
      <SnackbarProvider>
        <EditarDatosLegajo expedienteId={5} legajoId={101} autorizado={autorizado} alGuardar={completar} />
      </SnackbarProvider>
    </DsThemeProvider>
  </QueryClientProvider>,
);

beforeEach(() => {
  vi.clearAllMocks();
  m.datos.mockResolvedValue({
    apellido: "Acosta", nombre: "Mariela", documento: "27284419631", fecha_nacimiento: "1990-01-01",
    sexo: 1, nacionalidad: 1, telefono: "1144556677", email: "m@example.test", calle: "Mitre",
    altura: "10", codigo_postal: "1900", municipio: 3, localidad: 4,
  });
  m.actualizar.mockResolvedValue({});
  m.catalogos.mockResolvedValue({
    sexos: [{ id: 1, nombre: "Femenino" }],
    nacionalidades: [{ id: 1, nombre: "Argentina" }],
  });
  m.municipios.mockResolvedValue([{ id: 3, nombre: "La Plata" }]);
  m.localidades.mockResolvedValue([{ localidad_id: 4, localidad_nombre: "Tolosa", municipio_id: 3 }]);
});

describe("Edición de datos de legajo en v2", () => {
  it("el servidor controla la visibilidad y la actualización conserva los opcionales intactos", async () => {
    const restringido = renderizar(false);
    expect(screen.queryByRole("button", { name: "Editar datos" })).not.toBeInTheDocument();

    restringido.unmount();
    renderizar(true);
    fireEvent.click(screen.getByRole("button", { name: "Editar datos" }));
    const dialogo = await screen.findByRole("dialog", { name: "Editar datos del legajo 101" });
    await waitFor(() => expect(within(dialogo).getByRole("textbox", { name: "Apellido" })).toHaveValue("Acosta"));
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Apellido" }), { target: { value: "Pérez" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(m.actualizar).toHaveBeenCalledWith(101, {
      apellido: "Pérez", nombre: "Mariela", documento: "27284419631", fecha_nacimiento: "1990-01-01",
      sexo: 1, nacionalidad: 1, telefono: "1144556677", email: "m@example.test", calle: "Mitre",
      altura: "10", codigo_postal: "1900", municipio: 3, localidad: 4,
    }));
    expect(completar).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("permite completar catálogos ausentes con municipio antes de localidad", async () => {
    m.datos.mockResolvedValue({
      apellido: "Acosta", nombre: "Mariela", documento: "27284419631", fecha_nacimiento: null,
      sexo: null, nacionalidad: 1, telefono: null, email: null, calle: null, altura: null,
      codigo_postal: null, municipio: null, localidad: null,
    });
    renderizar(true);
    fireEvent.click(screen.getByRole("button", { name: "Editar datos" }));
    const dialogo = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialogo).getByRole("textbox", { name: "Apellido" })).toHaveValue("Acosta"));
    expect(m.localidades).not.toHaveBeenCalled();
    const localidad = within(dialogo).getByRole("combobox", { name: "Localidad" });
    expect(localidad).toHaveAttribute("aria-disabled", "true");
    fireEvent.mouseDown(within(dialogo).getByRole("combobox", { name: "Municipio" }));
    fireEvent.click(await screen.findByRole("option", { name: "La Plata" }));
    await waitFor(() => expect(m.localidades).toHaveBeenCalledWith(5, { municipio: 3 }));
  });
});
it("cancelar descarta el borrador al volver a abrir el editor", async () => {
  renderizar(true);
  fireEvent.click(screen.getByRole("button", { name: "Editar datos" }));
  let dialogo = await screen.findByRole("dialog");
  await waitFor(() => expect(within(dialogo).getByRole("textbox", { name: "Apellido" })).toHaveValue("Acosta"));
  fireEvent.change(within(dialogo).getByRole("textbox", { name: "Apellido" }), { target: { value: "Borrador cancelado" } });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Editar datos" }));
  dialogo = await screen.findByRole("dialog");
  await waitFor(() => expect(m.datos).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(within(dialogo).getByRole("textbox", { name: "Apellido" })).toHaveValue("Acosta"));
  expect(m.actualizar).not.toHaveBeenCalled();
});
