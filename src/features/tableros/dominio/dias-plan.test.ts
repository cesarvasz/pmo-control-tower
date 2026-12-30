import { describe, expect, it } from "vitest";
import { calcularTablero, type PersonaCalc } from "./calculos";
import type { Columna, Elemento } from "./tablero";

const col = (id: string, nivel: "item" | "sub", titulo: string, tipo: string, rol: string | null = null): Columna =>
  ({ id, tableroId: "t", nivel, titulo, tipo, rol, config: {}, orden: 0, ancho: null, oculta: false, mondayColumnId: null } as unknown as Columna);
const el = (id: string, parentId: string | null, valores: Record<string, unknown>): Elemento =>
  ({ id, tableroId: "t", grupoId: parentId ? null : "g", parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId: null } as unknown as Elemento);

const columnas = [
  col("r", "item", "Responsible", "persona", "responsable"), col("p", "item", "CPM", "timeline", "plan"), col("hd", "item", "Hrs. Day", "numero", "horas_dia"),
  col("d", "item", "Days", "numero", "dias_plan"), { ...col("cp", "item", "Plan Cost", "costo_cpm", "costo_plan"), config: { modo: "plan" } } as Columna,
];
const personas: Map<string, PersonaCalc> = new Map([
  ["ana", { nombre: "Ana", costoHora: 10 }], ["beto", { nombre: "Beto", costoHora: 20 }], ["sin", { nombre: "Sin costo", costoHora: null }],
] as never);

describe("columna «Days» (días hábiles del CPM, 2026-12-21)", () => {
  const cols = [...columnas, col("ps", "sub", "CPM", "timeline", "plan"), col("ds", "sub", "Days", "numero", "dias_plan")];

  it("un item sin subelementos muestra los días hábiles de SU CPM, no un número capturado", () => {
    // lun 2026-01-05 → lun 12 = 6 días hábiles (no cuenta el fin de semana; inicio y fin incluidos)
    const c = calcularTablero({ columnas, elementos: [el("a", null, { p: { desde: "2026-01-05", hasta: "2026-01-12" }, d: 99 })] }, { personas });
    expect(c.valores.get("a")?.d).toBe(6);
    expect(c.derivadas.has("a:d")).toBe(true); // no se edita a mano
  });

  it("un item con subelementos y cada subelemento: los días de su propio CPM (el del item, calculado de sus subelementos)", () => {
    const elementos = [
      el("padre", null, { p: { desde: "2026-01-05", hasta: "2026-01-16" } }), // lo guardado: desde el 2026-12-30 manda el de los subelementos
      el("hijo", "padre", { ps: { desde: "2026-01-07", hasta: "2026-01-07" }, ds: 40 }),
      el("hija", "padre", { ps: { desde: "2026-01-08", hasta: "2026-01-13" } }),
    ];
    const c = calcularTablero({ columnas: cols, elementos }, { personas });
    expect(c.valores.get("padre")?.p).toEqual({ desde: "2026-01-07", hasta: "2026-01-13" });
    expect(c.valores.get("padre")?.d).toBe(5); // mié 7 → mar 13: 5 días hábiles
    expect(c.valores.get("hijo")?.ds).toBe(1); // empieza y termina el mismo día = 1
    expect(c.derivadas.has("hijo:ds")).toBe(true);
  });

  it("sin CPM, Days queda vacío (aunque se hubiera capturado un número) y no hay aviso", () => {
    const c = calcularTablero({ columnas: cols, elementos: [el("solo", null, { d: 4 }), el("padre", null, {}), el("hijo", "padre", { ds: 2 })] }, { personas });
    expect(c.valores.get("solo")?.d).toBeNull();
    expect(c.valores.get("hijo")?.ds).toBeNull();
    for (const id of ["solo", "padre", "hijo"]) expect(c.alertas.get(id)?.some((a) => a.includes("Days")) ?? false).toBe(false);
  });

  it("los asuetos no cuentan como días de la tarea", () => {
    // 2026-04-01 (mié) → 2026-04-03 (vie): jueves y viernes santo son asuetos → 1 día hábil
    const c = calcularTablero({ columnas, elementos: [el("a", null, { p: { desde: "2026-04-01", hasta: "2026-04-03" } })] }, { personas });
    expect(c.valores.get("a")?.d).toBe(1);
  });
});

describe("costo con responsable principal y secundarios", () => {
  const plan = { desde: "2026-01-05", hasta: "2026-01-09" };
  it("cada persona (principal y secundarias) suma su costo por hora", () => {
    const elementos = [
      el("solo", null, { r: ["ana"], p: plan, hd: 2 }),
      el("dos", null, { r: ["ana", "beto"], p: plan, hd: 2 }),
      el("sinCosto", null, { r: ["ana", "sin"], p: plan, hd: 2 }),
    ];
    const c = calcularTablero({ columnas, elementos }, { personas });
    expect(c.valores.get("solo")?.cp).toBe(100); // 2 h × 5 días × $10
    expect(c.valores.get("dos")?.cp).toBe(300); // 10 h × ($10 + $20)
    expect(c.valores.get("sinCosto")?.cp).toBeNull(); // un secundario sin costo por hora: vacío, no se inventa
  });
});
