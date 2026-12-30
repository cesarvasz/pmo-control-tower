import { describe, expect, it } from "vitest";
import type { ElementoPortafolio } from "@/lib/portafolio";
import type { BoardHealthData } from "@/lib/proj";
import type { ProjItem, ProjSubitem } from "@/types";
import type { RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";
import {
  avanceDeMeta, avancePrioridad, avanceVsPlanPrioridad, cerradosEnTiempoSemana, completadasSemana, conteoHitos, elementosDePrioridad,
  hitosPrioridad, metasKpiDe, pctDeMeta, pmsDePrioridad, resumenSemana, riesgosSemana, saludPrioridad, sinAtrasosComoCien, type MetaKpi,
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

describe("sinAtrasosComoCien (solo Prioridades)", () => {
  const base = { tipo: "proyecto", id: "b1", codigo: "PM-1", nombre: "", pm: "", clase: "A", uNeg: "", pais: "", healthIndex: null, salud: null, fase: "—", completo: false } as unknown as ElementoPortafolio;
  const h = (o: Partial<BoardHealthData>): Map<string, BoardHealthData> =>
    new Map([["b1", { ev: 0, pv: 0, ac: 0, scope: 100, spi: null, cpi: null, healthIndex: null, healthStatus: null, ...o }]]);
  it("sin EVM y sin atrasos → 100 %", () => {
    expect(sinAtrasosComoCien([base], h({}), [])[0].healthIndex).toBe(1);
  });
  it("con atraso (Scope 0) o SPI bajo, o con EVM propio → no se toca", () => {
    expect(sinAtrasosComoCien([base], h({ scope: 0 }), [])[0].healthIndex).toBeNull();
    expect(sinAtrasosComoCien([base], h({ spi: 0.5 }), [])[0].healthIndex).toBeNull();
    expect(sinAtrasosComoCien([{ ...base, healthIndex: 0.8 }], h({}), [])[0].healthIndex).toBe(0.8);
  });
  it("un item o subitem ATRASADO (aunque el EVM no lo vea) → no se toca", () => {
    const item = (o: Partial<ProjItem>) => ({ boardId: "b1", status: "Working on it", estado: "", deadline: null, subitems: [], ...o }) as unknown as ProjItem;
    const sub = { status: "Future Steps", estado: "ATRASADO", deadline: new Date(2026, 11, 15) } as unknown as ProjSubitem;
    expect(sinAtrasosComoCien([base], h({}), [item({ subitems: [sub] })])[0].healthIndex).toBeNull();
    expect(sinAtrasosComoCien([base], h({}), [item({ estado: "ATRASADO", deadline: new Date(2026, 11, 15) })])[0].healthIndex).toBeNull();
    expect(sinAtrasosComoCien([base], h({}), [item({ status: "Stuck" })])[0].healthIndex).toBeNull();
    // sin Limit Date, `estado` dice ATRASADO por defecto pero no venció; y un Done no cuenta
    expect(sinAtrasosComoCien([base], h({}), [item({ estado: "ATRASADO" })])[0].healthIndex).toBe(1);
    expect(sinAtrasosComoCien([base], h({}), [item({ status: "Done", estado: "ATRASADO", deadline: new Date(2026, 11, 15) })])[0].healthIndex).toBe(1);
    expect(sinAtrasosComoCien([base], h({}), [item({ boardId: "otro", estado: "ATRASADO", deadline: new Date(2026, 11, 15) })])[0].healthIndex).toBe(1); // atraso de otro proyecto
  });
  it("sin dato de salud del board → no se toca", () => {
    expect(sinAtrasosComoCien([base], new Map(), [])[0].healthIndex).toBeNull();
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
    item("b1", "pendiente", { tipo: "Hito", deadline: d("2026-12-16"), status: "Future Steps" }), // día 7: última de la ventana
    item("b1", "lejos", { tipo: "Hito", deadline: d("2026-12-17"), status: "Future Steps" }), // día 8: fuera (solo la próxima semana)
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

  it("solo Type «Hito» (items y subitems); atrasados primero, luego por fecha; la próxima semana y 7 días de cerrados", () => {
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

describe("avanceVsPlanPrioridad (el Avance vs Plan del Status Card)", () => {
  // Fechas lejanas: el avance planificado se mide contra el día real (calcPlannedProgress usa today()).
  const proj = [
    item("b1", "1", { status: "Done", deadline: d("2020-01-10") }),
    item("b1", "2", { status: "Working on it", deadline: d("2020-02-10") }), // ya debía estar cerrado
    item("b1", "3", { deadline: d("2099-01-10") }),
    item("b1", "4", { deadline: d("2099-02-10") }),
    item("b2", "5", { status: "Done", deadline: d("2020-01-10") }),
    item("b2", "6", { deadline: d("2099-01-10") }),
  ];
  it("un proyecto: real / plan y SPI, como su Status Card", () => {
    // b1: real 1/4 = 25 % · plan 2/4 = 50 % → SPI 0.5
    expect(avanceVsPlanPrioridad([ELEMENTOS[0]], proj)).toEqual({ real: 25, plan: 50, spi: 0.5 });
  });
  it("varios proyectos: promedia real y plan; el SPI sale de los promedios", () => {
    // b1 25/50 · b2 50/50 → real 37.5 → 38, plan 50, SPI 0.75
    expect(avanceVsPlanPrioridad(ELEMENTOS.slice(0, 2), proj)).toEqual({ real: 38, plan: 50, spi: 0.75 });
  });
  it("sin plan a la fecha → SPI null; sin proyectos con actividades (o solo PML) → null", () => {
    expect(avanceVsPlanPrioridad([ELEMENTOS[0]], [item("b1", "x", { deadline: d("2099-01-01") })])).toEqual({ real: 0, plan: 0, spi: null });
    expect(avanceVsPlanPrioridad([ELEMENTOS[2], ELEMENTOS[3]], proj)).toBeNull();
  });
});

describe("metasKpiDe (datos fijos mientras no hay fuente)", () => {
  it("Aduana 2027: anual % DUCAs sin intervención humana ≥ 50 %; Q1 100 DUCAs; actual 0", () => {
    const m = metasKpiDe(" ADUANA ", 2027);
    expect(m?.anual).toEqual({ indicador: "% DUCAs sin intervención humana", medida: "porcentaje", meta: 0.5, metaTexto: "≥ 50 %", actual: 0 });
    expect(m?.trimestres[1]).toMatchObject({ medida: "cantidad", unidad: "DUCAs", meta: 100, metaTexto: "100 DUCAs", actual: 0 });
    expect(m?.trimestres[2]).toBeUndefined();
    expect(pctDeMeta(m!.trimestres[1]!)).toBe(0);
  });
  it("el % de la tarjeta: el valor si la meta es un %, el avance (actual ÷ meta) si es una cantidad", () => {
    const pct: MetaKpi = { indicador: "x", medida: "porcentaje", meta: 0.5, metaTexto: "≥ 50 %", actual: 0.2 };
    const cant: MetaKpi = { indicador: "x", medida: "cantidad", unidad: "DUCAs", meta: 100, metaTexto: "100 DUCAs", actual: 35 };
    expect(pctDeMeta(pct)).toBe(0.2);
    expect(avanceDeMeta(pct)).toBeCloseTo(0.4);
    expect(pctDeMeta(cant)).toBeCloseTo(0.35);
    expect(avanceDeMeta(cant)).toBeCloseTo(0.35);
    expect(avanceDeMeta({ ...cant, actual: 140 })).toBe(1); // la barra topa en 100 %
    expect(pctDeMeta({ ...cant, actual: null })).toBeNull();
  });
  it("FI BackOffice 2027: anual reducción de horas extras SIN meta todavía; Q1 40 clientes con FactFast; actual 0", () => {
    const m = metasKpiDe("FI BackOffice", 2027);
    expect(m?.anual).toMatchObject({ medida: "porcentaje", meta: null, metaTexto: "por definir", actual: 0 });
    expect(pctDeMeta(m!.anual!)).toBe(0);
    expect(avanceDeMeta(m!.anual!)).toBe(0); // sin meta, la barra queda vacía
    expect(m?.trimestres[1]).toMatchObject({ medida: "cantidad", unidad: "clientes", meta: 40, metaTexto: "40 clientes", actual: 0 });
    expect(pctDeMeta(m!.trimestres[1]!)).toBe(0);
    expect(avanceDeMeta({ ...m!.trimestres[1]!, actual: 10 })).toBeCloseTo(0.25);
  });
  it("Air & Sea 2027: dos metas anuales (liberación naviera sin meta, recompra 10 % de Files); Q1 33 % de satisfacción; actual 0", () => {
    const m = metasKpiDe("Air & Sea", 2027);
    expect(m?.anual).toMatchObject({ indicador: "% de liberación naviera a tiempo", medida: "porcentaje", meta: null, actual: 0 });
    expect(m?.anual2).toEqual({ indicador: "% de Files con recompra", medida: "porcentaje", meta: 0.1, metaTexto: "10 %", actual: 0 });
    expect(m?.trimestres[1]).toEqual({ indicador: "% de satisfacción del cliente", medida: "porcentaje", meta: 0.33, metaTexto: "33 %", actual: 0 });
    expect(pctDeMeta(m!.trimestres[1]!)).toBe(0);
    expect(avanceDeMeta({ ...m!.anual2!, actual: 0.05 })).toBeCloseTo(0.5);
    expect(metasKpiDe("Aduana", 2027)?.anual2).toBeUndefined(); // las demás siguen con la tarjeta de la semana
  });
  it("una cantidad sin meta: sin % de avance", () => {
    const sinMeta: MetaKpi = { indicador: "x", medida: "cantidad", unidad: "clientes", meta: null, metaTexto: "por definir", actual: 5 };
    expect(pctDeMeta(sinMeta)).toBeNull();
    expect(avanceDeMeta(sinMeta)).toBe(0);
  });
  it("otra prioridad u otro año → sin metas", () => {
    expect(metasKpiDe("Road", 2027)).toBeNull();
    expect(metasKpiDe("Aduana", 2028)).toBeNull();
  });
});

describe("actividades cerradas en la semana (items y subitems, sin importar el Type)", () => {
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

  it("actividades cerradas en la semana: items por End Date y subitems por Actual End", () => {
    // 3 (04-dic), 4a (03-dic), 5 (08-dic); no 1 (marzo), ni 6/7 (sin cierre), ni 8 (otro proyecto)
    expect(completadasSemana(DOS, proj, HOY)).toBe(3);
  });
});

describe("meta de la semana: actividades e hitos cerrados a tiempo", () => {
  const sub = (id: string, o: Partial<ProjSubitem> = {}) => ({
    id, name: `Sub ${id}`, pmsId: "", status: "Future Steps", person: "", responsible: "", developer: "", tld: "",
    deadline: null, estado: "EN TIEMPO", startDate: null, actualEnd: null, newLimitDate: null, entrega: null, cost: 0, benefit: 0, ...o,
  }) as ProjSubitem;
  const proj = [
    item("b1", "a-tiempo", { tipo: "Hito", status: "Done", endDate: d("2026-12-04"), entrega: "on-time" }),
    item("b1", "tarde", { status: "Done", endDate: d("2026-12-08"), entrega: "late" }),
    item("b1", "viejo", { status: "Done", endDate: d("2026-12-01"), entrega: "on-time" }), // hace 8 días: fuera
    item("b1", "limite", { status: "Done", endDate: d("2026-12-02"), entrega: "on-time" }), // hace 7 días: entra
    item("b1", "sin-limit", { status: "Done", endDate: d("2026-12-08"), entrega: null }), // sin Limit Date no se sabe
    item("b2", "E1", {
      subitems: [
        sub("s-ok", { status: "Done", actualEnd: d("2026-12-09"), entrega: "on-time" }),
        sub("s-tarde", { status: "Done", actualEnd: d("2026-12-09"), entrega: "late" }),
      ],
    }),
    item("b9", "ajeno", { status: "Done", endDate: d("2026-12-08"), entrega: "on-time" }), // de otro proyecto
  ];

  it("items por End Date y subitems por Actual End, solo los Done a más tardar en su Limit Date, en los últimos 7 días", () => {
    // a-tiempo, limite y s-ok
    expect(cerradosEnTiempoSemana(ELEMENTOS, proj, HOY)).toBe(3);
    expect(cerradosEnTiempoSemana([], proj, HOY)).toBe(0);
  });
});

describe("meta de la semana: riesgos vencidos y cerrados a tiempo", () => {
  const r = (estado: RiesgoPrioridad["estado"], fechaPlan: string | null, fechaReal: string | null) => ({ estado, fechaPlan, fechaReal });

  it("vencidos: abiertos con la fecha planificada pasada y sin fecha real, aunque hayan vencido hace semanas", () => {
    const rs = [r("Identificado", "2026-11-01", null), r("En mitigación", "2026-12-08", null), r("En mitigación", "2026-12-09", null),
      r("Identificado", null, null), r("Mitigado", "2026-12-01", null), r("Materializado", "2026-12-01", null)];
    expect(riesgosSemana(rs, "2026-12-09")).toEqual({ vencidos: 2, cerradosEnTiempo: 0 });
  });

  it("cerrados a tiempo: Mitigado o Cerrado con fecha real en los últimos 7 días y no después de la planificada", () => {
    const rs = [
      r("Mitigado", "2026-12-10", "2026-12-05"), // a tiempo
      r("Cerrado", "2026-12-04", "2026-12-04"), // el mismo día: a tiempo
      r("Cerrado", null, "2026-12-02"), // sin fecha planificada, hace 7 días: a tiempo
      r("Mitigado", "2026-12-03", "2026-12-06"), // tarde
      r("Cerrado", "2026-12-10", "2026-12-01"), // hace 8 días: fuera de la semana
      r("Materializado", "2026-12-10", "2026-12-05"), // el riesgo pasó: no es un cierre a tiempo
      r("Cerrado", "2026-12-10", null), // sin fecha real no se sabe cuándo se cerró
    ];
    expect(riesgosSemana(rs, "2026-12-09")).toEqual({ vencidos: 0, cerradosEnTiempo: 3 });
  });

  it("la semana cruza el cambio de año sin problema", () => {
    expect(riesgosSemana([r("Cerrado", "2027-01-05", "2026-12-28")], "2027-01-03")).toEqual({ vencidos: 0, cerradosEnTiempo: 1 });
  });
});
