import { describe, expect, it } from "vitest";
import { codigosEdt } from "./wbs";
import { calcularTablero } from "../calculos";
import type { Columna, Elemento, Grupo } from "../tablero";

const grupos = [{ id: "g2", orden: 1 }, { id: "g1", orden: 0 }];
const el = (id: string, grupoId: string | null, parentId: string | null, orden: number) => ({ id, grupoId, parentId, orden });

describe("codigosEdt", () => {
  it("fase.item.subelemento según el orden de grupos, items y subelementos", () => {
    const m = codigosEdt(grupos, [
      el("a", "g1", null, 0), el("b", "g1", null, 1), el("c", "g2", null, 0),
      el("b2", "g1", "b", 1), el("b1", "g1", "b", 0),
    ]);
    expect(m.get("a")).toBe("1.1");
    expect(m.get("b")).toBe("1.2");
    expect(m.get("c")).toBe("2.1");
    expect(m.get("b1")).toBe("1.2.1");
    expect(m.get("b2")).toBe("1.2.2");
  });

  it("un item sin grupo lleva 0 de fase", () => {
    expect(codigosEdt(grupos, [el("x", null, null, 0)]).get("x")).toBe("0.1");
  });
});

describe("columna Código EDT en calcularTablero", () => {
  it("la calcula la app y no hace falta guardarla", () => {
    const col = (nivel: "item" | "sub"): Columna => ({ id: `w-${nivel}`, nivel, titulo: "EDT", tipo: "wbs", rol: "codigo_wbs", config: {}, orden: 0, ancho: null, oculta: false });
    const e = (id: string, grupoId: string | null, parentId: string | null, orden: number): Elemento => ({
      id, grupoId, parentId, nombre: id, orden, valores: {}, responsables: [], mondayItemId: null, actualizadoAt: "",
    });
    const g: Grupo[] = [{ id: "g1", titulo: "V", color: null, orden: 0, fase: "V" }, { id: "g2", titulo: "A", color: null, orden: 1, fase: "A" }];
    const calc = calcularTablero(
      { grupos: g, columnas: [col("item"), col("sub")], elementos: [e("i1", "g1", null, 0), e("i2", "g2", null, 0), e("s1", "g2", "i2", 0)] },
      { personas: new Map() },
    );
    expect(calc.valores.get("i1")?.["w-item"]).toBe("1.1");
    expect(calc.valores.get("i2")?.["w-item"]).toBe("2.1");
    expect(calc.valores.get("s1")?.["w-sub"]).toBe("2.1.1");
  });
});
