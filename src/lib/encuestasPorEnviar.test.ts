import { describe, expect, it } from "vitest";
import type { ProjItem, ProjSubitem, ReqItem } from "@/types";
import { entregablesParaEncuesta, pmlParaEncuesta } from "@/lib/encuestasPorEnviar";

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
    ]);
    expect(r.map((x) => x.id)).toEqual(["h1", "x"]);
  });

  it("no saca nada de los proyectos excluidos (archivados de la lista)", () => {
    const r = entregablesParaEncuesta([
      item("a", "Launch", "Done"),
      item("x", "Launch", "Done", [], { boardId: "b2" }),
    ], new Set(["b2"]));
    expect(r.map((x) => x.id)).toEqual(["a"]);
  });
});

describe("pmlParaEncuesta", () => {
  it("solo los cerrados, sin los anulados", () => {
    const req = (id: string, estado: string, status = "ROI 30D") => ({ id, name: `PML ${id}`, pm: "Ana", estado, status } as ReqItem);
    const r = pmlParaEncuesta([req("1", "EN_TIEMPO"), req("2", "CERRADO"), req("3", "EN_ESPERA"), req("4", "CERRADO", "Anulado xCKU"), req("5", "CERRADO", "PKU")]);
    expect(r.map((x) => [x.id, x.tipo, x.origen])).toEqual([["2", "pml", "PML"], ["5", "pml", "PML"]]);
  });
});
