import { describe, expect, it, vi } from "vitest";
import { findRoute } from "./index";
import { datacalleRelevamientosRoute } from "./datacalleRelevamientos";

vi.mock("./situacionCalle/relevamientos/RelevamientosBandeja", () => ({ RelevamientosBandeja: () => <div>stub-bandeja</div> }));
vi.mock("./situacionCalle/relevamientos/RelevamientoDetalle", () => ({
  RelevamientoDetalle: ({ id, openDelete }: { id: string; openDelete?: boolean }) => <div>{`stub-detalle ${id} ${openDelete ? "delete" : "view"}`}</div>,
}));
vi.mock("./datacalleRelevamientoForm", () => ({ RelevamientoForm: ({ id }: { id?: string }) => <div>{`stub-form ${id ?? "new"}`}</div> }));

const ID = "0b6d8f3e-1c2a-4f5b-9d7e-123456789abc";
const BASE = "/datacalle/relevamientos/";

describe("DataCalle operativos route", () => {
  it("owns only the native operativo paths", () => {
    for (const path of [BASE, `${BASE}crear/`, `${BASE}${ID}/`, `${BASE}${ID}/editar/`, `${BASE}${ID}/eliminar/`]) {
      expect(findRoute(path)?.route.name, path).toBe("datacalle-relevamientos");
    }
    for (const path of ["/datacalle/relevamientos", `${BASE}${ID.toUpperCase()}/`, `${BASE}12/`, `${BASE}${ID}/cerrar/`, `/datacalle/casos/${ID}/`]) {
      expect(findRoute(path)?.route.name, path).not.toBe("datacalle-relevamientos");
    }
  });

  it("maps each path to its action and id", () => {
    const match = datacalleRelevamientosRoute.match;
    expect(match(BASE)).toEqual({ action: "list" });
    expect(match(`${BASE}crear/`)).toEqual({ action: "crear" });
    expect(match(`${BASE}${ID}/`)).toEqual({ id: ID, action: "detail" });
    expect(match(`${BASE}${ID}/editar/`)).toEqual({ id: ID, action: "editar" });
    expect(match(`${BASE}${ID}/eliminar/`)).toEqual({ id: ID, action: "eliminar" });
  });

  it("renders the screen of each action", () => {
    const html = (params: Parameters<typeof datacalleRelevamientosRoute.render>[0]) => {
      const el = datacalleRelevamientosRoute.render(params) as { type: (p: object) => { props: { children: string } } | null; props: object };
      return el.type(el.props);
    };
    expect(html({ action: "list" })?.props.children).toBe("stub-bandeja");
    expect(html({ action: "crear" })?.props.children).toBe("stub-form new");
    expect(html({ id: ID, action: "editar" })?.props.children).toBe(`stub-form ${ID}`);
    expect(html({ id: ID, action: "detail" })?.props.children).toBe(`stub-detalle ${ID} view`);
    expect(html({ id: ID, action: "eliminar" })?.props.children).toBe(`stub-detalle ${ID} delete`);
  });
});
