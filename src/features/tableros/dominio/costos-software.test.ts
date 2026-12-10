import { describe, expect, it } from "vitest";
import { leerMonto, planSoftware, totalSoftware, validarLineasSoftware } from "./costos-software";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("leerMonto", () => {
  it("acepta números y textos con miles o coma decimal", () => {
    expect(leerMonto(1500.5)).toBe(1500.5);
    expect(leerMonto("1,500.50")).toBe(1500.5);
    expect(leerMonto("1500,5")).toBe(1500.5);
    expect(leerMonto("$ 2 000")).toBe(2000);
    expect(leerMonto("0")).toBe(0);
    expect(leerMonto(10.005)).toBe(10.01); // a centavos
  });
  it("rechaza negativos, vacíos y texto", () => {
    for (const v of [-1, "", "abc", "1.2.3", null, undefined, Number.NaN, Infinity, 1e15]) expect(leerMonto(v)).toBeNull();
  });
});

describe("validarLineasSoftware", () => {
  it("limpia la descripción y lee el monto", () => {
    expect(validarLineasSoftware([{ descripcion: "  Licencia   Jira ", monto: "1,200.00" }, { id: A, descripcion: "AWS", monto: 300 }]))
      .toEqual([{ descripcion: "Licencia Jira", monto: 1200 }, { id: A, descripcion: "AWS", monto: 300 }]);
  });
  it("explica qué está mal", () => {
    expect(() => validarLineasSoftware([{ descripcion: "", monto: 1 }])).toThrow("Falta la descripción del costo 1");
    expect(() => validarLineasSoftware([{ descripcion: "Jira", monto: "x" }])).toThrow("El monto de «Jira» no es válido");
    expect(() => validarLineasSoftware([{ descripcion: "Jira", monto: -5 }])).toThrow("no es válido");
    expect(() => validarLineasSoftware([{ id: "no-uuid", descripcion: "Jira", monto: 1 }])).toThrow("inválida");
    expect(() => validarLineasSoftware([{ id: A, descripcion: "a", monto: 1 }, { id: A, descripcion: "b", monto: 2 }])).toThrow("inválida");
    expect(() => validarLineasSoftware("nada")).toThrow("inválida");
  });
  it("una lista vacía es válida (se quitaron todos)", () => {
    expect(validarLineasSoftware([])).toEqual([]);
  });
});

describe("planSoftware", () => {
  const existentes = [{ id: A, descripcion: "Jira", monto: 100 }, { id: B, descripcion: "AWS", monto: 200 }];
  it("inserta las nuevas, actualiza las que siguen y archiva las que se quitaron", () => {
    const p = planSoftware(existentes, [{ id: B, descripcion: "AWS anual", monto: 250 }, { descripcion: "Figma", monto: 50 }]);
    expect(p.actualizar).toEqual([{ id: B, descripcion: "AWS anual", monto: 250, orden: 0 }]);
    expect(p.insertar).toEqual([{ descripcion: "Figma", monto: 50, orden: 1 }]);
    expect(p.archivar).toEqual([A]);
  });
  it("rechaza un id que no es del tablero", () => {
    expect(() => planSoftware([], [{ id: A, descripcion: "x", monto: 1 }])).toThrow("ya no existe");
  });
});

describe("totalSoftware", () => {
  it("suma en centavos exactos", () => {
    expect(totalSoftware([{ monto: 0.1 }, { monto: 0.2 }])).toBe(0.3);
    expect(totalSoftware([])).toBe(0);
  });
});
