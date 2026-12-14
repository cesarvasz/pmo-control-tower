import { describe, expect, it } from "vitest";
import type { DefinicionTablero } from "./definicion";
import { definicionDeProyecto, numeroPM, siguienteCodigoPM, validarCodigoPM } from "./proyecto-iniciativa";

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

  it("la serie de los proyectos de iniciativas es PM-27XX: arranca en PM-2701 y sigue al mayor usado", () => {
    expect(siguienteCodigoPM([])).toBe("PM-2701");
    // Los códigos de antes (PM-001…PM-027) no cuentan para la serie.
    expect(siguienteCodigoPM(["PM-001", "PM-023", null, "PM-027 Sponsor de prueba", "PM-1000"])).toBe("PM-2701");
    expect(siguienteCodigoPM(["PM-2701", "PM-023"])).toBe("PM-2702");
    expect(siguienteCodigoPM(["PM-2701 | Algo", "PM-2705"])).toBe("PM-2706"); // una iniciativa ya reservó PM-2705
    expect(siguienteCodigoPM(["PM-2799"])).toBe("PM-2800");
  });

  it("un código escrito a mano: formato PM- + 3 o 4 dígitos y que no esté en uso", () => {
    const usados = ["PM-2701", "PM-013 | TDP ADU", null];
    expect(validarCodigoPM(" pm-2705 ", usados)).toEqual({ ok: true, codigo: "PM-2705" });
    expect(validarCodigoPM("PM-028", usados)).toEqual({ ok: true, codigo: "PM-028" });
    expect(validarCodigoPM("PM-2701", usados)).toEqual({ ok: false, error: "El código PM-2701 ya está en uso" });
    expect(validarCodigoPM("PM-013", usados)).toMatchObject({ ok: false }); // aunque el usado venga dentro de un nombre
    expect(validarCodigoPM("PM-0013", usados)).toMatchObject({ ok: false }); // el mismo número con otro relleno de ceros
    for (const malo of ["", "2705", "PM-12", "PM-27055", "PM-27A5", "PML-2705", 5, null]) expect(validarCodigoPM(malo, usados)).toMatchObject({ ok: false });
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
