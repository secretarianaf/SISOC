import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import App from "../App";
import { findRoute } from "./index";
import { readyContext, setViewport } from "./testFixtures";

const { webGet } = vi.hoisted(() => ({ webGet: vi.fn() }));
vi.mock("@sisoc/api", () => ({
  crearCliente: vi.fn(() => ({ get: webGet, post: vi.fn() })),
  leerCookie: vi.fn(() => "synthetic-csrf-token"),
}));

const ID = "0b6d8f3e-1c2a-4f5b-9d7e-123456789abc";

beforeEach(() => { vi.clearAllMocks(); document.title = "SISOC"; setViewport(false); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("DataCalle case route", () => {
  it("owns only the native case path", () => {
    expect(findRoute(`/datacalle/casos/${ID}/`)?.route.name).toBe("datacalle-casos");
    for (const path of [`/datacalle/casos/${ID}`, `/datacalle/casos/${ID.toUpperCase()}/`, "/datacalle/casos/12/"]) {
      expect(findRoute(path)?.route.name, path).not.toBe("datacalle-casos");
    }
  });

  it("shows the not-found page for a case out of scope", async () => {
    webGet.mockImplementation((url: string) => {
      if (url === "web/session/") return Promise.resolve({ data: readyContext, status: 200 });
      return Promise.resolve({ data: { detail: "No encontrado." }, status: 404 });
    });
    window.history.replaceState({}, "", `/datacalle/casos/${ID}/`);
    render(<App />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("No se encontró la página."));
  });
});
