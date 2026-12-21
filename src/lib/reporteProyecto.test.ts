import { describe, expect, it } from "vitest";
import type { ProjBoard, ProjItem } from "@/types";
import { datosReporteProyecto, idBoardDeTablero } from "@/lib/reporteProyecto";
import { boardHealthFromMetrics, buildAllProjectMetrics } from "@/lib/projectMetrics";
import { calcBoardMetrics } from "@/lib/proj";
import { today } from "@/lib/business";

const d = (n: number): Date => { const x = today(); x.setDate(x.getDate() + n); return x; };
const item = (o: Partial<ProjItem>): ProjItem =>
  ({ boardId: "b1", boardName: "PM-001 | Demo", id: "i", name: "item", grupo: "Launch | Desarrollo", status: "", estado: "EN TIEMPO",
    deadline: null, endDate: null, entrega: null, cost: 0, benefit: 0, responsible: "", subitems: [], ...o }) as ProjItem;
const board: ProjBoard = { id: "b1", name: "PM-001 | Demo", pm: "Ana" };

const base = {
  projBoards: [board, { id: "b2", name: "PM-002 | Vacío", pm: "Ana" }],
  proj: [
    item({ id: "a", status: "Done", cost: 100, deadline: d(-10), endDate: d(-11), entrega: "on-time" }),
    item({ id: "b", status: "Working on it", cost: 300, deadline: d(-2) }),
    item({ id: "c", status: "No Viable", cost: 5000, deadline: d(-2) }),
    item({ id: "x", boardId: "b3", cost: 50 }),
  ],
  projItemBaselines: {}, delayAttributions: {}, reprocesoAttributions: {}, atrasoDetalles: {},
  npsRecords: [], devTeamRoster: new Set<string>(), boardAlcance: {},
};

describe("idBoardDeTablero", () => {
  it("el de Monday si el tablero vino de allá; si no, el del tablero", () => {
    expect(idBoardDeTablero({ id: "uuid-1", mondayBoardId: "123" })).toBe("123");
    expect(idBoardDeTablero({ id: "uuid-1", mondayBoardId: null })).toBe("uuid-1");
  });
});

describe("datosReporteProyecto", () => {
  it("null si el proyecto no está en el dashboard o no tiene items", () => {
    expect(datosReporteProyecto(base as never, "nada")).toBeNull();
    expect(datosReporteProyecto(base as never, "b2")).toBeNull();
  });

  it("solo los items de ese proyecto que se miden", () => {
    const r = datosReporteProyecto(base as never, "b1")!;
    expect(r.board).toBe(board);
    expect(r.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(r.metrics.boardId).toBe("b1");
  });

  it("el encabezado es la misma medición que las tarjetas de /proyectos", () => {
    const r = datosReporteProyecto(base as never, "b1")!;
    const medibles = base.proj.filter((i) => i.boardId === "b1" && i.status !== "No Viable");
    const [m] = buildAllProjectMetrics([board], medibles, { baselines: {} });
    const esperado = boardHealthFromMetrics(m, calcBoardMetrics(medibles, {}).ac);
    expect({ ev: r.ev, pv: r.pv, ac: r.ac, scope: r.scope, spi: r.spi, cpi: r.cpi }).toEqual({
      ev: esperado.ev, pv: esperado.pv, ac: esperado.ac, scope: esperado.scope, spi: esperado.spi, cpi: esperado.cpi,
    });
  });
});
