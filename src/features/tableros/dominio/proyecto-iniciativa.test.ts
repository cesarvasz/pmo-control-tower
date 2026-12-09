import { describe, expect, it } from "vitest";
import type { DefinicionTablero } from "./definicion";
import { definicionDeProyecto, numeroPM, siguienteCodigoPM } from "./proyecto-iniciativa";

describe("códigos PM", () => {
  it("lee el número de un código o de un nombre", () => {
    expect(numeroPM("PM-017")).toBe(17);
    expect(numeroPM("PM-017 Impala 2.0")).toBe(17);
    expect(numeroPM("PM 5")).toBe(5);
    expect(numeroPM("pm-022 Legacy - Prov")).toBe(22);
    expect(numeroPM("PML-2")).toBeNull();
    expect(numeroPM("Impala PM-017")).toBeNull();
    expect(numeroPM(null)).toBeNull();
  });

  it("el siguiente va después del mayor que ya existe, venga de donde venga", () => {
    expect(siguienteCodigoPM(["PM-001", "PM-023", null, "PM-022 Legacy"])).toBe("PM-024");
    expect(siguienteCodigoPM(["PM-023", "PM-030"])).toBe("PM-031"); // una iniciativa ya reservó PM-030
    expect(siguienteCodigoPM([])).toBe("PM-001");
    expect(siguienteCodigoPM(["PM-999"])).toBe("PM-1000"); // pasa de 3 dígitos sin romperse
  });
});

const base = (grupo: string): DefinicionTablero => ({
  version: 1,
  grupos: [{ clave: "g1", titulo: grupo, color: null, fase: null }],
  columnas: [
    { clave: "r", nivel: "item", titulo: "Responsable", tipo: "persona", rol: "responsable", config: {}, oculta: false, ancho: null },
    { clave: "rs", nivel: "sub", titulo: "Resp sub", tipo: "persona", rol: "responsable", config: {}, oculta: false, ancho: null },
  ],
  elementos: [
    { clave: "e1", grupo: "g1", padre: null, nombre: "Uno", valores: {} },
    { clave: "e2", grupo: "g1", padre: null, nombre: "Dos", valores: { r: ["p9"] } },
    { clave: "s1", grupo: null, padre: "e1", nombre: "Sub", valores: {} },
  ],
});

describe("definicionDeProyecto", () => {
  it("en una plantilla normal, los elementos sin Responsable toman al PM (los que ya tienen, no; los subelementos, no)", () => {
    const d = definicionDeProyecto(base("Launch"), ["p1"]);
    expect(d.elementos.find((e) => e.clave === "e1")!.valores.r).toEqual(["p1"]);
    expect(d.elementos.find((e) => e.clave === "e2")!.valores.r).toEqual(["p9"]);
    expect(d.elementos.find((e) => e.clave === "s1")!.valores).toEqual({});
  });

  it("en una plantilla Lite (V | Valuación) no toca nada: el PM sale de la iniciativa", () => {
    const original = base("L | Launch");
    expect(definicionDeProyecto(original, ["p1"])).toBe(original);
  });

  it("sin PM o sin columna de Responsable, queda igual", () => {
    const original = base("Launch");
    expect(definicionDeProyecto(original, [])).toBe(original);
    expect(definicionDeProyecto({ ...original, columnas: [] }, ["p1"]).elementos[0].valores).toEqual({});
  });
});
