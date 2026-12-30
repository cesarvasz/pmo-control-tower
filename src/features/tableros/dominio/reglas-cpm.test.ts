import { describe, expect, it } from "vitest";
import { avisoCpm, errorCpm, esHito, fueraDelMarco, marcoCpm, rangoQueCubre, valorEsHito } from "./reglas-cpm";
import type { Columna, Elemento } from "./tablero";

const col = (id: string, nivel: "item" | "sub", tipo: string, rol: string | null, config: unknown = {}): Columna =>
  ({ id, nivel, titulo: id, tipo, rol, config, orden: 0, ancho: null, oculta: false } as Columna);
// La columna Tipo como en las plantillas de la app: una lista que guarda ["1"].
const tipoItem = col("ti", "item", "dropdown", "tipo_elemento", { multiple: false, opciones: [{ id: "1", texto: "HITO" }, { id: "2", texto: "ENTREGABLE" }, { id: "3", texto: "STEP" }] });
const tipoSub = col("ts", "sub", "dropdown", "tipo_elemento", { multiple: false, opciones: [{ id: "1", texto: "Actividad" }, { id: "2", texto: "Hito" }] });
const planItem = col("pi", "item", "timeline", "plan");
const planSub = col("ps", "sub", "timeline", "plan");
const columnas = [tipoItem, tipoSub, planItem, planSub];

const el = (id: string, valores: Record<string, unknown>, parentId: string | null = null): Elemento =>
  ({ id, grupoId: parentId ? null : "g", parentId, nombre: id.toUpperCase(), orden: 0, valores, responsables: [], mondayItemId: null, actualizadoAt: "" });
const r = (desde: string, hasta: string) => ({ desde, hasta });

const padre = el("e", { pi: r("2027-01-04", "2027-01-15") });
const sub = el("s", { ps: r("2027-01-05", "2027-01-08") }, "e");

describe("Hito", () => {
  it("se reconoce por el texto de la opción, sin importar mayúsculas (lista o status)", () => {
    expect(valorEsHito(tipoItem, ["1"])).toBe(true);
    expect(valorEsHito(tipoItem, ["2"])).toBe(false);
    expect(valorEsHito(tipoSub, ["2"])).toBe(true);
    expect(valorEsHito(col("x", "item", "status", "tipo_elemento", { etiquetas: [{ id: "7", texto: "Hito" }] }), "7")).toBe(true);
    expect(valorEsHito(col("x", "item", "dropdown", null, tipoItem.config), ["1"])).toBe(false); // sin el rol, no es la columna Tipo
    expect(esHito(columnas, el("h", { ti: ["1"] }))).toBe(true);
    expect(esHito(columnas, el("h", { ts: ["2"] }, "e"))).toBe(true);
  });

  it("su CPM es de un solo día", () => {
    const hito = el("h", { ti: ["1"] });
    expect(errorCpm(columnas, hito, planItem, r("2027-01-04", "2027-01-04"), {})).toBeNull();
    expect(errorCpm(columnas, hito, planItem, r("2027-01-04", "2027-01-05"), {})).toMatch(/Hito: su CPM es de un solo día/);
  });

  it("no se marca Hito algo con un CPM de varios días; con uno de un día, sí", () => {
    expect(errorCpm(columnas, el("a", { pi: r("2027-01-04", "2027-01-06") }), tipoItem, ["1"], {})).toMatch(/déjalo en un solo día antes de marcarlo Hito/);
    expect(errorCpm(columnas, el("a", { pi: r("2027-01-04", "2027-01-04") }), tipoItem, ["1"], {})).toBeNull();
    expect(errorCpm(columnas, el("a", {}), tipoItem, ["1"], {})).toBeNull();
    // Cambiar a otro Tipo, o dejarlo en Hito, no se revisa.
    expect(errorCpm(columnas, el("a", { pi: r("2027-01-04", "2027-01-06") }), tipoItem, ["2"], {})).toBeNull();
    expect(errorCpm(columnas, el("a", { ti: ["1"], pi: r("2027-01-04", "2027-01-06") }), tipoItem, ["1"], {})).toBeNull();
  });
});

describe("CPM de un subelemento dentro del de su entregable", () => {
  it("dentro, en la orilla o igual: se guarda", () => {
    expect(errorCpm(columnas, sub, planSub, r("2027-01-04", "2027-01-15"), { padre })).toBeNull();
    expect(errorCpm(columnas, sub, planSub, r("2027-01-10", "2027-01-12"), { padre })).toBeNull();
  });
  it("se sale por cualquier lado: se rechaza con las fechas del entregable", () => {
    expect(errorCpm(columnas, sub, planSub, r("2027-01-03", "2027-01-08"), { padre })).toMatch(/se sale del de su entregable/);
    expect(errorCpm(columnas, sub, planSub, r("2027-01-05", "2027-01-16"), { padre })).toMatch(/se sale del de su entregable/);
  });
  it("si el entregable no tiene CPM, primero se le pone a él", () => {
    expect(errorCpm(columnas, sub, planSub, r("2027-01-05", "2027-01-09"), { padre: el("e", {}) })).toMatch(/Ponle primero el CPM a «E»/);
  });
  it("vaciarlo siempre se puede", () => {
    expect(errorCpm(columnas, sub, planSub, null, { padre })).toBeNull();
  });
  it("si no cambia nada no se rechaza, aunque ya estuviera fuera", () => {
    const fuera = el("s", { ps: r("2027-01-01", "2027-01-08") }, "e");
    expect(errorCpm(columnas, fuera, planSub, r("2027-01-01", "2027-01-08"), { padre })).toBeNull();
  });
});

describe("CPM de un entregable que cubre a sus subelementos", () => {
  const subs = [sub, el("s2", { ps: r("2027-01-11", "2027-01-14") }, "e"), el("s3", {}, "e")];
  it("cubrir del primer inicio al último fin de los subelementos", () => {
    expect(rangoQueCubre([r("2027-01-05", "2027-01-08"), null, r("2027-01-11", "2027-01-14")])).toEqual(r("2027-01-05", "2027-01-14"));
    expect(rangoQueCubre([null])).toBeNull();
    expect(errorCpm(columnas, padre, planItem, r("2027-01-05", "2027-01-14"), { subs })).toBeNull();
    expect(errorCpm(columnas, padre, planItem, r("2027-01-01", "2027-01-31"), { subs })).toBeNull();
  });
  it("achicarlo dejando alguno afuera: se rechaza", () => {
    expect(errorCpm(columnas, padre, planItem, r("2027-01-06", "2027-01-14"), { subs })).toMatch(/debe cubrir el de sus subelementos/);
    expect(errorCpm(columnas, padre, planItem, r("2027-01-05", "2027-01-13"), { subs })).toMatch(/debe cubrir el de sus subelementos/);
  });
  it("no se vacía mientras sus subelementos tengan CPM", () => {
    expect(errorCpm(columnas, padre, planItem, null, { subs })).toMatch(/no puede quedar sin CPM/);
    expect(errorCpm(columnas, padre, planItem, null, { subs: [el("s3", {}, "e")] })).toBeNull();
  });
  it("sin subelementos (o sin columna de CPM en ellos) va libre", () => {
    expect(errorCpm(columnas, padre, planItem, r("2027-02-01", "2027-02-02"), { subs: [] })).toBeNull();
    expect(errorCpm(columnas.filter((c) => c !== planSub), padre, planItem, r("2027-02-01", "2027-02-02"), { subs })).toBeNull();
  });
});

describe("marco y aviso (lo que ve la celda)", () => {
  it("el marco de un subelemento es el CPM de su entregable; el de un entregable, lo que cubren sus subelementos", () => {
    expect(marcoCpm(columnas, sub, { padre })).toEqual({ dentroDe: padre.valores.pi, faltaPadre: null, cubrir: null, unDia: false });
    expect(marcoCpm(columnas, sub, { padre: el("e", {}) }).faltaPadre).toBe("E");
    expect(marcoCpm(columnas, padre, { subs: [sub] }).cubrir).toEqual(sub.valores.ps);
  });
  it("sin nombre, el aviso habla de «este CPM»", () => {
    expect(fueraDelMarco(r("2027-01-01", "2027-01-02"), marcoCpm(columnas, sub, { padre }))).toMatch(/^Este CPM/);
  });
  it("marca lo que ya estaba mal", () => {
    expect(avisoCpm(columnas, sub, { padre })).toBeNull();
    expect(avisoCpm(columnas, el("s", { ps: r("2027-01-01", "2027-01-08") }, "e"), { padre })).toMatch(/Se sale del CPM de su entregable/);
    expect(avisoCpm(columnas, el("s", { ps: r("2027-01-05", "2027-01-08") }, "e"), { padre: el("e", {}) })).toMatch(/no tiene CPM/);
    expect(avisoCpm(columnas, el("h", { ts: ["2"], ps: r("2027-01-05", "2027-01-06") }, "e"), { padre })).toMatch(/Es un Hito/);
    // El entregable dice cuántos se salen (se ve aunque los subelementos estén cerrados).
    expect(avisoCpm(columnas, padre, { subs: [sub, el("s2", { ps: r("2027-01-14", "2027-01-20") }, "e")] })).toMatch(/^1 subelemento se sale de este CPM/);
    expect(avisoCpm(columnas, el("e", {}), { subs: [sub] })).toMatch(/No tiene CPM y sus subelementos sí/);
    expect(avisoCpm(columnas, padre, { subs: [sub] })).toBeNull();
  });
});
