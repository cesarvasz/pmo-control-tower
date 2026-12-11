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

describe("columna «Days» (número que se captura)", () => {
  it("un item CON subelementos muestra los días hábiles de su CPM (no es un dato propio)", () => {
    // lun 2026-01-05 → lun 12 = 6 días hábiles (no cuenta el fin de semana)
    const elementos = [el("padre", null, { p: { desde: "2026-01-05", hasta: "2026-01-12" }, d: 99 }), el("hijo", "padre", {})];
    const cols = [...columnas, col("ps", "sub", "CPM", "timeline", "plan"), col("ds", "sub", "Días", "numero", "dias_plan")];
    const c = calcularTablero({ columnas: cols, elementos }, { personas });
    expect(c.valores.get("padre")?.d).toBe(6);
    expect(c.derivadas.has("padre:d")).toBe(true);
  });

  it("un item sin subelementos conserva el número que se capturó", () => {
    const c = calcularTablero({ columnas, elementos: [el("a", null, { d: 4 })] }, { personas });
    expect(c.derivadas.has("a:d")).toBe(false);
  });

  it("sin Days, una hoja avisa — solo si el proyecto tiene fecha de inicio", () => {
    const cols = [...columnas, col("ps", "sub", "CPM", "timeline", "plan"), col("ds", "sub", "Días", "numero", "dias_plan")];
    const elementos = [el("solo", null, {}), el("conDias", null, { d: 3 }), el("padre", null, {}), el("hijoSin", "padre", {}), el("hijoCon", "padre", { ds: 2 })];
    const con = calcularTablero({ columnas: cols, elementos }, { personas, fechaInicio: "2026-01-05" });
    expect(con.alertas.get("solo")?.some((a) => a.includes("«Days»"))).toBe(true);
    expect(con.alertas.get("conDias")).toBeUndefined();
    expect(con.alertas.get("padre")).toBeUndefined(); // un item con subelementos no es una hoja
    expect(con.alertas.get("hijoSin")?.some((a) => a.includes("«Days»"))).toBe(true);
    expect(con.alertas.get("hijoCon")).toBeUndefined();
    const sin = calcularTablero({ columnas: cols, elementos }, { personas });
    expect(sin.alertas.get("solo")).toBeUndefined();
  });

  it("0, negativos y decimales cuentan como dato faltante", () => {
    const elementos = [el("cero", null, { d: 0 }), el("neg", null, { d: -2 }), el("dec", null, { d: 1.5 })];
    const c = calcularTablero({ columnas, elementos }, { personas, fechaInicio: "2026-01-05" });
    for (const id of ["cero", "neg", "dec"]) expect(c.alertas.get(id)?.length).toBe(1);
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
