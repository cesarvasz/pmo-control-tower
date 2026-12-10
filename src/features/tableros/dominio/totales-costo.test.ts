import { describe, expect, it } from "vitest";
import { totalesDeCosto } from "./totales-costo";

describe("totalesDeCosto", () => {
  const cron = new Map([
    ["a", { costoPlan: 150, costo: 160 }], // item con subelementos: ya es la suma de s1 y s2
    ["s1", { costoPlan: 100, costo: 100 }],
    ["s2", { costoPlan: 50, costo: 60 }],
    ["b", { costoPlan: 0.1, costo: 0.2 }],
    ["c", { costoPlan: null, costo: null }], // sin datos: no suma
  ]);
  const elementos = [
    { id: "a", parentId: null }, { id: "s1", parentId: "a" }, { id: "s2", parentId: "a" },
    { id: "b", parentId: null }, { id: "c", parentId: null },
  ];

  it("suma solo los items (sin contar dos veces los subelementos) y el software al plan Y al final", () => {
    const t = totalesDeCosto(elementos, cron, [{ monto: 1000 }, { monto: 0.2 }]);
    expect(t).toEqual({ planElementos: 150.1, finalElementos: 160.2, software: 1000.2, plan: 1150.3, final: 1160.4, sobrecosto: 10.1 });
  });
  it("sin software ni costos, todo en 0", () => {
    expect(totalesDeCosto([], new Map(), [])).toEqual({ planElementos: 0, finalElementos: 0, software: 0, plan: 0, final: 0, sobrecosto: 0 });
  });
  it("sin sobrecosto si el final no pasa del plan de los elementos", () => {
    expect(totalesDeCosto([{ id: "x", parentId: null }], new Map([["x", { costoPlan: 100, costo: 80 }]]), []).sobrecosto).toBe(0);
  });
});
