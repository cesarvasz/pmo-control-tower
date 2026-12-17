import { describe, expect, it } from "vitest";
import type { MedicionInfo, ProjItem, ProjSubitem } from "@/types";
import {
  cumplimientoMedido, cumplimientoMedidoRaw, etiquetaCargo, notasCalidadMedidas, notasCalidadMedidasRaw, responsableDeMedicion, rolDelAtraso, sinMedicionPorItem,
  unidadesMedidas, veredictoDeItem,
} from "./medicionItem";

const d = (s: string) => new Date(`${s}T00:00:00`);
const med = (o: Partial<MedicionInfo> = {}): MedicionInfo => ({ dueno: null, atraso: null, ckus: ["Ana López"], ...o });

function item(o: Partial<ProjItem> & { id: string }): ProjItem {
  return {
    boardId: "b1", boardName: "PM-100 | Prueba", name: o.id, grupo: "Launch", pm: "Luis", resp: "", responsible: "", status: "Done",
    deadline: d("2026-12-10"), startDate: null, cpmStart: null, endDate: d("2026-12-10"), newLimitDate: null, entrega: null,
    cost: 0, benefit: 0, valueNet: 0, estado: "", subitems: [], medicion: med(), ...o,
  } as ProjItem;
}
function sub(o: Partial<ProjSubitem> & { id: string }): ProjSubitem {
  return {
    name: o.id, pmsId: "", status: "Done", person: "", responsible: "", developer: "", tld: "", deadline: d("2026-12-10"), estado: "",
    startDate: null, actualEnd: d("2026-12-10"), newLimitDate: null, entrega: null, cost: 0, benefit: 0, ...o,
  } as ProjSubitem;
}

describe("veredictoDeItem (reglas del usuario)", () => {
  const base = { status: "Done", limite: d("2026-12-10"), nuevaFecha: null as Date | null, hecho: d("2026-12-10") };
  it("a tiempo: Done Date ≤ Limit Date → cumple y calidad 100", () => {
    expect(veredictoDeItem(base)).toEqual({ cumplimiento: "a-tiempo", calidad: 100 });
    expect(veredictoDeItem({ ...base, hecho: d("2026-12-01") })).toEqual({ cumplimiento: "a-tiempo", calidad: 100 });
  });
  it("Done Date > Limit Date y sin New Limit Date → tarde y calidad 0", () => {
    expect(veredictoDeItem({ ...base, hecho: d("2026-12-11") })).toEqual({ cumplimiento: "tarde", calidad: 0 });
  });
  it("con New Limit Date: tarde solo si el Done Date pasa ESA fecha; la Calidad ya es 0 por pasar el Limit Date", () => {
    const x = { ...base, nuevaFecha: d("2026-12-15") };
    expect(veredictoDeItem({ ...x, hecho: d("2026-12-14") })).toEqual({ cumplimiento: "a-tiempo", calidad: 0 });
    expect(veredictoDeItem({ ...x, hecho: d("2026-12-15") })).toEqual({ cumplimiento: "a-tiempo", calidad: 0 });
    expect(veredictoDeItem({ ...x, hecho: d("2026-12-16") })).toEqual({ cumplimiento: "tarde", calidad: 0 });
  });
  it("con New Limit Date y cerrado antes del Limit Date: todo bien (la New Limit Date no se mira en Calidad)", () => {
    expect(veredictoDeItem({ ...base, nuevaFecha: d("2026-12-15"), hecho: d("2026-12-09") })).toEqual({ cumplimiento: "a-tiempo", calidad: 100 });
  });
  it("sin cerrar, sin Done Date o sin Limit Date → sin veredicto (un item vencido sin Done Date no cuenta todavía)", () => {
    expect(veredictoDeItem({ ...base, status: "Working on it" })).toEqual({ cumplimiento: null, calidad: null });
    expect(veredictoDeItem({ ...base, hecho: null })).toEqual({ cumplimiento: null, calidad: null });
    expect(veredictoDeItem({ ...base, limite: null })).toEqual({ cumplimiento: null, calidad: null });
  });
});

describe("a quién le cuenta", () => {
  const tardeSinResp = item({ id: "A", endDate: d("2026-12-20") });
  const tardeCku = item({ id: "B", endDate: d("2026-12-20"), medicion: med({ atraso: "cku" }) });
  const tardeSponsor = item({ id: "C", endDate: d("2026-12-20"), medicion: med({ atraso: "sponsor" }) });
  const bienDeCku = item({ id: "D", medicion: med({ dueno: "cku" }) });
  const bienDelPm = item({ id: "E", medicion: med({ dueno: "pm" }) });
  const todo = [tardeSinResp, tardeCku, tardeSponsor, bienDeCku, bienDelPm];
  const cku = { rol: "cku", nombre: "ana lopez" } as const; // sin tildes ni mayúsculas

  it("un atraso sin rol elegido le cuenta al PM", () => {
    expect(cumplimientoMedido([tardeSinResp], { rol: "pm" })).toEqual({ total: 1, onTime: 0 });
    expect(notasCalidadMedidas([tardeSinResp], { rol: "pm" })).toEqual([0]);
    expect(cumplimientoMedido([tardeSinResp], cku)).toEqual({ total: 0, onTime: 0 });
  });
  it("un atraso cargado al CKU le cuenta al CKU (y a ningún otro) y no al PM", () => {
    expect(cumplimientoMedido([tardeCku], cku)).toEqual({ total: 1, onTime: 0 });
    expect(notasCalidadMedidas([tardeCku], cku)).toEqual([0]);
    expect(cumplimientoMedido([tardeCku], { rol: "pm" })).toEqual({ total: 0, onTime: 0 });
    expect(cumplimientoMedido([tardeCku], { rol: "cku", nombre: "Otra Persona" })).toEqual({ total: 0, onTime: 0 });
  });
  it("un atraso cargado al Sponsor no le cuenta ni al PM ni al CKU", () => {
    expect(cumplimientoMedido([tardeSponsor], { rol: "pm" }).total).toBe(0);
    expect(cumplimientoMedido([tardeSponsor], cku).total).toBe(0);
    expect(notasCalidadMedidas([tardeSponsor], { rol: "pm" })).toEqual([]);
  });
  it("un atraso cargado a Desarrollador (otro desarrollo lo afectó) no le cuenta a nadie", () => {
    const tardeDev = item({ id: "X", endDate: d("2026-12-20"), medicion: med({ atraso: "desarrollador", dueno: "cku" }) });
    expect(cumplimientoMedido([tardeDev], { rol: "pm" }).total).toBe(0);
    expect(cumplimientoMedido([tardeDev], cku).total).toBe(0);
    expect(notasCalidadMedidas([tardeDev], { rol: "pm" })).toEqual([]);
    expect(notasCalidadMedidas([tardeDev], cku)).toEqual([]);
    expect(rolDelAtraso({ atraso: "desarrollador" })).toBeNull();
    expect(etiquetaCargo({ atraso: "desarrollador" }, true)).toBe("Desarrollador (no cuenta)");
    expect(responsableDeMedicion({ atraso: "desarrollador" })).toBe("Desarrollo");
    expect(responsableDeMedicion({ atraso: null })).toBe("PM");
  });
  it("lo que sale bien le suma al PM siempre y al CKU solo si el item es suyo", () => {
    expect(cumplimientoMedido([bienDeCku, bienDelPm], { rol: "pm" })).toEqual({ total: 2, onTime: 2 });
    expect(cumplimientoMedido([bienDeCku, bienDelPm], cku)).toEqual({ total: 1, onTime: 1 });
    expect(notasCalidadMedidas([bienDeCku, bienDelPm], cku)).toEqual([100]);
  });
  it("sumado: PM = 2 buenos + el atraso sin rol; CKU = su bueno + su atraso", () => {
    expect(cumplimientoMedido(todo, { rol: "pm" })).toEqual({ total: 3, onTime: 2 });
    expect(notasCalidadMedidas(todo, { rol: "pm" })).toEqual([0, 100, 100]);
    expect(cumplimientoMedido(todo, cku)).toEqual({ total: 2, onTime: 1 });
    expect(notasCalidadMedidas(todo, cku)).toEqual([0, 100]);
  });
  it("sin excusas (tarjeta principal): cuenta todo con veredicto", () => {
    expect(cumplimientoMedidoRaw(todo)).toEqual({ total: 5, onTime: 2 });
    expect(notasCalidadMedidasRaw(todo)).toEqual([0, 0, 0, 100, 100]);
  });
  it("con New Limit Date aprobada y rol elegido: cumple pero la Calidad (0) se carga al rol aprobado", () => {
    const nld = item({ id: "F", endDate: d("2026-12-14"), newLimitDate: d("2026-12-15"), medicion: med({ atraso: "cku", dueno: "cku" }) });
    expect(cumplimientoMedido([nld], { rol: "pm" })).toEqual({ total: 1, onTime: 1 });
    expect(notasCalidadMedidas([nld], { rol: "pm" })).toEqual([]);
    expect(notasCalidadMedidas([nld], cku)).toEqual([0]);
  });
});

describe("items y subitems", () => {
  it("todos cuentan: el item y cada subitem son unidades; los pendientes no tienen veredicto", () => {
    const it1 = item({
      id: "I", subitems: [
        sub({ id: "S1" }),
        sub({ id: "S2", actualEnd: d("2026-12-20") }),
        sub({ id: "S3", status: "Working on it", actualEnd: null }),
      ],
    });
    const u = unidadesMedidas([it1]);
    expect(u.map((x) => x.id)).toEqual(["I", "S1", "S2", "S3"]);
    expect(u.find((x) => x.id === "S2")?.nombre).toBe("I › S2");
    expect(cumplimientoMedido([it1], { rol: "pm" })).toEqual({ total: 3, onTime: 2 });
    expect(notasCalidadMedidas([it1], { rol: "pm" })).toEqual([100, 100, 0]);
  });
  it("un subitem usa su propia medición (rol del atraso) si la trae", () => {
    const it1 = item({ id: "I", subitems: [sub({ id: "S1", actualEnd: d("2026-12-20"), medicion: med({ atraso: "cku" }) })] });
    expect(cumplimientoMedido([it1], { rol: "pm" })).toEqual({ total: 1, onTime: 1 });
    expect(cumplimientoMedido([it1], { rol: "cku", nombre: "Ana López" })).toEqual({ total: 1, onTime: 0 });
  });
  it("un proyecto sin medición (Monday) no genera unidades y se mide como siempre", () => {
    const viejo = item({ id: "V", medicion: undefined });
    expect(unidadesMedidas([viejo])).toEqual([]);
    expect(sinMedicionPorItem([viejo, item({ id: "N" })]).map((p) => p.id)).toEqual(["V"]);
  });
});
