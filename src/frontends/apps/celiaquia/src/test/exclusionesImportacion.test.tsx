import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DsThemeProvider } from "@sisoc/ui/ds";
import type { ExclusionImportacion } from "@sisoc/api";
import { ExclusionesImportacion } from "../componentes/ExclusionesImportacion";

/**
 * Personas que no se incorporaron porque ya estaban en el programa.
 *
 * Es la validación que el usuario reportó como faltante: no se puede cargar la
 * misma persona en dos expedientes, y se valida por documento. La regla corre
 * en `ImportacionService`; lo que faltaba era mostrarla.
 */

const exclusiones: ExclusionImportacion[] = [
  {
    fila: 5,
    documento: "20111111112",
    nombre: "Ana",
    apellido: "Perez",
    motivo: "Ya está dentro del programa en otro expediente",
    expediente_origen_id: 7,
  },
  {
    fila: 9,
    documento: "20111111113",
    nombre: "Luis",
    apellido: "Gomez",
    motivo: "Ya existe en este expediente",
  },
];

const montar = (datos: ExclusionImportacion[]) =>
  render(
    <MemoryRouter>
      <DsThemeProvider>
        <ExclusionesImportacion exclusiones={datos} />
      </DsThemeProvider>
    </MemoryRouter>,
  );

describe("ExclusionesImportacion", () => {
  it("lista cada persona con su documento y su motivo", () => {
    montar(exclusiones);

    expect(screen.getByText(/Perez, Ana/)).toBeInTheDocument();
    expect(screen.getByText("20111111112")).toBeInTheDocument();
    expect(
      screen.getByText(/Ya está dentro del programa en otro expediente/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ya existe en este expediente/)).toBeInTheDocument();
  });

  it("enlaza al expediente donde la persona ya está cargada", () => {
    montar(exclusiones);

    const enlace = screen.getByRole("link", { name: "#7" });
    expect(enlace).toHaveAttribute("href", "/expedientes/7");
  });

  it("no inventa un enlace cuando el back no mandó el expediente de origen", () => {
    montar([exclusiones[1]]);

    expect(screen.queryByRole("link")).toBeNull();
  });

  it("una sola persona se explica en el aviso, con el CUIL y el expediente de origen", () => {
    montar([{ ...exclusiones[0], estado_expediente_origen: "SUBSANADO" }]);

    expect(screen.getByText("No se creó 1 legajo")).toBeInTheDocument();
    expect(
      screen.getByText("La persona con CUIL 20-11111111-2 ya tiene un legajo en el expediente 7, en estado SUBSANADO."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("varias personas muestran el aviso con el total y la tabla", () => {
    montar(exclusiones);

    expect(screen.getByText("2 personas no se cargaron")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Personas no incorporadas" })).toBeInTheDocument();
  });

  it("no ocupa lugar si no hubo exclusiones", () => {
    const { container } = montar([]);

    expect(container).toBeEmptyDOMElement();
  });
});
