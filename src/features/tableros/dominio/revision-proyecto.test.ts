import { describe, expect, it } from "vitest";
import type { ProjItem, ProjSubitem } from "@/types";
import { revisarProyecto, type EntradaRevision } from "./revision-proyecto";

const fecha = new Date("2026-12-31T00:00:00Z");

const sub = (o: Partial<ProjSubitem> = {}): ProjSubitem => ({
  id: "s", name: "Actividad", pmsId: "", status: "Working on it", person: "", responsible: "Ana", developer: "", tld: "", deadline: fecha, estado: "",
  startDate: null, actualEnd: null, newLimitDate: null, entrega: null, cost: 0, benefit: 0, ...o,
});
const item = (o: Partial<ProjItem> = {}): ProjItem => ({
  boardId: "b", boardName: "PM-024 | X", id: "i", name: "Entregable", grupo: "Launch", pm: "", resp: "Luis", responsible: "", status: "Working on it", deadline: fecha,
  startDate: null, cpmStart: null, endDate: null, entrega: null, cost: 100, benefit: 0, valueNet: 0, estado: "", subitems: [sub()], ...o,
});

const completo = (): EntradaRevision => ({
  clase: "A",
  board: { pm: "Luis", cku: "Ana", estrategia: "Eficiencia", sponsor: "Javier", benefitType: "HardSaving" },
  items: [item()],
  grupos: ["Valuación", "Launch"],
  columnas: [
    { rol: "status" }, { rol: "responsable" }, { rol: "fecha_limite" }, { rol: "fin_real" }, { rol: "costo" },
  ],
  categoria: "proyecto",
});

const punto = (e: EntradaRevision, clave: string) => revisarProyecto(e).puntos.find((p) => p.clave === clave)!;

describe("revisarProyecto", () => {
  it("un proyecto con todo no tiene nada pendiente", () => {
    const r = revisarProyecto(completo());
    expect(r.puntos.filter((p) => !p.ok)).toEqual([]);
    expect(r).toMatchObject({ faltan: 0, faltanRequeridos: 0, completo: true });
  });

  it("sin Clase, PM, CKU, Estrategia o Sponsor: lo dice y no está completo", () => {
    const e = { ...completo(), clase: null, board: { pm: "", cku: "", estrategia: "", sponsor: "", benefitType: "" } };
    const r = revisarProyecto(e);
    expect(r.puntos.filter((p) => !p.ok).map((p) => p.clave)).toEqual(["clase", "pm", "cku", "estrategia", "sponsor", "benefit"]);
    expect(r.completo).toBe(false);
    expect(r.faltanRequeridos).toBe(5); // el Benefit Type es solo recomendado
    expect(punto(e, "benefit").importancia).toBe("recomendado");
  });

  it("el beneficio sin tipo no impide medirlo: queda recomendado", () => {
    const e = { ...completo(), board: { ...completo().board!, benefitType: "" } };
    expect(revisarProyecto(e)).toMatchObject({ faltan: 1, faltanRequeridos: 0, completo: true });
  });

  it("columnas con rol que faltan en el tablero", () => {
    const e = { ...completo(), columnas: [{ rol: "status" }] };
    const p = punto(e, "roles");
    expect(p.ok).toBe(false);
    expect(p.detalle).toMatch(/Responsable/);
    expect(p.detalle).toMatch(/Fin real/);
  });

  it("sin grupo Launch (se reconoce también «L | Launch»)", () => {
    expect(punto({ ...completo(), grupos: ["Valuación"] }, "launch").ok).toBe(false);
    expect(punto({ ...completo(), grupos: ["V | Valuación", "L | Launch"] }, "launch").ok).toBe(true);
  });

  it("tablero vacío: no hay elementos y no revisa lo demás de ellos", () => {
    const r = revisarProyecto({ ...completo(), items: [] });
    expect(r.puntos.find((p) => p.clave === "hay-elementos")!.ok).toBe(false);
    expect(r.puntos.some((p) => p.clave === "responsable")).toBe(false);
  });

  it("cuenta los elementos en falta y da ejemplos con su ID", () => {
    const items = [
      item({ name: "Uno", codigo: "PM-024-001", resp: "", responsible: "", pm: "" }),
      item({ name: "Dos", deadline: null, cpmStart: null }),
      item({ name: "Tres", cost: 0 }),
      item({ name: "Cuatro", subitems: [] }),
      item({ name: "Cinco", subitems: [sub({ name: "Sin fecha", deadline: null }), sub({ name: "Sin resp", responsible: "", person: "" })] }),
    ];
    const e = { ...completo(), items };
    expect(punto(e, "responsable")).toMatchObject({ ok: false, cantidad: 1, ejemplos: ["PM-024-001 · Uno"] });
    expect(punto(e, "fecha")).toMatchObject({ ok: false, cantidad: 1, ejemplos: ["Dos"] });
    expect(punto(e, "costo")).toMatchObject({ ok: false, cantidad: 1, importancia: "recomendado" });
    expect(punto(e, "actividades")).toMatchObject({ ok: false, cantidad: 1, ejemplos: ["Cuatro"] });
    expect(punto(e, "fecha-actividad")).toMatchObject({ ok: false, cantidad: 1, ejemplos: ["Sin fecha"] });
    expect(punto(e, "responsable-actividad")).toMatchObject({ ok: false, cantidad: 1, ejemplos: ["Sin resp"] });
    expect(punto(e, "responsable").detalle).toBe("1 elemento sin Responsable de 5.");
  });

  it("limita los ejemplos a 5 pero cuenta todos", () => {
    const items = Array.from({ length: 8 }, (_, i) => item({ name: `E${i}`, cost: 0 }));
    const p = punto({ ...completo(), items }, "costo");
    expect(p.cantidad).toBe(8);
    expect(p.ejemplos).toHaveLength(5);
  });

  it("Launch sin entregables avisa que no hay actividades que medir", () => {
    const e = { ...completo(), items: [item({ grupo: "Valuación" })] };
    const p = punto(e, "actividades");
    expect(p.ok).toBe(false);
    expect(p.detalle).toMatch(/no tiene entregables/);
  });
});
