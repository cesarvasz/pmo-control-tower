import { describe, expect, it } from "vitest";
import type { DefinicionTablero } from "./definicion";
import {
  agregarGrupo, claveNueva, columnasQueDependen, definicionAColumnas, editarGrupo, elementosDeGrupo, errorEstructura, guardarColumnaDef,
  moverColumnaDef, moverGrupo, podarDefinicion, quitarColumnaDef, quitarGrupo,
} from "./estructura-plantilla";

const base = (): DefinicionTablero => ({
  version: 1,
  grupos: [
    { clave: "g1", titulo: "Valuación", color: null, fase: "V" },
    { clave: "g2", titulo: "Launch", color: "#ff0000", fase: "L" },
  ],
  columnas: [
    { clave: "c1", nivel: "item", titulo: "Notas", tipo: "texto", rol: null, config: {}, oculta: false, ancho: null },
    { clave: "c2", nivel: "item", titulo: "Costo", tipo: "numero", rol: "costo", config: {}, oculta: false, ancho: null },
    { clave: "c3", nivel: "item", titulo: "Doble", tipo: "formula", rol: null, config: { expresion: "{c2}*2" }, oculta: false, ancho: null },
    { clave: "s1", nivel: "sub", titulo: "Detalle", tipo: "texto", rol: null, config: {}, oculta: false, ancho: null },
  ],
  elementos: [
    { clave: "e1", grupo: "g1", padre: null, nombre: "Uno", valores: { c1: "hola", c2: 5 } },
    { clave: "e2", grupo: "g2", padre: null, nombre: "Dos", valores: { c1: "adiós" } },
    { clave: "e1s", grupo: null, padre: "e1", nombre: "Sub", valores: { s1: "x", c1: "no va" } },
  ],
});

describe("grupos", () => {
  it("agrega con clave nueva, edita y mueve", () => {
    const d = agregarGrupo(base(), "Operación");
    expect(d.grupos.map((g) => g.titulo)).toEqual(["Valuación", "Launch", "Operación"]);
    expect(new Set(d.grupos.map((g) => g.clave)).size).toBe(3);
    expect(editarGrupo(d, "g1", { titulo: "V", fase: null }).grupos[0]).toMatchObject({ titulo: "V", fase: null });
    expect(moverGrupo(d, "g2", -1).grupos.map((g) => g.clave)[0]).toBe("g2");
    expect(moverGrupo(d, "g1", -1)).toEqual(d); // ya está arriba
  });

  it("quitar un grupo quita sus elementos y los subelementos de ellos", () => {
    expect(elementosDeGrupo(base(), "g1")).toEqual({ elementos: 1, subelementos: 1 });
    const d = quitarGrupo(base(), "g1");
    expect(d.grupos.map((g) => g.clave)).toEqual(["g2"]);
    expect(d.elementos.map((e) => e.clave)).toEqual(["e2"]);
  });

  it("no deja una plantilla sin grupos", () => {
    expect(() => quitarGrupo(quitarGrupo(base(), "g1"), "g2")).toThrow(/al menos un grupo/);
  });
});

describe("columnas", () => {
  it("una nueva de item queda antes de las de subelementos", () => {
    const d = guardarColumnaDef(base(), null, { titulo: "Nueva", tipo: "texto", rol: null, config: {}, nivel: "item", oculta: false });
    expect(d.columnas.map((c) => c.titulo)).toEqual(["Notas", "Costo", "Doble", "Nueva", "Detalle"]);
    expect(new Set(d.columnas.map((c) => c.clave)).size).toBe(5);
    const sub = guardarColumnaDef(base(), null, { titulo: "Sub2", tipo: "texto", rol: null, config: {}, nivel: "sub", oculta: false });
    expect(sub.columnas.at(-1)).toMatchObject({ titulo: "Sub2", nivel: "sub" });
  });

  it("cambiar una existente conserva su tipo, nivel y clave", () => {
    const d = guardarColumnaDef(base(), "c1", { titulo: "Comentarios", tipo: "numero", rol: null, config: {}, nivel: "sub", oculta: true });
    expect(d.columnas[0]).toMatchObject({ clave: "c1", titulo: "Comentarios", tipo: "texto", nivel: "item", oculta: true });
  });

  it("mueve dentro de su nivel", () => {
    expect(moverColumnaDef(base(), "c2", -1).columnas.map((c) => c.clave)).toEqual(["c2", "c1", "c3", "s1"]);
    expect(moverColumnaDef(base(), "c3", 1).columnas.map((c) => c.clave)).toEqual(["c1", "c2", "c3", "s1"]); // la última de item no pasa a las de sub
    expect(moverColumnaDef(base(), "s1", -1).columnas.map((c) => c.clave)).toEqual(["c1", "c2", "c3", "s1"]);
  });

  it("quitar una columna quita sus valores; si otra la usa, no se puede", () => {
    expect(columnasQueDependen(base(), "c2").map((c) => c.clave)).toEqual(["c3"]);
    expect(() => quitarColumnaDef(base(), "c2")).toThrow(/«Doble»/);
    const d = quitarColumnaDef(base(), "c1");
    expect(d.columnas.map((c) => c.clave)).toEqual(["c2", "c3", "s1"]);
    expect(d.elementos.every((e) => !("c1" in e.valores))).toBe(true);
    expect(d.elementos[0].valores).toEqual({ c2: 5 });
  });

  it("las columnas pasan al editor con id = clave y orden por nivel", () => {
    const cols = definicionAColumnas(base());
    expect(cols.map((c) => [c.id, c.nivel, c.orden])).toEqual([["c1", "item", 0], ["c2", "item", 1], ["c3", "item", 2], ["s1", "sub", 0]]);
  });
});

describe("coherencia", () => {
  it("poda valores de otro nivel y elementos sin grupo o sin padre", () => {
    const d = podarDefinicion({ ...base(), elementos: [...base().elementos, { clave: "x", grupo: "zz", padre: null, nombre: "Huérfano", valores: {} }, { clave: "xs", grupo: null, padre: "x", nombre: "Sub huérfano", valores: {} }] });
    expect(d.elementos.map((e) => e.clave)).toEqual(["e1", "e2", "e1s"]);
    expect(d.elementos.find((e) => e.clave === "e1s")!.valores).toEqual({ s1: "x" }); // c1 es de item
  });

  it("errorEstructura: ok, rol repetido, título vacío", () => {
    expect(errorEstructura(base())).toBeNull();
    const repetido = guardarColumnaDef(base(), null, { titulo: "Otro costo", tipo: "numero", rol: "costo", config: {}, nivel: "item", oculta: false });
    expect(errorEstructura(repetido)).toMatch(/rol «Costo»/);
    expect(errorEstructura(editarGrupo(base(), "g1", { titulo: "  " }))).toMatch(/grupos necesitan un título/);
    expect(errorEstructura({ ...base(), grupos: [] })).toMatch(/al menos un grupo/);
  });

  it("claveNueva no repite", () => {
    expect(claveNueva("g", ["g1", "g2"])).toBe("g3");
    expect(claveNueva("g", ["g2"])).toBe("g3"); // g2 ya está usada
    expect(claveNueva("g", [])).toBe("g1");
  });
});
