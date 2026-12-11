import { describe, expect, it } from "vitest";
import type { ElementoPortafolio } from "@/lib/portafolio";
import type { ProjItem, ReqItem } from "@/types";
import { conteoHitos, elementosDePrioridad, hitosPrioridad, pmsDePrioridad, saludPrioridad } from "./prioridades";

const d = (s: string) => new Date(`${s}T00:00:00`);
const HOY = d("2026-12-09"); // miércoles

const elem = (o: Partial<ElementoPortafolio> & Pick<ElementoPortafolio, "id" | "codigo">): ElementoPortafolio => ({
  tipo: "proyecto", nombre: `Proyecto ${o.codigo}`, pm: "", clase: "A", uNeg: "", pais: "", healthIndex: null, salud: null,
  fase: "Launch", completo: false, ...o,
});

const item = (boardId: string, id: string, o: Partial<ProjItem> = {}) => ({
  boardId, boardName: "", id, name: `Entregable ${id}`, grupo: "L | Launch", pm: "", resp: "", responsible: "Ana", status: "Future Steps",
  deadline: null, startDate: null, cpmStart: null, endDate: null, entrega: null, cost: 0, benefit: 0, valueNet: 0, estado: "EN TIEMPO",
  subitems: [], ...o,
}) as ProjItem;

const req = (id: string, o: Partial<ReqItem> = {}) => ({
  id, name: `Req ${id}`, grupo: "Desarrollo", pm: "Luis", resp: "", status: "Working on it", estado: "EN TIEMPO", deadline: null, ...o,
}) as ReqItem;

const ELEMENTOS = [
  elem({ id: "b1", codigo: "PM-011", pm: "Luis", healthIndex: 0.9, clase: "A" }),
  elem({ id: "b2", codigo: "PM-003", pm: "David", healthIndex: 1, clase: "B" }),
  elem({ id: "b3", codigo: "PM-030", pm: "Luis", healthIndex: 0.8, clase: "C" }),
  elem({ tipo: "pml", id: "r1", codigo: "r1", nombre: "Reporte", pm: "Ana", healthIndex: 0.7, clase: "C" }),
];

describe("elementosDePrioridad", () => {
  it("proyectos por código (sin importar mayúsculas) y PML por id; lo que no está en los datos va a faltantes", () => {
    const r = elementosDePrioridad({ proyectos: ["pm-011", "PM-099"], pml: ["r1", "r9"] }, ELEMENTOS);
    expect(r.elementos.map((e) => e.id)).toEqual(["b1", "r1"]);
    expect(r.faltantes).toEqual([{ tipo: "proyecto", id: "PM-099" }, { tipo: "pml", id: "r9" }]);
  });
});

describe("saludPrioridad", () => {
  it("promedio por Clase con los pesos del EVM (A 35 · B 30 · C 25), sin Iniciativas", () => {
    // A = 0.9 · B = 1 · C = (0.8 + 0.7) / 2 = 0.75 → (0.9·35 + 1·30 + 0.75·25) / 90
    const esperado = (0.9 * 35 + 1 * 30 + 0.75 * 25) / 90;
    expect(saludPrioridad(ELEMENTOS)).toBeCloseTo(esperado, 10);
  });
  it("sin notas → null", () => {
    expect(saludPrioridad([elem({ id: "x", codigo: "PM-1" })])).toBeNull();
    expect(saludPrioridad([])).toBeNull();
  });
});

describe("pmsDePrioridad", () => {
  it("manda el PM del tablero Estrategia; si no hay, los PM de lo ligado sin repetir", () => {
    expect(pmsDePrioridad(["Daniela"], ELEMENTOS)).toEqual({ pms: ["Daniela"], deLoLigado: false });
    expect(pmsDePrioridad([], ELEMENTOS)).toEqual({ pms: ["Ana", "David", "Luis"], deLoLigado: true });
    expect(pmsDePrioridad([], [])).toEqual({ pms: [], deLoLigado: false });
  });
});

describe("hitosPrioridad", () => {
  const proj = [
    item("b1", "atrasado", { deadline: d("2026-11-30"), estado: "ATRASADO", status: "Working on it" }),
    item("b1", "movido", { deadline: d("2026-12-01"), newLimitDate: d("2026-12-20"), estado: "ATRASADO", status: "Working on it" }),
    item("b1", "en-curso", { deadline: d("2026-12-15"), status: "Working on it" }),
    item("b1", "pendiente", { deadline: d("2027-01-06"), status: "Future Steps" }),
    item("b1", "lejos", { deadline: d("2027-01-07"), status: "Future Steps" }), // día 29: fuera de la ventana
    item("b1", "sin-fecha", { deadline: null, estado: "ATRASADO" }),            // sin Limit Date no es atraso
    item("b1", "cerrado", { status: "Done", endDate: d("2026-12-03"), deadline: d("2026-12-04") }),
    item("b1", "cerrado-viejo", { status: "Done", endDate: d("2026-11-25") }),
    item("otro", "ajeno", { deadline: d("2026-12-10") }),
  ];
  const reqs = [
    req("r1", { deadline: d("2026-12-18") }),
    req("r2", { deadline: d("2026-12-18") }), // PML no ligado
  ];
  const hitos = hitosPrioridad(ELEMENTOS, proj, reqs, HOY);

  it("atrasados primero (por su Limit Date) y luego por fecha; ventana de 4 semanas y 7 días de cerrados", () => {
    expect(hitos.map((h) => [h.id, h.estado])).toEqual([
      ["atrasado", "Atrasado"],
      ["movido", "Atrasado"],
      ["cerrado", "Completado"],
      ["en-curso", "En curso"],
      ["r1", "En curso"],
      ["pendiente", "Pendiente"],
    ]);
  });

  it("el PML aparece como su fase en curso, con su responsable", () => {
    const h = hitos.find((x) => x.id === "r1")!;
    expect(h).toMatchObject({ tipo: "pml", nombre: "Fase Desarrollo", responsable: "Luis", elemento: "Reporte" });
  });

  it("conteo por estado", () => {
    expect(conteoHitos(hitos)).toEqual({ Atrasado: 2, "En curso": 2, Pendiente: 1, Completado: 1 });
  });
});
