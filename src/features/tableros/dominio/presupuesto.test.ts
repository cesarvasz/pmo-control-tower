import { describe, expect, it } from "vitest";
import { costoRhDeTablero, ErrorPresupuesto, resumenPresupuesto, validarCostoReal, validarPartidas, type CategoriaCosto } from "./presupuesto";
import type { Columna, Elemento, Grupo } from "./tablero";

const cats: CategoriaCosto[] = [
  { clave: "rh_interno", etiqueta: "RH interno", esRh: true, orden: 1 },
  { clave: "software", etiqueta: "Software", esRh: false, orden: 2 },
];

describe("validarPartidas", () => {
  it("acepta partidas válidas, redondea y solo guarda horas en categorías de RH", () => {
    const p = validarPartidas([
      { categoria: "rh_interno", fase: "L", horas: "10,5", monto: "1234.567" },
      { categoria: "software", fase: null, horas: 40, monto: 100 },
    ], cats);
    expect(p).toEqual([
      { categoria: "rh_interno", fase: "L", horas: 10.5, monto: 1234.57 },
      { categoria: "software", fase: null, horas: null, monto: 100 },
    ]);
  });
  it("rechaza categoría o fase inexistente, monto vacío o negativo", () => {
    expect(() => validarPartidas([{ categoria: "x", monto: 1 }], cats)).toThrow(ErrorPresupuesto);
    expect(() => validarPartidas([{ categoria: "software", fase: "Z", monto: 1 }], cats)).toThrow("fase");
    expect(() => validarPartidas([{ categoria: "software" }], cats)).toThrow("monto");
    expect(() => validarPartidas([{ categoria: "software", monto: -5 }], cats)).toThrow("al menos 0");
  });
});

describe("validarCostoReal", () => {
  const ok = { categoria: "software", fecha: "2026-12-01", monto: "50", proveedor: "  Acme  " };
  it("acepta un costo directo", () => {
    expect(validarCostoReal(ok, cats, "2026-12-10")).toMatchObject({ categoria: "software", fecha: "2026-12-01", monto: 50, proveedor: "Acme" });
  });
  it("no acepta horas de personas (RH), montos en 0 ni fechas futuras", () => {
    expect(() => validarCostoReal({ ...ok, categoria: "rh_interno" }, cats, "2026-12-10")).toThrow("horas");
    expect(() => validarCostoReal({ ...ok, monto: 0 }, cats, "2026-12-10")).toThrow("mayor que 0");
    expect(() => validarCostoReal({ ...ok, fecha: "2027-01-01" }, cats, "2026-12-10")).toThrow("futura");
  });
});

describe("resumenPresupuesto", () => {
  it("el real es RH + directos validados; los registrados quedan por validar", () => {
    const r = resumenPresupuesto(1000, 600, [{ monto: 100, estado: "validado" }, { monto: 50, estado: "registrado" }, { monto: 70, estado: "rechazado" }]);
    expect(r).toMatchObject({ rh: 600, directos: 100, real: 700, restante: 300, consumidoPct: 70, alerta: null, porValidar: 50 });
  });
  it("alerta al 80, 90 y 100 %", () => {
    expect(resumenPresupuesto(1000, 800, []).alerta).toBe(80);
    expect(resumenPresupuesto(1000, 905, []).alerta).toBe(90);
    expect(resumenPresupuesto(1000, 1000, []).alerta).toBe(100);
    expect(resumenPresupuesto(1000, 1200, []).consumidoPct).toBe(120);
  });
  it("sin presupuesto aprobado no hay porcentaje ni alerta", () => {
    expect(resumenPresupuesto(null, 500, [])).toMatchObject({ bac: null, restante: null, consumidoPct: null, alerta: null, real: 500 });
  });
});

describe("costoRhDeTablero", () => {
  const col = (id: string, nivel: "item" | "sub", rol: string | null, tipo: string): Columna => ({ id, nivel, titulo: id, tipo, rol, config: {}, orden: 0, ancho: null, oculta: false });
  const el = (id: string, grupoId: string, parentId: string | null, valores: Record<string, unknown>): Elemento => ({
    id, grupoId, parentId, nombre: id, orden: 0, valores, responsables: [], mondayItemId: null, actualizadoAt: "",
  });
  const grupos: Grupo[] = [{ id: "g1", titulo: "L", color: null, orden: 0, fase: "L" }, { id: "g2", titulo: "O", color: null, orden: 1, fase: "O" }];
  it("suma el nivel más bajo: no cuenta dos veces el costo de un item con subelementos", () => {
    const columnas = [
      col("h-i", "item", "esfuerzo_real", "numero"), col("r-i", "item", "responsable", "persona"), col("c-i", "item", "costo", "costo_horas"),
      col("h-s", "sub", "esfuerzo_real", "numero"), col("r-s", "sub", "responsable", "persona"), col("c-s", "sub", "costo", "costo_horas"),
    ];
    const elementos = [
      el("i1", "g1", null, { "r-i": ["p1"] }),                       // item con subs: sus horas = suma de los subs
      el("s1", "g1", "i1", { "h-s": 2, "r-s": ["p1"] }),
      el("s2", "g1", "i1", { "h-s": 3, "r-s": ["p1"] }),
      el("i2", "g2", null, { "h-i": 10, "r-i": ["p1"] }),            // item solo
    ];
    const personas = new Map([["p1", { nombre: "A", costoHora: 10 }]]);
    const r = costoRhDeTablero({ columnas, elementos, grupos }, { personas });
    expect(r.total).toBe(150);                  // 2×10 + 3×10 + 10×10 (el item i1 con 5 h NO se suma otra vez)
    expect(r.porFase).toEqual({ L: 50, O: 100 });
    expect(r.terminado).toBe(0);
  });
});
