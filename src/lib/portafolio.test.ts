import { describe, it, expect, vi } from "vitest";
import type { BoardHealthData } from "@/lib/proj";
import type { DashboardData, ProjItem, ProjSubitem, ReqItem } from "@/types";

// La fase y si un proyecto está completo salen de reglas de Monday con sus propias pruebas.
vi.mock("@/lib/projSummary", () => ({
  buildProjectSummary: (items: { grupo: string; completo?: boolean }[]) => ({
    completion: { isComplete: items.length > 0 && items.every((i) => i.completo) },
    phases: items.length ? [{ grupo: items[0].grupo }] : [],
  }),
  currentPhaseIndex: (phases: unknown[]) => (phases.length ? 0 : -1),
}));

import { elementosPortafolio, partesEvmPortafolio } from "./portafolio";

const d = (s: string) => new Date(`${s}T00:00:00`);

const sub = (id: string, o: Partial<ProjSubitem> = {}): ProjSubitem => ({
  id, name: `Hito ${id}`, pmsId: "", status: "Future Steps", person: "", responsible: "Ana Dev", developer: "", tld: "",
  deadline: null, estado: "EN TIEMPO", startDate: null, actualEnd: null, newLimitDate: null, entrega: null, cost: 0, benefit: 0, ...o,
});

const item = (boardId: string, id: string, o: Partial<ProjItem> & { completo?: boolean } = {}) => ({
  boardId, boardName: "", id, name: `Step ${id}`, grupo: "L | Launch", pm: "", resp: "", responsible: "Resp Item", status: "Future Steps",
  deadline: null, startDate: null, cpmStart: null, endDate: null, entrega: null, cost: 0, benefit: 0, valueNet: 0, estado: "EN TIEMPO",
  subitems: [], ...o,
}) as ProjItem;

const pml = (id: string, o: Partial<ReqItem> = {}) => ({
  id, name: `Req ${id}`, grupo: "Desarrollo", pm: "Luis", resp: "Resp PML", status: "", estrategia: "Estrategia Uno", cku: "",
  estado: "EN TIEMPO", deadline: null, vem: 0.9, ...o,
}) as ReqItem;

const data = {
  clases: { b2: { clase: "A", by: "x", at: "" } },
  estrategiaMap: new Map([["estrategia uno", { uNeg: "Aduanas", pais: "GT", sponsor: "" }]]),
  projBoards: [
    { id: "b1", name: "PM-016 | Segundo", pm: "Luis", estrategia: "Estrategia Uno" },
    { id: "b2", name: "PM-004 | Primero", pm: "David" },
    { id: "b3", name: "PM-020 | Cerrado", pm: "Luis" },
  ],
  proj: [
    item("b1", "i1", { subitems: [
      sub("s1", { status: "Done", deadline: d("2026-10-20"), actualEnd: d("2026-10-30") }),
      sub("s2", { status: "Working on it", deadline: d("2026-10-21"), estado: "ATRASADO" }),
      sub("s3", { status: "Working on it", deadline: d("2026-11-06"), newLimitDate: d("2026-11-10") }),
    ] }),
    item("b2", "i2", { grupo: "A | Aprobación", deadline: d("2026-11-05") }),
    item("b3", "i3", { completo: true, status: "Done", deadline: d("2026-01-01") }),
  ],
  req: [
    pml("PML-10", { grupo: "Aprobación", vem: 0.7, deadline: d("2026-10-01"), estado: "ATRASADO" }),
    pml("PML-2", { pm: "David", estrategia: "", vem: null }),
    pml("PML-3", { grupo: "REQ Cerrados", estado: "CERRADO" }),
  ],
} as unknown as DashboardData;

const salud = new Map<string, BoardHealthData>([
  ["b1", { healthIndex: 0.96 } as BoardHealthData],
  ["b2", { healthIndex: 0.85 } as BoardHealthData],
  ["b3", { healthIndex: 1 } as BoardHealthData],
]);

const elementos = elementosPortafolio(data, salud);
const el = (id: string) => elementos.find((e) => e.id === id)!;

describe("elementosPortafolio", () => {
  it("todos los proyectos (también los completos) y solo los PML activos, proyectos primero", () => {
    expect(elementos.map((e) => e.id)).toEqual(["b2", "b1", "b3", "PML-2", "PML-10"]);
  });

  it("proyecto: código, nombre, clase, Unidad de Negocio de su Estrategia, salud y fase", () => {
    expect(el("b1")).toMatchObject({
      tipo: "proyecto", codigo: "PM-016", nombre: "Segundo", pm: "Luis", clase: "Sin clasificar", uNeg: "Aduanas", pais: "GT",
      healthIndex: 0.96, salud: "on-track", fase: "Launch", completo: false,
    });
    expect(el("b2")).toMatchObject({ clase: "A", salud: "off-track", fase: "Aprobación", uNeg: "", pais: "" });
    expect(el("b3")).toMatchObject({ completo: true, fase: "Completado" });
  });

  it("PML: su VEM es la salud, su grupo la fase y su clase por defecto C", () => {
    expect(el("PML-10")).toMatchObject({ tipo: "pml", clase: "C", healthIndex: 0.7, salud: "off-track", fase: "Aprobación", uNeg: "Aduanas", pais: "GT" });
    expect(el("PML-2")).toMatchObject({ healthIndex: null, salud: null, uNeg: "", pais: "" });
  });
});

describe("partesEvmPortafolio", () => {
  it("promedia por clase, con los completos y sin lo «Sin clasificar»", () => {
    // A: b2 0.85 · C: PML-10 0.7 (PML-2 sin nota) · b1 y b3 sin clasificar no cuentan.
    expect(partesEvmPortafolio(0.5, elementos)).toEqual({ ini: 0.5, A: 0.85, B: null, C: 0.7 });
  });
});
