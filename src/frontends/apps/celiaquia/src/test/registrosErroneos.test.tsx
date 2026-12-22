import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DsThemeProvider, SnackbarProvider } from "@sisoc/ui/ds";
import type { RegistroErroneo } from "@sisoc/api";

/**
 * Corrección de una fila que no se pudo importar.
 *
 * El bug que fijan estos tests: el modal mostraba **todo** como texto libre.
 * `municipio` y `localidad` llegan del Excel como ids internos (4468, 129) o
 * como códigos de otro sistema, y el error es literalmente
 * `municipio 40 no encontrado`. Con una caja de texto no hay forma de
 * corregirlo, porque nadie conoce el id. Esos campos van como desplegable,
 * igual que en la pantalla Django.
 */

vi.mock("../api", () => ({
  api: {
    expedientes: {
      catalogos: vi.fn().mockResolvedValue({
        sexos: [
          { id: 1, nombre: "Femenino" },
          { id: 2, nombre: "Masculino" },
        ],
        nacionalidades: [{ id: 9, nombre: "ARGENTINA" }],
      }),
      municipios: vi.fn().mockResolvedValue([{ id: 129, nombre: "La Plata" }]),
      localidades: vi.fn().mockResolvedValue([
        {
          localidad_id: 4468,
          localidad_nombre: "Tolosa",
          municipio_id: 129,
          municipio_nombre: "La Plata",
        },
        {
          localidad_id: 9001,
          localidad_nombre: "Berisso",
          municipio_id: 130,
          municipio_nombre: "Berisso",
        },
      ]),
      actualizarRegistroErroneo: vi.fn().mockResolvedValue({}),
      reprocesarRegistrosErroneos: vi.fn().mockResolvedValue({}),
      eliminarRegistroErroneo: vi.fn().mockResolvedValue({}),
    },
  },
}));

const { RegistrosErroneos } = await import("../componentes/RegistrosErroneos");
const { api } = await import("../api");

const registro: RegistroErroneo = {
  id: 2,
  expediente: 4,
  fila_excel: 2,
  datos_raw: {
    apellido: "cabrera",
    nombre: "claudia beatriz",
    documento: "27254145751",
    sexo: "F",
    nacionalidad: "ARGENTINA",
    municipio: "40",
    localidad: "",
    calle: "RUTA 40",
    nombre_responsable: "Juan",
    sexo_responsable: "M",
    localidad_responsable: "Tolosa (Buenos Aires)",
    fecha_nacimiento: "2000-06-25 00:00:00",
  },
  campo_error: "",
  mensaje_error: "Error al reprocesar: ['municipio 40 no encontrado']",
  procesado: false,
  creado_en: "2026-10-01T10:00:00-03:00",
  procesado_en: null,
  invalid_fields: [],
};

const montar = (registros: RegistroErroneo[] = [registro]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DsThemeProvider>
        <SnackbarProvider>
          <RegistrosErroneos registros={registros} expedienteId={4} />
        </SnackbarProvider>
      </DsThemeProvider>
    </QueryClientProvider>,
  );

const abrirEditor = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Corregir la fila 2/ }));
  return screen.findByRole("dialog");
};

describe("RegistrosErroneos", () => {
  it("muestra la fila con error y su mensaje", () => {
    montar();

    // Figma: subtítulo con la cantidad, persona con "Documento N" y acción para todos.
    expect(screen.getByText(/1 fila del Excel no se cargó/)).toBeInTheDocument();
    expect(screen.getByText("Documento 27254145751")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reprocesar todos" })).toBeEnabled();

    // Lenguaje claro: campo y qué corregir, nunca el mensaje técnico.
    expect(
      screen.getByText(/Municipio: el valor no está en la lista/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no encontrado/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Corregir la fila 2/ }),
    ).toBeEnabled();
  });

  it("los campos de texto siguen siendo editables", async () => {
    montar();
    const modal = await abrirEditor();

    const documento = within(modal).getByLabelText("Documento (CUIL) *");
    fireEvent.change(documento, { target: { value: "27222222222" } });
    expect(documento).toHaveValue("27222222222");
  });

  it("sexo y nacionalidad son desplegables, no texto libre", async () => {
    montar();
    const modal = await abrirEditor();

    for (const campo of ["Sexo *", "Nacionalidad *", "Municipio (ID) *", "Localidad (ID) *"]) {
      const control = within(modal).getByLabelText(campo);
      expect(
        control.getAttribute("role") === "combobox" ||
          control.closest(".MuiSelect-root") !== null ||
          within(modal).queryByRole("combobox", { name: campo }) !== null,
        `${campo} debería ser un desplegable`,
      ).toBe(true);
    }
  });

  it("avisa cuando el valor del Excel no está en el catálogo", async () => {
    montar();
    await abrirEditor();

    // El archivo traía municipio="40", que no existe: hay que elegir uno válido.
    expect(
      await screen.findByText(/El archivo traía "40"/),
    ).toBeInTheDocument();
  });

  it("localidad queda bloqueada hasta elegir municipio", async () => {
    montar();
    const modal = await abrirEditor();

    expect(within(modal).getByText(/Elegí primero un municipio válido/)).toBeInTheDocument();
  });

  it("no se queda sin campos cuando `datos_raw` viene vacío", async () => {
    montar([{ ...registro, datos_raw: {} }]);
    const modal = await abrirEditor();

    expect(
      within(modal).getByText(/no tiene datos para editar/),
    ).toBeInTheDocument();
  });
});


describe("campos del responsable", () => {
  it("sexo del responsable es desplegable, no texto libre", async () => {
    montar();
    const modal = await abrirEditor();

    expect(
      within(modal).queryByRole("combobox", { name: /Sexo del responsable/ }) !==
        null ||
        within(modal)
          .getByLabelText(/Sexo del responsable/)
          .closest(".MuiSelect-root") !== null,
    ).toBe(true);
  });

  it("la localidad del responsable tiene buscador, no un desplegable largo", async () => {
    // Una provincia llega a 2.699 localidades: con <Select> la pantalla se
    // vuelve inusable, que es el mismo problema que tiene el front viejo.
    montar();
    const modal = await abrirEditor();

    const control = await within(modal).findByRole("combobox", {
      name: /Localidad del responsable/,
    });
    expect(control).toHaveAttribute("aria-autocomplete", "list");
  });

  it("avisa si el texto del Excel no coincide con ninguna localidad", async () => {
    montar();
    await abrirEditor();

    expect(
      await screen.findByText(/El archivo traía "Tolosa \(Buenos Aires\)"/),
    ).toBeInTheDocument();
  });

  it("elegir una localidad guarda su id, no el nombre", async () => {
    // El validador acepta nombre, pero si hay dos iguales falla con
    // "Localidad responsable ambigua". Mandar el id lo evita.
    montar();
    const modal = await abrirEditor();

    const control = await within(modal).findByRole("combobox", {
      name: /Localidad del responsable/,
    });
    fireEvent.change(control, { target: { value: "Berisso" } });
    fireEvent.click(await screen.findByText(/Berisso \(Berisso\)/));

    expect(control).toHaveValue("Berisso (Berisso)");
  });
});


describe("campos de fecha", () => {
  it("se editan en DD/MM/YYYY, no como el timestamp crudo del Excel", async () => {
    montar();
    const modal = await abrirEditor();

    const fecha = within(modal).getByLabelText("Fecha de nacimiento *");
    expect(fecha).toHaveValue("25/06/2000");
  });

  it("siguen siendo editables", async () => {
    montar();
    const modal = await abrirEditor();

    const fecha = within(modal).getByLabelText("Fecha de nacimiento *");
    fireEvent.change(fecha, { target: { value: "01/01/1990" } });
    expect(fecha).toHaveValue("01/01/1990");
  });
});


describe("marcar y corregir el campo con error", () => {
  const resumen = {
    creados: 1,
    errores: 0,
    errores_detalle: [],
    excluidos: 0,
    excluidos_detalle: [],
    registros_restantes: 0,
    alerta_resumen: "",
    detalle: "ok",
  };

  it("preselecciona la nacionalidad por nombre cuando el Excel trae texto", async () => {
    montar();
    const modal = await abrirEditor();

    const nacionalidad = within(modal).getByLabelText("Nacionalidad *");
    await vi.waitFor(() => expect(nacionalidad).toHaveTextContent("ARGENTINA"));
    expect(nacionalidad).not.toHaveAttribute("aria-invalid", "true");
    expect(within(modal).queryByText(/El archivo traía "ARGENTINA"/)).toBeNull();
  });

  it("envía el id de la nacionalidad, no el texto del Excel", async () => {
    vi.mocked(api.expedientes.actualizarRegistroErroneo).mockResolvedValueOnce(resumen);
    montar();
    const modal = await abrirEditor();
    await vi.waitFor(() =>
      expect(within(modal).getByLabelText("Nacionalidad *")).toHaveTextContent("ARGENTINA"),
    );

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar y validar" }));

    await vi.waitFor(() =>
      expect(api.expedientes.actualizarRegistroErroneo).toHaveBeenCalled(),
    );
    const datos = vi.mocked(api.expedientes.actualizarRegistroErroneo).mock.calls.at(-1)![2];
    expect(datos.nacionalidad).toBe("9");
  });

  it("marca desde el inicio los campos que el back señala en invalid_fields", async () => {
    montar([
      {
        ...registro,
        datos_raw: { ...(registro.datos_raw as Record<string, unknown>), fecha_nacimiento_responsable: "01/01/2015" },
        mensaje_error: "['Responsable debe ser mayor de 18 años (tiene 11)']",
        invalid_fields: ["fecha_nacimiento_responsable"],
      },
    ]);
    const modal = await abrirEditor();

    const fecha = within(modal).getByLabelText(/Fecha nacimiento responsable/);
    expect(fecha).toHaveAttribute("aria-invalid", "true");
  });

  it("un 400 muestra solo el texto claro y marca los campos devueltos", async () => {
    vi.mocked(api.expedientes.actualizarRegistroErroneo).mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail: "Responsable debe ser mayor de 18 años (tiene 11)",
          invalid_fields: ["fecha_nacimiento_responsable"],
        },
      },
    });
    montar([
      {
        ...registro,
        datos_raw: { ...(registro.datos_raw as Record<string, unknown>), fecha_nacimiento_responsable: "01/01/2015" },
      },
    ]);
    const modal = await abrirEditor();

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar y validar" }));

    const alerta = await within(modal).findByRole("alert");
    expect(alerta).toHaveTextContent("Responsable debe ser mayor de 18 años (tiene 11)");
    expect(alerta).not.toHaveTextContent("invalid_fields");
    expect(alerta).not.toHaveTextContent("[");
    expect(within(modal).getByLabelText(/Fecha nacimiento responsable/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("tras un 400 solo quedan marcados los campos de la nueva validación", async () => {
    vi.mocked(api.expedientes.actualizarRegistroErroneo).mockRejectedValueOnce({
      response: {
        status: 400,
        data: {
          detail: "Responsable debe ser mayor de 18 años (tiene 11)",
          invalid_fields: ["fecha_nacimiento_responsable"],
        },
      },
    });
    montar([
      {
        ...registro,
        datos_raw: { ...(registro.datos_raw as Record<string, unknown>), fecha_nacimiento_responsable: "01/01/2015" },
        mensaje_error: "['calle obligatoria']",
      },
    ]);
    const modal = await abrirEditor();
    expect(within(modal).getByLabelText(/^Calle/)).toHaveAttribute("aria-invalid", "true");

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar y validar" }));

    await within(modal).findByRole("alert");
    expect(within(modal).getByLabelText(/^Calle/)).not.toHaveAttribute("aria-invalid", "true");
    expect(within(modal).getByLabelText(/Fecha nacimiento responsable/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("si la fila corregida no se procesa, marca los campos del nuevo error", async () => {
    vi.mocked(api.expedientes.actualizarRegistroErroneo).mockResolvedValueOnce({
      ...resumen,
      creados: 0,
      errores: 1,
      errores_detalle: ["Fila 2: ['calle obligatoria']"],
    });
    montar();
    const modal = await abrirEditor();

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar y validar" }));

    await within(modal).findByRole("alert");
    expect(within(modal).getByLabelText(/^Calle/)).toHaveAttribute("aria-invalid", "true");
  });

  it("al guardar bien informa el resultado real de procesar la fila", async () => {
    vi.mocked(api.expedientes.actualizarRegistroErroneo).mockResolvedValueOnce({
      ...resumen,
      creados: 0,
      excluidos: 1,
    });
    montar();
    const modal = await abrirEditor();

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar y validar" }));

    expect(await screen.findByText(/no se creó el legajo/)).toBeInTheDocument();
  });
});

describe("catálogos del Excel resueltos por nombre", () => {
  const conResponsable: RegistroErroneo = {
    ...registro,
    datos_raw: {
      ...(registro.datos_raw as Record<string, unknown>),
      municipio: "La Plata",
      municipio_responsable: "La Plata",
      localidad_responsable: "Tolosa",
      sexo: "F",
    },
  };

  it("preselecciona la localidad del responsable y envía su id", async () => {
    montar([conResponsable]);
    const modal = await abrirEditor();
    const control = await within(modal).findByRole("combobox", {
      name: /Localidad del responsable/,
    });
    await vi.waitFor(() => expect(control).toHaveValue("Tolosa (La Plata)"));
    expect(within(modal).queryByText(/El archivo traía "Tolosa"/)).toBeNull();

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar y validar" }));
    await vi.waitFor(() =>
      expect(api.expedientes.actualizarRegistroErroneo).toHaveBeenCalled(),
    );
    const datos = vi.mocked(api.expedientes.actualizarRegistroErroneo).mock.calls.at(-1)![2];
    expect(datos.localidad_responsable).toBe("4468");
  });

  it("preselecciona el sexo abreviado del Excel (F) y envía su id", async () => {
    montar([conResponsable]);
    const modal = await abrirEditor();
    const sexo = within(modal).getByLabelText("Sexo *");
    await vi.waitFor(() => expect(sexo).toHaveTextContent("Femenino"));

    fireEvent.click(within(modal).getByRole("button", { name: "Guardar y validar" }));
    await vi.waitFor(() =>
      expect(api.expedientes.actualizarRegistroErroneo).toHaveBeenCalled(),
    );
    const datos = vi.mocked(api.expedientes.actualizarRegistroErroneo).mock.calls.at(-1)![2];
    expect(datos.sexo).toBe("1");
    expect(datos.sexo_responsable).toBe("2");
  });
});
