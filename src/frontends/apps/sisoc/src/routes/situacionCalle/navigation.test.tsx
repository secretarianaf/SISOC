import { describe, expect, it } from "vitest";
import type { NavigationNode } from "../types";
import { accountHrefOf, toDsNavigation } from "./navigation";

const leaf = (id: string, label: string, href: string | null = `/${id}/`): NavigationNode => ({ id, label, href, children: [] });
const group = (id: string, label: string, children: NavigationNode[]): NavigationNode => ({ id, label, href: null, children });

const dispositivos = leaf("dispositivos_listar", "Ver Dispositivos", "/dispositivos/");
const datacalle = leaf("datacalle_relevamientos_listar", "Relevamientos DataCalle", "/datacalle/relevamientos/");
const calle = (...children: NavigationNode[]) => group("situacion-de-calle", "Situación de Calle", children);
const cuenta = leaf("mi_cuenta", "Mi cuenta", "/mi-cuenta/");
const shape = (items: ReturnType<typeof toDsNavigation>): unknown =>
  items.map((i) => ({ label: i.label, to: i.to, children: i.children ? shape(i.children) : undefined }));

describe("toDsNavigation", () => {
  it("Coordinación: only Relevamientos then Dispositivos, with Figma icons", () => {
    const items = toDsNavigation([
      leaf("inicio", "Inicio", "/inicio/"),
      group("legajos", "Legajos", [calle(dispositivos, datacalle)]),
      cuenta,
    ]);
    expect(items.map((i) => [i.label, i.to])).toEqual([
      ["Relevamientos", "/datacalle/relevamientos/"],
      ["Dispositivos", "/dispositivos/"],
    ]);
    expect(items.every((i) => i.icon && !i.children)).toBe(true);
  });

  it("Relevamientos stays active on the casos pages", () => {
    const items = toDsNavigation([leaf("inicio", "Inicio", "/inicio/"), group("legajos", "Legajos", [calle(dispositivos, datacalle)]), cuenta]);
    expect(items.find((i) => i.label === "Relevamientos")?.alsoActiveFor).toEqual(["/datacalle/casos"]);
    expect(items.find((i) => i.label === "Dispositivos")?.alsoActiveFor).toBeUndefined();
  });

  it("only the datacalle permission leaves just Relevamientos", () => {
    const items = toDsNavigation([leaf("inicio", "Inicio", "/inicio/"), group("legajos", "Legajos", [calle(datacalle)]), cuenta]);
    expect(items.map((i) => i.label)).toEqual(["Relevamientos"]);
  });

  it("Administración-like tree keeps Inicio and the nested structure, without mi_cuenta", () => {
    const items = toDsNavigation([
      leaf("inicio", "Inicio", "/inicio/"),
      group("legajos", "Legajos", [group("comedores", "Comedores", [leaf("comedores_listar", "Ver Comedores", "/comedores/")]), calle(dispositivos, datacalle)]),
      cuenta,
    ]);
    expect(shape(items)).toEqual([
      { label: "Inicio", to: "/inicio/", children: undefined },
      {
        label: "Legajos",
        to: undefined,
        children: [
          { label: "Comedores", to: undefined, children: [{ label: "Ver Comedores", to: "/comedores/", children: undefined }] },
          {
            label: "Situación de Calle",
            to: undefined,
            children: [
              { label: "Dispositivos", to: "/dispositivos/", children: undefined },
              { label: "Relevamientos", to: "/datacalle/relevamientos/", children: undefined },
            ],
          },
        ],
      },
    ]);
    expect(JSON.stringify(shape(items))).not.toContain("Mi cuenta");
  });

  it("flattens a 4-level tree to 3 levels keeping order", () => {
    const items = toDsNavigation([
      group("a", "A", [group("b", "B", [group("c", "C", [leaf("x", "X", "/x/"), group("d", "D", [leaf("y", "Y", "/y/")])]), leaf("z", "Z", "/z/")])]),
    ]);
    expect(shape(items)).toEqual([
      {
        label: "A", to: undefined,
        children: [{
          label: "B", to: undefined,
          children: [
            { label: "X", to: "/x/", children: undefined },
            { label: "Y", to: "/y/", children: undefined },
            { label: "Z", to: "/z/", children: undefined },
          ],
        }],
      },
    ]);
  });

  it("omits links without href and groups that end empty", () => {
    const items = toDsNavigation([
      leaf("inicio", "Inicio", "/inicio/"),
      leaf("sin_href", "Sin href", null),
      group("legajos", "Legajos", []),
      group("otro", "Otro", [leaf("vacio", "Vacío", null)]),
    ]);
    expect(items.map((i) => i.label)).toEqual(["Inicio"]);
  });

  it("applies the Figma labels wherever the two entries appear", () => {
    const items = toDsNavigation([group("legajos", "Legajos", [group("comedores", "Comedores", [leaf("c", "C", "/c/")]), calle(dispositivos)])]);
    const labels = (items[0]!.children ?? []).flatMap((i) => i.children ?? []).map((i) => i.label);
    expect(labels).toContain("Dispositivos");
  });
});

describe("accountHrefOf", () => {
  it("returns the mi_cuenta href or undefined", () => {
    expect(accountHrefOf([cuenta])).toBe("/mi-cuenta/");
    expect(accountHrefOf([leaf("inicio", "Inicio")])).toBeUndefined();
  });
});
