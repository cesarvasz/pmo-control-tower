import { describe, expect, it } from "vitest";
import { costoPorHoras } from "./costo-horas";

describe("costoPorHoras", () => {
  it("horas × costo por hora del responsable", () => {
    expect(costoPorHoras(10, [25])).toBe(250);
    expect(costoPorHoras(7.5, [12.5])).toBe(93.75);
    expect(costoPorHoras(0, [25])).toBe(0);
  });
  it("con varios responsables (principal y secundarios) cada uno suma su costo por hora", () => {
    expect(costoPorHoras(10, [20, 30])).toBe(500);
  });
  it("redondea a 2 decimales", () => {
    expect(costoPorHoras(1, [10, 10, 10.01])).toBe(30.01);
    expect(costoPorHoras(3, [3.333])).toBe(10);
  });
  it("sin horas, sin responsable o con un rol sin costo queda vacío", () => {
    expect(costoPorHoras(null, [25])).toBeNull();
    expect(costoPorHoras(undefined, [25])).toBeNull();
    expect(costoPorHoras("10", [25])).toBeNull();
    expect(costoPorHoras(-1, [25])).toBeNull();
    expect(costoPorHoras(10, [])).toBeNull();
    expect(costoPorHoras(10, [25, null])).toBeNull();
    expect(costoPorHoras(10, [undefined])).toBeNull();
  });
});

import { calcularTablero, valorDeCelda } from "./calculos";
import type { Columna, Elemento } from "./tablero";

describe("calcularTablero · columna Costo por horas", () => {
  const col = (id: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string | null = null): Columna =>
    ({ id, tableroId: "t", nivel, titulo, tipo, rol, config: {}, orden: 0, ancho: null, oculta: false, mondayColumnId: null } as unknown as Columna);
  const el = (id: string, parentId: string | null, valores: Record<string, unknown>): Elemento =>
    ({ id, tableroId: "t", grupoId: parentId ? null : "g", parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId: null } as unknown as Elemento);
  const columnas = [
    col("r", "item", "Responsable", "persona", "responsable"), col("h", "item", "Horas", "numero", "esfuerzo_real"), col("c", "item", "Costo", "costo_horas", "costo"),
    col("sr", "sub", "Responsable", "persona", "responsable"), col("sh", "sub", "Horas", "numero", "esfuerzo_real"), col("sc", "sub", "Costo", "costo_horas", "costo"),
  ];
  const personas = new Map([
    ["ana", { nombre: "Ana", costoHora: 20 }], ["beto", { nombre: "Beto", costoHora: 30 }], ["sin", { nombre: "Sin costo", costoHora: null }],
  ]);

  it("horas × costo por hora del rol del responsable, en elementos y subelementos", () => {
    const elementos = [el("a", null, { r: ["ana"], h: 10 }), el("s", "a", { sr: ["beto"], sh: 2 })];
    const c = calcularTablero({ columnas, elementos }, { personas });
    // «a» tiene un subelemento: sus horas son las del subelemento (2), no las 10 que tenía.
    expect(c.valores.get("a")?.c).toBe(40);
    expect(c.valores.get("s")?.sc).toBe(60);
  });
  it("varios responsables: suman; uno sin costo, sin horas o sin responsable: vacío", () => {
    const elementos = [
      el("dos", null, { r: ["ana", "beto"], h: 10 }), el("falta", null, { r: ["ana", "sin"], h: 10 }),
      el("sinHoras", null, { r: ["ana"] }), el("sinResp", null, { h: 5 }),
    ];
    const c = calcularTablero({ columnas, elementos }, { personas });
    expect(c.valores.get("dos")?.c).toBe(500);
    expect(c.valores.get("falta")?.c).toBeNull();
    expect(c.valores.get("sinHoras")?.c).toBeNull();
    expect(c.valores.get("sinResp")?.c).toBeNull();
  });
  it("sin columna de horas o de responsable queda vacío", () => {
    const solo = [col("c", "item", "Costo", "costo_horas", "costo")];
    expect(calcularTablero({ columnas: solo, elementos: [el("a", null, {})] }, { personas }).valores.get("a")?.c).toBeNull();
  });
});

describe("calcularTablero · Horas de un item = suma de las de sus subelementos", () => {
  const col = (id: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string | null = null, mondayColumnId: string | null = null): Columna =>
    ({ id, tableroId: "t", nivel, titulo, tipo, rol, config: {}, orden: 0, ancho: null, oculta: false, mondayColumnId } as unknown as Columna);
  const el = (id: string, parentId: string | null, valores: Record<string, unknown>): Elemento =>
    ({ id, tableroId: "t", grupoId: parentId ? null : "g", parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId: null } as unknown as Elemento);
  const columnas = [
    col("r", "item", "Responsable", "persona", "responsable"), col("h", "item", "Horas", "numero", "esfuerzo_real"), col("c", "item", "Costo", "costo_horas", "costo"),
    col("sh", "sub", "Horas", "numero", "esfuerzo_real"),
  ];
  const personas = new Map([["ana", { nombre: "Ana", costoHora: 20 }]]);

  it("el item muestra la suma (aunque tenga un valor propio guardado), es derivada y el costo usa esa suma", () => {
    const elementos = [el("a", null, { r: ["ana"], h: 99 }), el("s1", "a", { sh: 3 }), el("s2", "a", { sh: 4.5 }), el("s3", "a", {})];
    const c = calcularTablero({ columnas, elementos }, { personas });
    expect(valorDeCelda(c, elementos[0], columnas[1])).toBe(7.5);
    expect(c.derivadas.has("a:h")).toBe(true);
    expect(c.derivadas.has("s1:sh")).toBe(false);
    expect(valorDeCelda(c, elementos[1], columnas[3])).toBe(3);
    expect(c.valores.get("a")?.c).toBe(150);
  });
  it("con subelementos sin horas queda vacía; un item sin subelementos conserva su valor propio", () => {
    const elementos = [el("a", null, { r: ["ana"], h: 99 }), el("s1", "a", {}), el("b", null, { r: ["ana"], h: 10 })];
    const c = calcularTablero({ columnas, elementos }, { personas });
    expect(valorDeCelda(c, elementos[0], columnas[1])).toBeNull();
    expect(c.valores.get("a")?.c).toBeNull();
    expect(valorDeCelda(c, elementos[2], columnas[1])).toBe(10);
    expect(c.derivadas.has("b:h")).toBe(false);
    expect(c.valores.get("b")?.c).toBe(200);
  });
  it("las Horas plan (rol esfuerzo_plan) de un item también son la suma de las de sus subelementos", () => {
    const cols = [col("hp", "item", "Horas plan", "numero", "esfuerzo_plan"), col("shp", "sub", "Horas plan", "numero", "esfuerzo_plan")];
    const elementos = [el("a", null, { hp: 99 }), el("s1", "a", { shp: 8 }), el("s2", "a", { shp: 2 }), el("b", null, { hp: 5 })];
    const c = calcularTablero({ columnas: cols, elementos }, { personas });
    expect(valorDeCelda(c, elementos[0], cols[0])).toBe(10);
    expect(c.derivadas.has("a:hp")).toBe(true);
    expect(valorDeCelda(c, elementos[3], cols[0])).toBe(5);
    expect(c.derivadas.has("b:hp")).toBe(false);
  });
  it("no toca las columnas importadas de Monday ni cuando los subelementos no tienen columna de Horas", () => {
    const deMonday = [col("h", "item", "Effort Spent", "numero", "esfuerzo_real", "numbers1"), col("sh", "sub", "Effort Spent", "numero", "esfuerzo_real")];
    const elementos = [el("a", null, { h: 8 }), el("s1", "a", { sh: 3 })];
    const c = calcularTablero({ columnas: deMonday, elementos }, { personas });
    expect(valorDeCelda(c, elementos[0], deMonday[0])).toBe(8);
    const sinColSub = calcularTablero({ columnas: columnas.slice(0, 3), elementos }, { personas });
    expect(valorDeCelda(sinColSub, elementos[0], columnas[1])).toBe(8);
  });
});
