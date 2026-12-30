import { describe, expect, it } from "vitest";
import type { ProjItem, ProjSubitem, ReqItem } from "@/types";
import { entregablesParaEncuesta, pmlParaEncuesta, proyectoCerrado } from "@/lib/encuestasPorEnviar";

const sub = (id: string, status: string, extra: Partial<ProjSubitem> = {}): ProjSubitem => ({
  id, name: `Sub ${id}`, pmsId: "", status, person: "", responsible: "", developer: "", tld: "",
  deadline: null, estado: "", startDate: null, actualEnd: null, newLimitDate: null, entrega: null, cost: 0, benefit: 0,
  ...extra,
});

const item = (id: string, grupo: string, status: string, subitems: ProjSubitem[] = [], extra: Partial<ProjItem> = {}): ProjItem => ({
  boardId: "b1", boardName: "PM-001 · Demo", id, name: `Item ${id}`, grupo, pm: "Ana", resp: "", responsible: "",
  status, deadline: null, startDate: null, cpmStart: null, endDate: null, entrega: null, cost: 0, benefit: 0,
  valueNet: 0, estado: "", subitems, ...extra,
});

describe("entregablesParaEncuesta", () => {
  it("plantilla nueva: cada item de la Fase 3, solo si él y sus actividades están Done", () => {
    const r = entregablesParaEncuesta([
      item("a", "Launch", "Done", [sub("a1", "Done"), sub("a2", "Done")], { codigo: "PM-001-010" }),
      item("b", "Launch", "Done", [sub("b1", "Working on it")]),
      item("c", "Launch", "Done", [sub("c1", "Done"), sub("c2", "No Viable")]),
      item("d", "Valuación", "Done"),
      item("e", "Launch", "Working on it", [sub("e1", "Done")]),
    ]);
    expect(r.map((x) => [x.id, x.codigo, x.tipo])).toEqual([
      ["a", "PM-001-010", "entregable"],
      ["c", "c", "entregable"],
    ]);
    expect(r[0]).toMatchObject({ pm: "Ana", origen: "PM-001 · Demo", nombre: "Item a" });
  });

  it("lo que está fuera de medición no lleva encuesta", () => {
    expect(entregablesParaEncuesta([item("a", "L | Launch", "On Hold", [sub("a1", "Done")])])).toEqual([]);
  });

  it("plantilla vieja: los hitos del step «Desarrollo por iteraciones…» que están Done", () => {
    const r = entregablesParaEncuesta([
      item("dev", "Launch", "Working on it", [sub("h1", "Done", { pmsId: "PMO-002-1" }), sub("h2", "Working on it"), sub("h3", "No Viable")], { name: "Desarrollo por iteraciones" }),
      item("otro", "Launch", "Done", [sub("o1", "Done")]),
    ]);
    expect(r.map((x) => [x.id, x.codigo, x.tipo])).toEqual([["h1", "PMO-002-1", "hito"]]);
  });

  it("step «Encuesta para NPS»: los subitems que están Done", () => {
    const r = entregablesParaEncuesta([
      item("nps", "Resultado", "Working on it", [sub("n1", "Working on it", { pmsId: "PMO-003-9" }), sub("n2", "Done")], { name: "Encuesta para NPS" }),
    ]);
    expect(r.map((x) => [x.id, x.codigo, x.tipo])).toEqual([["n2", "n2", "paso-nps"]]);
  });

  it("cada proyecto decide su plantilla por separado", () => {
    const r = entregablesParaEncuesta([
      item("dev", "Launch", "Working on it", [sub("h1", "Done")], { name: "Desarrollo por iteraciones" }),
      item("x", "Launch", "Done", [], { boardId: "b2" }),
      item("cierre", "Resultado", "Future steps", [], { boardId: "b2" }),
    ]);
    expect(r.map((x) => x.id)).toEqual(["h1", "x"]);
  });

  it("no saca nada de los proyectos excluidos (archivados de la lista)", () => {
    const r = entregablesParaEncuesta([
      item("a", "Launch", "Done"),
      item("abierto", "Resultado", "Working on it"),
      item("x", "Launch", "Done", [], { boardId: "b2" }),
    ], new Set(["b2"]));
    expect(r.map((x) => x.id)).toEqual(["a"]);
  });

  it("de un proyecto ya cerrado (todo lo que se mide en Done) solo quedan las filas con encuestas enviadas", () => {
    const proj = [
      item("a", "Launch", "Done", [sub("a1", "Done"), sub("a2", "No Viable")]),
      item("b", "Launch", "Done"),
      item("c", "Resultado", "Done"),
      item("fuera", "Resultado", "On Hold"),
      item("x", "Launch", "Done", [], { boardId: "b2" }),
      item("abierto", "Resultado", "Working on it", [], { boardId: "b2" }),
    ];
    expect(entregablesParaEncuesta(proj).map((x) => x.id)).toEqual(["x"]);
    expect(entregablesParaEncuesta(proj, new Set(), new Set(["b"])).map((x) => x.id)).toEqual(["b", "x"]);
  });

  it("PM-017 Impala 2.0 no sale aunque siga abierto, salvo lo que ya tenga encuestas enviadas", () => {
    const impala = (id: string, status: string) => item(id, "L | Launch", status, [], { boardId: "18438165885", boardName: "PM-017 | Impala 2.0☄️" });
    const proj = [impala("e1", "Done"), impala("e2", "Done"), impala("cierre", "Working on it"), item("a", "Launch", "Done"), item("abierto", "Resultado", "Working on it")];
    expect(entregablesParaEncuesta(proj).map((x) => x.id)).toEqual(["a"]);
    expect(entregablesParaEncuesta(proj, new Set(), new Set(["e2"])).map((x) => x.id)).toEqual(["e2", "a"]);
  });

  it("proyectoCerrado: un subitem pendiente lo deja abierto; sin nada que se mida no está cerrado", () => {
    expect(proyectoCerrado([item("a", "Launch", "Done", [sub("a1", "Working on it")])])).toBe(false);
    expect(proyectoCerrado([item("a", "Launch", "Done", [sub("a1", "Done")])])).toBe(true);
    expect(proyectoCerrado([item("a", "Launch", "On Hold")])).toBe(false);
    expect(proyectoCerrado([])).toBe(false);
  });

  it("de un archivado quedan las filas que ya tienen encuestas enviadas (también hitos y subitems)", () => {
    const r = entregablesParaEncuesta([
      item("x", "Launch", "Done", [], { boardId: "b2" }),
      item("y", "Launch", "Done", [], { boardId: "b2" }),
      item("dev", "Launch", "Working on it", [sub("h1", "Done"), sub("h2", "Done")], { boardId: "b3", name: "Desarrollo por iteraciones" }),
    ], new Set(["b2", "b3"]), new Set(["y", "h2"]));
    expect(r.map((x) => x.id)).toEqual(["y", "h2"]);
  });
});

describe("entregablesParaEncuesta · encuesta por todo el proyecto (VOLT, 2026-12-30)", () => {
  const VOLT = "18415279873";
  const volt = (id: string, grupo: string, status: string, subitems: ProjSubitem[] = [], extra: Partial<ProjItem> = {}) =>
    item(id, grupo, status, subitems, { boardId: VOLT, boardName: "PM-007 | VOLT 🏬", ...extra });

  it("una sola fila, el item «Encuesta para NPS», en vez de sus hitos y entregables (aunque no esté Done)", () => {
    const r = entregablesParaEncuesta([
      volt("dev", "Launch | Desarrollo", "Done", [sub("h1", "Done"), sub("h2", "Done")], { name: "Desarrollo por iteraciones (Hitos) / Entrega CKU" }),
      volt("nps", "Revisión | Cierre ROI", "Working on it", [], { name: "Encuesta para NPS", codigo: "PM-007-171" }),
      volt("cierre", "Revisión | Cierre ROI", "Future steps", [], { name: "Cierre formal del proyecto" }),
      item("a", "Launch", "Done"),
      item("abierto", "Resultado", "Working on it"),
    ]);
    expect(r.map((x) => [x.id, x.codigo, x.nombre, x.tipo, x.origen])).toEqual([
      ["nps", "PM-007-171", "VOLT 🏬", "proyecto", "PM-007 | VOLT 🏬"],
      ["a", "a", "Item a", "entregable", "PM-001 · Demo"],
    ]);
  });

  it("el item de la encuesta no trae PM: toma el del proyecto", () => {
    const r = entregablesParaEncuesta([
      volt("k", "Valuación", "Done", [], { pm: "Daniela Alvarez" }),
      volt("nps", "Revisión | Cierre ROI", "Working on it", [], { name: "Encuesta para NPS", pm: "" }),
    ]);
    expect(r.map((x) => [x.id, x.pm])).toEqual([["nps", "Daniela Alvarez"]]);
  });

  it("si la encuesta está fuera de medición, no sale nada de VOLT", () => {
    expect(entregablesParaEncuesta([volt("nps", "Revisión | Cierre ROI", "No Viable", [], { name: "Encuesta para NPS" })])).toEqual([]);
  });
});

describe("pmlParaEncuesta", () => {
  it("solo los cerrados, sin los anulados", () => {
    const req = (id: string, estado: string, status = "ROI 30D") => ({ id, name: `PML ${id}`, pm: "Ana", estado, status } as ReqItem);
    const r = pmlParaEncuesta([req("1", "EN_TIEMPO"), req("2", "CERRADO"), req("3", "EN_ESPERA"), req("4", "CERRADO", "Anulado xCKU"), req("5", "CERRADO", "PKU")]);
    expect(r.map((x) => [x.id, x.tipo, x.origen])).toEqual([["2", "pml", "PML"], ["5", "pml", "PML"]]);
  });

  it("con las encuestas enviadas, solo los PML que ya tienen alguna (los sin enviar no salen)", () => {
    const req = (id: string) => ({ id, name: `PML ${id}`, pm: "Ana", estado: "CERRADO", status: "ROI 30D" } as ReqItem);
    expect(pmlParaEncuesta([req("1"), req("2"), req("3")], new Set(["2", "x"])).map((x) => x.id)).toEqual(["2"]);
  });
});
