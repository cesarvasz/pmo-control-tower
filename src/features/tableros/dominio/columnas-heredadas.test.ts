import { describe, expect, it } from "vitest";
import type { ColumnaDef, DefinicionTablero } from "./definicion";
import { conColumnasDelPadre } from "./columnas-heredadas";

const col = (clave: string, titulo: string, tipo: string, extra: Partial<ColumnaDef> = {}): ColumnaDef =>
  ({ clave, nivel: "item", titulo, tipo, rol: null, config: {}, oculta: false, ancho: null, ...extra });
const def = (columnas: ColumnaDef[]): DefinicionTablero => ({ version: 1, grupos: [], columnas, elementos: [] });
const subs = (d: DefinicionTablero) => d.columnas.filter((c) => c.nivel === "sub");

describe("conColumnasDelPadre", () => {
  it("copia las columnas del item a los subelementos, con su tipo y rol", () => {
    const r = conColumnasDelPadre(def([col("r", "Responsable", "persona", { rol: "responsable" }), col("s", "Status", "status", { rol: "status" })]));
    expect(subs(r).map((c) => [c.titulo, c.tipo, c.rol])).toEqual([["Responsable", "persona", "responsable"], ["Status", "status", "status"]]);
    expect(new Set(r.columnas.map((c) => c.clave)).size).toBe(r.columnas.length); // claves distintas
  });

  it("no pisa lo que la plantilla ya define para los subelementos (mismo nombre, sin tildes ni mayúsculas)", () => {
    const r = conColumnasDelPadre(def([
      col("f", "Fecha límite", "fecha", { rol: "fecha_limite" }), col("f2", "FECHA LIMITE", "texto", { nivel: "sub" }), col("n", "Notas", "texto"),
    ]));
    expect(subs(r).map((c) => c.titulo)).toEqual(["FECHA LIMITE", "Notas"]);
  });

  it("el rol solo pasa a la copia si el nivel sub no lo tiene ya", () => {
    const r = conColumnasDelPadre(def([col("f", "Fecha límite", "fecha", { rol: "fecha_limite" }), col("x", "Entrega", "fecha", { nivel: "sub", rol: "fecha_limite" })]));
    expect(subs(r).find((c) => c.titulo === "Fecha límite")?.rol).toBeNull();
  });

  it("no copia el ID automático (la app lo crea por nivel)", () => {
    const r = conColumnasDelPadre(def([col("id", "ID", "autonumero", { rol: "id_elemento" }), col("n", "Notas", "texto")]));
    expect(subs(r).map((c) => c.titulo)).toEqual(["Notas"]);
  });

  it("las fórmulas de la copia citan las copias; si citan algo que no se copia, no se copian", () => {
    const r = conColumnasDelPadre(def([
      col("a", "Horas", "numero"), col("b", "Costo", "formula", { config: { expresion: "{a} * 9", formato: "numero" } }),
      col("id", "ID", "autonumero"), col("c", "Raro", "formula", { config: { expresion: "{id}", formato: "numero" } }),
    ]));
    const copiaA = subs(r).find((c) => c.titulo === "Horas")!;
    expect((subs(r).find((c) => c.titulo === "Costo")!.config as { expresion: string }).expresion).toBe(`{${copiaA.clave}} * 9`);
    expect(subs(r).some((c) => c.titulo === "Raro")).toBe(false);
  });

  it("es idempotente: aplicarla otra vez no agrega nada", () => {
    const una = conColumnasDelPadre(def([col("r", "Responsable", "persona"), col("n", "Notas", "texto")]));
    expect(conColumnasDelPadre(una)).toEqual(una);
  });
});

describe("conColumnasPorDefecto · Alertas", () => {
  it("agrega «Alertas» al final de items y de subelementos, una sola vez", async () => {
    const { conColumnasPorDefecto } = await import("./columnas-heredadas");
    const r = conColumnasPorDefecto(def([col("r", "Responsable", "persona"), col("n", "Notas", "texto")]));
    for (const nivel of ["item", "sub"] as const) {
      const delNivel = r.columnas.filter((c) => c.nivel === nivel);
      expect(delNivel.at(-1)).toMatchObject({ titulo: "Alertas", tipo: "alertas", rol: null });
      expect(delNivel.filter((c) => c.tipo === "alertas")).toHaveLength(1);
    }
    expect(new Set(r.columnas.map((c) => c.clave)).size).toBe(r.columnas.length);
    expect(conColumnasPorDefecto(r)).toEqual(r); // idempotente
  });
  it("si la plantilla ya trae «Alertas», no la duplica", async () => {
    const { conColumnasPorDefecto } = await import("./columnas-heredadas");
    const r = conColumnasPorDefecto(def([col("a", "Alertas", "alertas"), col("n", "Notas", "texto")]));
    expect(r.columnas.filter((c) => c.tipo === "alertas")).toHaveLength(2); // una por nivel (la del item se copia al sub)
  });
});
