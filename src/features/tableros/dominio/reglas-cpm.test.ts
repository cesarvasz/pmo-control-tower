import { describe, expect, it } from "vitest";
import { avisoCpm, cambiosCpmCalculado, cpmCalculado, errorCpm, esHito, fueraDelMarco, marcoCpm, rangoQueCubre, valorEsHito } from "./reglas-cpm";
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

describe("CPM de un subelemento: va libre (2026-12-30, ya no tiene que quedar dentro del de su entregable)", () => {
  it("se guarda aunque se salga del CPM que hoy tiene el entregable, o el entregable no tenga", () => {
    expect(errorCpm(columnas, sub, planSub, r("2027-01-03", "2027-01-20"), { padre })).toBeNull();
    expect(errorCpm(columnas, sub, planSub, r("2027-01-05", "2027-01-09"), { padre: el("e", {}) })).toBeNull();
    expect(errorCpm(columnas, sub, planSub, null, {})).toBeNull();
  });
  it("un subelemento Hito sigue siendo de un solo día", () => {
    const hito = el("h", { ts: ["2"] }, "e");
    expect(errorCpm(columnas, hito, planSub, r("2027-01-05", "2027-01-06"), {})).toMatch(/Hito: su CPM es de un solo día/);
  });
});

describe("CPM calculado de un elemento con subelementos", () => {
  const subs = [sub, el("s2", { ps: r("2027-01-11", "2027-01-14") }, "e"), el("s3", {}, "e")];
  it("del primer inicio al último fin de los CPM de sus subelementos", () => {
    expect(rangoQueCubre([r("2027-01-05", "2027-01-08"), null, r("2027-01-11", "2027-01-14")])).toEqual(r("2027-01-05", "2027-01-14"));
    expect(rangoQueCubre([null])).toBeNull();
    expect(cpmCalculado(columnas, padre, subs)).toEqual(r("2027-01-05", "2027-01-14"));
  });
  it("no se calcula: subelemento, sin subelementos, ninguno con CPM o sin columna de CPM en un nivel", () => {
    expect(cpmCalculado(columnas, sub, subs)).toBeUndefined();
    expect(cpmCalculado(columnas, padre, [])).toBeUndefined();
    expect(cpmCalculado(columnas, padre, undefined)).toBeUndefined();
    expect(cpmCalculado(columnas, padre, [el("s3", {}, "e")])).toBeUndefined();
    expect(cpmCalculado(columnas.filter((c) => c !== planSub), padre, subs)).toBeUndefined();
  });
  it("no se edita a mano mientras se calcula; sin subelementos con CPM, sí", () => {
    expect(errorCpm(columnas, padre, planItem, r("2027-01-01", "2027-01-31"), { subs })).toMatch(/se calcula de sus subelementos/);
    expect(errorCpm(columnas, padre, planItem, null, { subs })).toMatch(/se calcula de sus subelementos/);
    expect(errorCpm(columnas, padre, planItem, r("2027-02-01", "2027-02-02"), { subs: [el("s3", {}, "e")] })).toBeNull();
    expect(errorCpm(columnas, padre, planItem, r("2027-02-01", "2027-02-02"), { subs: [] })).toBeNull();
    // Escribir lo que ya tiene no cambia nada: no se rechaza.
    expect(errorCpm(columnas, padre, planItem, padre.valores.pi, { subs })).toBeNull();
  });
  it("no se marca Hito un elemento cuyo CPM calculado dura varios días", () => {
    expect(errorCpm(columnas, el("e", {}), tipoItem, ["1"], { subs })).toMatch(/déjalo en un solo día antes de marcarlo Hito/);
  });
});

describe("cambiosCpmCalculado (lo que el servidor vuelve a escribir)", () => {
  const s2 = el("s2", { ps: r("2027-01-11", "2027-01-14") }, "e");
  it("solo los elementos con subelementos con CPM cuyo CPM guardado no coincide", () => {
    const sinSubs = el("x", { pi: r("2027-03-01", "2027-03-05") });
    const alDia = el("y", { pi: r("2027-01-05", "2027-01-08") });
    const subY = el("sy", { ps: r("2027-01-05", "2027-01-08") }, "y");
    const sinCpmEnSubs = el("z", { pi: r("2027-04-01", "2027-04-02") });
    const subZ = el("sz", {}, "z");
    expect(cambiosCpmCalculado(columnas, [padre, sub, s2, sinSubs, alDia, subY, sinCpmEnSubs, subZ])).toEqual([
      { elementoId: "e", columnaId: "pi", antes: r("2027-01-04", "2027-01-15"), valor: r("2027-01-05", "2027-01-14") },
    ]);
  });
  it("un elemento sin CPM toma el de sus subelementos; `soloPadres` limita a esos", () => {
    const vacio = el("v", {});
    const subV = el("sv", { ps: r("2027-02-01", "2027-02-03") }, "v");
    expect(cambiosCpmCalculado(columnas, [vacio, subV])).toEqual([{ elementoId: "v", columnaId: "pi", antes: null, valor: r("2027-02-01", "2027-02-03") }]);
    expect(cambiosCpmCalculado(columnas, [padre, sub, s2, vacio, subV], new Set(["v"])).map((c) => c.elementoId)).toEqual(["v"]);
  });
  it("sin columna de CPM en los elementos, nada", () => {
    expect(cambiosCpmCalculado(columnas.filter((c) => c !== planItem), [padre, sub])).toEqual([]);
  });
});

describe("marco y aviso (lo que ve la celda)", () => {
  it("el marco dice si es Hito y si el CPM se calcula", () => {
    expect(marcoCpm(columnas, sub, { padre })).toEqual({ unDia: false, calculado: null });
    expect(marcoCpm(columnas, padre, { subs: [sub] })).toEqual({ unDia: false, calculado: sub.valores.ps });
    expect(marcoCpm(columnas, el("h", { ti: ["1"] }), {})).toEqual({ unDia: true, calculado: null });
  });
  it("sin nombre, el aviso habla de «este CPM»", () => {
    expect(fueraDelMarco(r("2027-01-01", "2027-01-02"), marcoCpm(columnas, padre, { subs: [sub] }))).toMatch(/^Este CPM se calcula/);
  });
  it("marca un Hito de varios días (también si su CPM es el calculado)", () => {
    expect(avisoCpm(columnas, sub, { padre })).toBeNull();
    expect(avisoCpm(columnas, el("h", { ts: ["2"], ps: r("2027-01-05", "2027-01-06") }, "e"), {})).toMatch(/Es un Hito/);
    expect(avisoCpm(columnas, el("h", { ti: ["1"] }), { subs: [sub] })).toMatch(/Es un Hito/);
    expect(avisoCpm(columnas, padre, { subs: [sub] })).toBeNull();
  });
});
