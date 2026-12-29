import { describe, expect, it } from "vitest";
import type { ElementoPortafolio } from "@/lib/portafolio";
import type { ProjItem, ProjSubitem } from "@/types";
import {
  avancePrioridad, completadasSemana, conteoHitos, elementosDePrioridad, hitosPrioridad, metaAnual, metaSemana, metaTrimestre, pmsDePrioridad,
  resumenSemana, saludPrioridad,
} from "./prioridades";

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
  const hs = (id: string, o: Partial<ProjSubitem> = {}) => ({
    id, name: `Hito ${id}`, pmsId: "", tipo: "Hito", status: "Future Steps", person: "", responsible: "Beto", developer: "", tld: "",
    deadline: null, estado: "EN TIEMPO", startDate: null, actualEnd: null, newLimitDate: null, entrega: null, cost: 0, benefit: 0, ...o,
  }) as ProjSubitem;
  const proj = [
    item("b1", "atrasado", { tipo: "Hito", deadline: d("2026-11-30"), estado: "ATRASADO", status: "Working on it" }),
    item("b1", "movido", { tipo: "hito", deadline: d("2026-12-01"), newLimitDate: d("2026-12-20"), estado: "ATRASADO", status: "Working on it" }),
    item("b1", "pendiente", { tipo: "Hito", deadline: d("2027-01-06"), status: "Future Steps" }),
    item("b1", "lejos", { tipo: "Hito", deadline: d("2027-01-07"), status: "Future Steps" }), // día 29: fuera de la ventana
    item("b1", "sin-fecha", { tipo: "Hito", deadline: null, estado: "ATRASADO" }),            // sin Limit Date no es atraso
    item("b1", "cerrado-viejo", { tipo: "Hito", status: "Done", endDate: d("2026-11-25") }),
    item("b1", "actividad", { tipo: "Actividad", deadline: d("2026-12-15"), status: "Working on it" }), // no es hito
    item("b1", "sin-type", { deadline: d("2026-12-15"), status: "Working on it" }),                       // no es hito
    item("b2", "E1", {
      tipo: "Entregable", name: "E1 Insumos", deadline: d("2026-12-30"),
      subitems: [
        hs("h-curso", { status: "Working on it", deadline: d("2026-12-15") }),
        hs("h-cerrado", { status: "Done", deadline: d("2026-12-04"), actualEnd: d("2026-12-03") }),
        hs("act", { tipo: "Actividad", deadline: d("2026-12-12") }),
      ],
    }),
    item("otro", "ajeno", { tipo: "Hito", deadline: d("2026-12-10") }),
  ];
  const hitos = hitosPrioridad(ELEMENTOS, proj, HOY);

  it("solo Type «Hito» (items y subitems); atrasados primero, luego por fecha; 4 semanas y 7 días de cerrados", () => {
    expect(hitos.map((h) => [h.id, h.estado])).toEqual([
      ["atrasado", "Atrasado"],
      ["movido", "Atrasado"],
      ["h-cerrado", "Completado"],
      ["h-curso", "En curso"],
      ["pendiente", "Pendiente"],
    ]);
  });

  it("un hito subitem lleva el entregable al que pertenece; un hito item, null (se muestra su fase)", () => {
    expect(hitos.find((h) => h.id === "h-curso")).toMatchObject({ codigo: "PM-003", nombre: "Hito h-curso", entregable: "E1 Insumos", responsable: "Beto" });
    expect(hitos.find((h) => h.id === "atrasado")).toMatchObject({ codigo: "PM-011", entregable: null, fase: "Launch" });
  });

  it("conteo por estado", () => {
    expect(conteoHitos(hitos)).toEqual({ Atrasado: 2, "En curso": 1, Pendiente: 1, Completado: 1 });
  });
});

describe("avancePrioridad", () => {
  // Un solo grupo (Launch, plantilla nueva) → cada item de la fase pesa como una unidad del avance.
  const proj = [
    item("b1", "1", { status: "Done", endDate: d("2026-11-20") }),
    item("b1", "2", { status: "Done", endDate: d("2026-12-07") }), // cerrado esta semana
    item("b1", "3", { status: "Working on it" }),
    item("b1", "4"),
    item("b2", "5", { status: "Done", endDate: d("2026-12-08") }), // cerrado esta semana
    item("b2", "6"),
    item("b9", "7", { status: "Done" }), // de otro proyecto: no cuenta
  ];
  it("promedio del Avance real de los proyectos y cuánto era hace 7 días", () => {
    // b1: hoy 2/4 = 50 %, antes 1/4 = 25 % · b2: hoy 1/2 = 50 %, antes 0 % → hoy 50 %, antes round(12.5) = 13 %
    expect(avancePrioridad(ELEMENTOS.slice(0, 2), proj, HOY)).toEqual({ pct: 50, antes: 13 });
  });
  it("sin proyectos con actividades (o solo PML) → null", () => {
    expect(avancePrioridad([ELEMENTOS[3]], proj, HOY)).toBeNull();
    expect(avancePrioridad([ELEMENTOS[2]], proj, HOY)).toBeNull();
  });
});

describe("resumenSemana", () => {
  it("actividades cerradas y avance, en singular o plural", () => {
    expect(resumenSemana(3, { pct: 42, antes: 36 })).toBe("Esta semana se completaron 3 actividades y el avance subió 6 pts, a 42 %.");
    expect(resumenSemana(1, { pct: 42, antes: 42 })).toBe("Esta semana se completó 1 actividad; el avance va en 42 %.");
  });
  it("sin actividades cerradas: dice si el avance subió o se mantiene", () => {
    expect(resumenSemana(0, { pct: 42, antes: 40 })).toBe("Esta semana no se cerraron actividades, pero el avance subió 2 pts, a 42 %.");
    expect(resumenSemana(0, { pct: 42, antes: 42 })).toBe("Esta semana no se cerraron actividades; el avance se mantiene en 42 %.");
  });
  it("sin avance que medir", () => {
    expect(resumenSemana(2, null)).toBe("Esta semana se completaron 2 actividades.");
    expect(resumenSemana(0, null)).toBeNull();
  });
});

describe("metas y actividades cerradas (items y subitems, sin importar el Type)", () => {
  const sub = (id: string, o: Partial<ProjSubitem> = {}) => ({
    id, name: `Sub ${id}`, pmsId: "", status: "Future Steps", person: "", responsible: "", developer: "", tld: "",
    deadline: null, estado: "EN TIEMPO", startDate: null, actualEnd: null, newLimitDate: null, entrega: null, cost: 0, benefit: 0, ...o,
  }) as ProjSubitem;
  const proj = [
    item("b1", "1", { status: "Done", deadline: d("2026-03-10"), endDate: d("2026-03-10") }),
    item("b1", "2", { status: "Working on it", deadline: d("2026-11-30"), newLimitDate: d("2027-01-15") }), // movida: cuenta su Limit Date original
    item("b1", "3", { status: "Done", deadline: d("2026-12-09"), endDate: d("2026-12-04") }), // vence hoy: todavía no es meta
    item("b1", "4", {
      deadline: d("2026-12-20"),
      subitems: [
        sub("4a", { status: "Done", deadline: d("2026-12-03"), actualEnd: d("2026-12-03") }),
        sub("4b", { status: "Working on it", deadline: d("2026-12-05") }),
        sub("4c", { deadline: d("2026-12-18") }),
      ],
    }),
    item("b2", "5", { status: "Done", deadline: d("2026-06-01"), endDate: d("2026-12-08") }), // cerrado tarde, esta semana
    item("b1", "6", { status: "Done", deadline: d("2025-12-31") }), // del año anterior: cuenta como arranque
    item("b1", "7", { status: "Done" }), // sin Limit Date ni cierre
    item("b1", "9", { deadline: d("2027-02-10") }), // del año siguiente
    item("b9", "8", { status: "Done", deadline: d("2026-05-01"), endDate: d("2026-12-08") }), // de otro proyecto
  ];
  const DOS = ELEMENTOS.slice(0, 2);

  it("anual: todo lo planeado hasta el 31-dic (también lo de antes) que ya debía cerrarse; real = lo cerrado de eso", () => {
    // planeados: 1, 2, 3, 4, 4a, 4b, 4c, 5, 6 = 9 · meta: 1, 2, 4a, 4b, 5, 6 = 6 · real: 1, 4a, 5, 6 = 4
    expect(metaAnual(DOS, proj, 2026, HOY)).toEqual({ planeados: 9, meta: 6, real: 4, pct: 4 / 6 });
  });
  it("todo lo planeado a la fecha cerrado → 100 %", () => {
    expect(metaAnual([ELEMENTOS[1]], proj, 2026, HOY).pct).toBe(1);
  });
  it("tablero de un año que aún no empieza: ya cuenta lo que arrancó antes", () => {
    expect(metaAnual(DOS, proj, 2027, HOY)).toEqual({ planeados: 10, meta: 6, real: 4, pct: 4 / 6 });
    expect(metaAnual(DOS, [item("b1", "x", { deadline: d("2027-03-01") })], 2027, HOY)).toEqual({ planeados: 1, meta: 0, real: 0, pct: null });
  });
  it("trimestre: sus tres meses; Q1 suma lo de antes del año", () => {
    // Q4 2026: 2, 3, 4, 4a, 4b, 4c = 6 planeados · meta: 2, 4a, 4b = 3 · real: 4a = 1
    expect(metaTrimestre(DOS, proj, 2026, 4, HOY)).toEqual({ planeados: 6, meta: 3, real: 1, pct: 1 / 3 });
    // Q1 2026: 1 (marzo) + 6 (2025) = 2 · ambos cerrados
    expect(metaTrimestre(DOS, proj, 2026, 1, HOY)).toEqual({ planeados: 2, meta: 2, real: 2, pct: 1 });
  });
  it("semana: los últimos 7 días (del 2 al 9 de diciembre)", () => {
    // 3 (vence hoy), 4a, 4b = 3 planeados · meta: 4a, 4b = 2 · real: 4a = 1
    expect(metaSemana(DOS, proj, HOY)).toEqual({ planeados: 3, meta: 2, real: 1, pct: 1 / 2 });
  });
  it("actividades cerradas en la semana: items por End Date y subitems por Actual End", () => {
    // 3 (04-dic), 4a (03-dic), 5 (08-dic); no 1 (marzo), ni 6/7 (sin cierre), ni 8 (otro proyecto)
    expect(completadasSemana(DOS, proj, HOY)).toBe(3);
  });
});
