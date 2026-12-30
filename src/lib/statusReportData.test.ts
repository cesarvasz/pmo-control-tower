import { describe, it, expect } from "vitest";
import { buildStatusReportData, buildStatusReportDataForBoard, shortPhaseName } from "./statusReportData";
import { buildProjectSummary } from "./projSummary";
import { deriveBoardHealth, calcBoardMetrics } from "./proj";
import { today } from "./business";
import { evaluarStepAtraso, evaluarHitosAtraso, type StepAtraso } from "./projSummary";
import type { ProjBoard, ProjItem, ProjSubitem } from "@/types";

const sub = (o: Partial<ProjSubitem>): ProjSubitem =>
  ({ status: "", estado: "EN TIEMPO", deadline: null, actualEnd: null, entrega: null, startDate: null, ...o }) as ProjSubitem;
const item = (o: Partial<ProjItem>): ProjItem =>
  ({ subitems: [], status: "", estado: "EN TIEMPO", deadline: null, endDate: null, startDate: null, entrega: null, grupo: "Fase", responsible: "", ...o }) as ProjItem;
const board = (o: Partial<ProjBoard>): ProjBoard =>
  ({ id: "b1", name: "PM-012 · DUCAfast Reg", pm: "David", sponsor: "Patricia", cku: "Victoria", estrategia: "DUCAFAST", ...o }) as ProjBoard;

const daysFromToday = (n: number): Date => { const d = today(); d.setDate(d.getDate() + n); return d; };
const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

describe("shortPhaseName", () => {
  it("toma la parte ANTES del primer ' | '", () => {
    expect(shortPhaseName("Valuación | Formulación del proyecto")).toBe("Valuación");
    expect(shortPhaseName("Launch | Lanzamiento")).toBe("Launch");
    expect(shortPhaseName("Sin separador")).toBe("Sin separador");
  });
});

describe("buildStatusReportData", () => {
  const items: ProjItem[] = [
    item({ id: "v1", grupo: "Valuación | Formulación del proyecto", status: "Done", deadline: daysFromToday(-40), endDate: daysFromToday(-40) }),
    item({ id: "a1", grupo: "Aprobación | Value Gate", status: "Working on it", deadline: daysFromToday(10) }),
    item({
      id: "L1", name: "MESA 2 · GT", grupo: "Launch | Lanzamiento", responsible: "Victoria Escobar",
      startDate: daysFromToday(-30),
      subitems: [
        sub({ id: "L1a", status: "Done", deadline: daysFromToday(-10), actualEnd: daysFromToday(-8) }),
        sub({ id: "L1b", status: "Stuck", estado: "ATRASADO", deadline: daysFromToday(-11) }),
      ],
    }),
    item({
      id: "L2", name: "DucaFast · HN", grupo: "Launch | Lanzamiento", responsible: "Victoria Escobar",
      startDate: daysFromToday(-20), deadline: daysFromToday(20), status: "Working on it",
    }),
  ];

  const summary = buildProjectSummary(items);
  const health = deriveBoardHealth(calcBoardMetrics(items, {}));
  const atrasos = items
    .filter((it) => it.grupo.toLowerCase().startsWith("launch"))
    .map((it) => evaluarStepAtraso(it, today()))
    .filter((x): x is StepAtraso => x !== null);
  const responsabilidadAtraso = [{ label: "CKU", pct: 100 }];
  const atrasoDetalles = { L1: { responsable: "CKU", motivo: "Aduana pendiente" } };

  const data = buildStatusReportData({
    board: board({}), code: "PM-012", name: "DUCAfast Reg",
    summary, health, atrasos, atrasoDetalles, responsabilidadAtraso,
    avancePlanificado: 28, valorProyecto: 22503, roi: 83345, payback: 0,
    now: today().getTime(),
  });

  it("encabezado y KPIs con el formato del spec", () => {
    expect(data.project).toMatchObject({ id: "PM-012", name: "DUCAfast Reg", pm: "David", cku: "Victoria" });
    expect(data.avance_real).toMatch(/%$/);
    expect(data.avance_plan).toBe("28%");
    expect(data.roi).toBe("83,345%");
    expect(data.payback).toBe("0.0 meses");
    expect(data.valor_generado).toBe("$22,503");
    expect(["good", "warn", "crit", "neutral"]).toContain(data.salud_tone);
  });

  it("stepper VALOR: banda actual + Launch marcada como atrasada", () => {
    expect(["V", "A", "L", "O", "R"]).toContain(data.current_band);
    expect(data.late_bands).toContain("L");
  });

  it("Gantt: fases de nivel 0 con banda + Launch expandida en steps indentados", () => {
    const top = data.phases.filter((p) => p.indent === 0);
    const steps = data.phases.filter((p) => p.indent === 1);
    expect(top.map((p) => p.name)).toContain("Valuación");
    expect(top.find((p) => p.name === "Launch")?.band).toBe("L");
    expect(steps.map((p) => p.name)).toEqual(expect.arrayContaining(["MESA 2 · GT", "DucaFast · HN"]));
    // Desde el 2026-12-30 la fila del entregable muestra SU status del tablero, no uno deducido de sus actividades: MESA 2
    // no tiene status (A futuro) aunque una actividad esté en Stuck (esa sale Atrasada al expandirlo y en Causas de atraso).
    expect(steps.find((p) => p.name === "MESA 2 · GT")).toMatchObject({ status: "future", state: "A futuro" });
  });

  it("Causas de atraso: usa 'actividad(es)', nunca 'hito'", () => {
    expect(data.atrasos.length).toBeGreaterThan(0);
    for (const a of data.atrasos) {
      expect(a.actividades).toMatch(/actividad(es)?/);
      expect(a.actividades).not.toMatch(/hito/i);
    }
    const mesa2 = data.atrasos.find((a) => a.hito === "MESA 2 · GT")!;
    expect(mesa2.resp).toBe("CKU");
    expect(mesa2.motivo).toBe("Aduana pendiente");
    expect(mesa2.actividades).toContain("Stuck");
    expect(mesa2.fase).toBe("Launch"); // shortPhaseName("Launch | Lanzamiento")
  });

  it("Causas de atraso: migra el `responsable` legacy a un tramo del reparto", () => {
    const mesa2 = data.atrasos.find((a) => a.hito === "MESA 2 · GT")!;
    expect(mesa2.reparto.map((r) => r.resp)).toEqual(["CKU"]);
    expect(mesa2.reparto[0].dias).toBe(mesa2.diasNum);
    expect(mesa2.reparto[0].tone).toBe("blue"); // CKU → slot fijo "blue"
  });

  it("resp_dist refleja responsabilidadAtraso con color fijo por rol", () => {
    expect(data.resp_dist).toEqual([{ label: "CKU", value: 100, color: "blue" }]);
  });

  it("cku_dist reparte el % de CKU (sobre el total del proyecto) por el 'A cargo' (acargo) del entregable", () => {
    // único atraso del proyecto, todo atribuido a CKU → 100% del proyecto.
    expect(data.cku_dist).toEqual([{ label: "Victoria Escobar", value: 100, color: "blue" }]);
  });

  it("fechas del timeline en YYYY-MM-DD", () => {
    expect(data.timeline_start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.timeline_end).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

// Plantilla vieja: existe el step "Desarrollo por iteraciones..." en Fase 3 —
// activa el Gantt por Limit Date (fases 1/2/4/5) y los hitos como entregables
// (ver rowRange/fase3EntregableStatus en statusReportData.ts).
describe("buildStatusReportData — plantilla vieja (fases por Limit Date, Fase 3 = hitos)", () => {
  const items: ProjItem[] = [
    item({ id: "v1", grupo: "Valuación | Formulación del proyecto", status: "Done", deadline: daysFromToday(-60) }),
    item({ id: "v2", grupo: "Valuación | Formulación del proyecto", status: "Done", deadline: daysFromToday(-50) }),
    item({ id: "a1", grupo: "Aprobación | Value Gate", status: "Done", deadline: daysFromToday(-40) }),
    item({ id: "a2", grupo: "Aprobación | Value Gate", status: "Done", deadline: daysFromToday(-38) }),
    // Fase 3: 4 checkpoints — solo "Desarrollo por iteraciones..." importa.
    item({ id: "analisis", name: "Analisis técnico", grupo: "Launch | Desarrollo", status: "Done", deadline: daysFromToday(-35) }),
    item({ id: "vgbc", name: "Value Gate (BC)", grupo: "Launch | Desarrollo", status: "Done", deadline: daysFromToday(-35) }),
    item({ id: "agenda", name: "Agenda BAT/UAT CKU", grupo: "Launch | Desarrollo", status: "Done", deadline: daysFromToday(-35) }),
    item({
      id: "desarrollo", name: "Desarrollo por iteraciones (Hitos) / Entrega CKU", grupo: "Launch | Desarrollo",
      status: "Working on it", responsible: "PM Step",
      subitems: [
        sub({ id: "h1", name: "Entregable 1", status: "Done", deadline: daysFromToday(-20), actualEnd: daysFromToday(-18) }),
        sub({ id: "h2", name: "Entregable 2", status: "Working on it", estado: "EN TIEMPO", deadline: daysFromToday(10) }),
        sub({ id: "h3", name: "Entregable 3", status: "Future Steps", estado: "EN TIEMPO", deadline: daysFromToday(30) }),
        sub({ id: "h4", name: "Entregable atrasado", status: "Working on it", estado: "ATRASADO", deadline: daysFromToday(-5) }),
      ],
    }),
    // o1/o2 tienen hitos con Limit Date MUY fuera de [35,50] a propósito: la
    // fecha de la fase debe salir del item (deadline), no de estos hitos.
    item({
      id: "o1", grupo: "Operación | Implementación", status: "Working on it", deadline: daysFromToday(35),
      subitems: [sub({ id: "o1h1", status: "Done", deadline: daysFromToday(-90) }), sub({ id: "o1h2", status: "Working on it", deadline: daysFromToday(200) })],
    }),
    item({ id: "o2", grupo: "Operación | Implementación", status: "Working on it", deadline: daysFromToday(50) }),
    // Fase 5: "Cierre VMO..." fija el fin, NO el máximo (r1 vence después y se ignora).
    item({ id: "r0", name: "Kickoff de cierre", grupo: "Revisión | Cierre ROI", status: "Working on it", deadline: daysFromToday(20) }),
    item({ id: "r1", name: "Otro trámite administrativo", grupo: "Revisión | Cierre ROI", status: "Working on it", deadline: daysFromToday(90) }),
    item({ id: "cierre", name: "Cierre VMO (OP) del proyecto", grupo: "Revisión | Cierre ROI", status: "Working on it", deadline: daysFromToday(50) }),
    // Item administrativo tardío (real en PM-007: "VPA recopila datos a 90
    // días...") — su Limit Date NO debe estirar el eje de meses, ya que la
    // barra de Fase 5 termina en "cierre" (+50), no en este (+400).
    item({ id: "r2", name: "VPA recopila datos a 90 días", grupo: "Revisión | Cierre ROI", status: "Future Steps", deadline: daysFromToday(400) }),
  ];

  const summary = buildProjectSummary(items);
  const health = deriveBoardHealth(calcBoardMetrics(items, {}));
  const t = today();
  const desarrollo = items.find((it) => it.id === "desarrollo")!;
  const atrasos = evaluarHitosAtraso(desarrollo, t);

  const data = buildStatusReportData({
    board: board({}), code: "PM-007", name: "VOLT",
    summary, health, atrasos, atrasoDetalles: {}, responsabilidadAtraso: [],
    avancePlanificado: 50, valorProyecto: null, roi: null, payback: null,
    now: t.getTime(),
  });

  const top = () => data.phases.filter((p) => p.indent === 0);
  const hitos = () => data.phases.filter((p) => p.indent === 1);

  it("fases 1/2/4 (V/A/O): start = min Limit Date, due = max Limit Date de sus ITEMS — ignora hitos de o1 (-90/+200)", () => {
    expect(top().find((p) => p.name === "Valuación")).toMatchObject({ start: ymd(daysFromToday(-60)), due: ymd(daysFromToday(-50)) });
    expect(top().find((p) => p.name === "Aprobación")).toMatchObject({ start: ymd(daysFromToday(-40)), due: ymd(daysFromToday(-38)) });
    expect(top().find((p) => p.name === "Operación")).toMatchObject({ start: ymd(daysFromToday(35)), due: ymd(daysFromToday(50)) });
  });

  it("fase 5 (Revisión): due = Limit Date de \"Cierre VMO (OP) del proyecto\", NO el máximo de la fase", () => {
    const revision = top().find((p) => p.name === "Revisión")!;
    expect(revision.start).toBe(ymd(daysFromToday(20))); // r0, el más temprano
    expect(revision.due).toBe(ymd(daysFromToday(50)));   // cierre, NO r1 (+90)
  });

  it("el eje de meses NO se estira por r2 (+400 días) — solo cubre lo que de verdad se dibuja", () => {
    // Ninguna barra visible pasa de "cierre" (+50); timeline_end debe quedar
    // cerca de ahí, muy lejos de r2 (+400, ~13 meses después).
    const diffDays = (new Date(data.timeline_end).getTime() - daysFromToday(50).getTime()) / 86_400_000;
    expect(diffDays).toBeLessThan(62); // a lo sumo el redondeo al mes siguiente, muy lejos de los +400 de r2
  });

  it("Fase 3: un rombo por hito de \"Desarrollo por iteraciones...\", posicionado por su Limit Date", () => {
    expect(hitos().map((p) => p.name)).toEqual(expect.arrayContaining(["Entregable 1", "Entregable 2", "Entregable 3", "Entregable atrasado"]));
    expect(hitos().find((p) => p.name === "Entregable 1")?.milestone).toBe(ymd(daysFromToday(-20))); // Limit Date, no Actual End (-18)
  });

  it("estado de cada hito: status crudo de Monday → color, salvo que esté vencido (siempre Atrasada)", () => {
    expect(hitos().find((p) => p.name === "Entregable 1")).toMatchObject({ status: "done", state: "Completada" });
    expect(hitos().find((p) => p.name === "Entregable 2")).toMatchObject({ status: "current", state: "En curso" });
    expect(hitos().find((p) => p.name === "Entregable 3")).toMatchObject({ status: "future", state: "A futuro" });
    // "Entregable atrasado" está "Working on it" mas vencido → Atrasada, no "En curso".
    expect(hitos().find((p) => p.name === "Entregable atrasado")).toMatchObject({ status: "late", state: "Atrasada" });
  });

  it("Causas de atraso: una fila por hito atrasado (no una por checkpoint)", () => {
    expect(data.atrasos.map((a) => a.hito)).toEqual(["Entregable atrasado"]);
    expect(data.atrasos[0].acargo).toBe("PM Step");
  });
});

// "Pendiente" (gris) solo si YA arrancó algo dentro de la fila de una fase
// SECUENCIAL (Valuación/Aprobación/Revisión); si NADA arrancó es "A futuro"
// (azul). Fase 4 (Operación) es "paralela" — ver el describe de abajo.
describe("buildStatusReportData — Pendiente vs A futuro (fases secuenciales)", () => {
  const items: ProjItem[] = [
    item({ id: "v1", grupo: "Valuación | Formulación del proyecto", status: "Done", deadline: daysFromToday(-40) }),
    item({ id: "a1", grupo: "Aprobación | Value Gate", status: "Done", deadline: daysFromToday(-20) }),
    item({ id: "a2", grupo: "Aprobación | Value Gate", status: "Working on it", deadline: daysFromToday(10) }),
    item({ id: "l1", grupo: "Launch | Desarrollo", status: "Future Steps", deadline: daysFromToday(60) }),
    item({ id: "r1", grupo: "Revisión | Cierre ROI", status: "Working on it", deadline: daysFromToday(90) }),
  ];
  const summary = buildProjectSummary(items);
  const health = deriveBoardHealth(calcBoardMetrics(items, {}));
  const data = buildStatusReportData({
    board: board({}), code: "PM-X", name: "X proyecto",
    summary, health, atrasos: [], atrasoDetalles: {}, responsabilidadAtraso: [],
    avancePlanificado: 50, valorProyecto: null, roi: null, payback: null,
    now: today().getTime(),
  });
  const top = data.phases.filter((p) => p.indent === 0);

  it("la fase actual (primera incompleta) → En curso", () => {
    expect(top.find((p) => p.name === "Aprobación")).toMatchObject({ status: "current", state: "En curso" });
  });

  it("una fase secuencial con avance pero que no es la actual → Pendiente (gris), pending_progress", () => {
    expect(top.find((p) => p.name === "Revisión")).toMatchObject({ status: "pending_progress", state: "Pendiente" });
  });

  it("una fase donde NADA arrancó todavía → A futuro (azul), status future", () => {
    expect(top.find((p) => p.name === "Launch")).toMatchObject({ status: "future", state: "A futuro" });
  });
});

// Fase 4 (Operación), como Fase 3: "paralela" — En curso para cualquier avance
// real, aunque otra fase (Aprobación) sea la que hoy bloquea el proyecto.
describe("buildStatusReportData — Fase 4 (Operación) también es 'paralela'", () => {
  const items: ProjItem[] = [
    item({ id: "a1", grupo: "Aprobación | Value Gate", status: "Working on it", deadline: daysFromToday(10) }),
    item({ id: "o1", grupo: "Operación | Implementación", status: "Working on it", deadline: daysFromToday(30) }),
  ];
  const summary = buildProjectSummary(items);
  const health = deriveBoardHealth(calcBoardMetrics(items, {}));
  const data = buildStatusReportData({
    board: board({}), code: "PM-Z", name: "Z proyecto",
    summary, health, atrasos: [], atrasoDetalles: {}, responsabilidadAtraso: [],
    avancePlanificado: 50, valorProyecto: null, roi: null, payback: null,
    now: today().getTime(),
  });
  const top = data.phases.filter((p) => p.indent === 0);

  it("Aprobación es la que bloquea → En curso", () => {
    expect(top.find((p) => p.name === "Aprobación")).toMatchObject({ status: "current", state: "En curso" });
  });

  it("Operación tiene avance real pero NO es la que bloquea → también En curso, no Pendiente", () => {
    expect(top.find((p) => p.name === "Operación")).toMatchObject({ status: "current", state: "En curso" });
  });
});

// Fase 3, plantilla NUEVA: a diferencia de las 5 fases, "En curso" no se
// reserva para el único entregable que bloquea — varios pueden avanzar en
// paralelo, y todos los que tengan avance real deben verse "En curso".
describe("buildStatusReportData — Fase 3 plantilla nueva: varios entregables 'En curso' en paralelo", () => {
  const items: ProjItem[] = [
    item({
      id: "poc", name: "POC", grupo: "Launch | Lanzamiento", status: "Working on it",
      subitems: [sub({ id: "h1", status: "Working on it", deadline: daysFromToday(10) })],
    }),
    item({
      // MESA 2 también tiene avance real, pero POC (arriba) es el primer
      // incompleto → MESA 2 NO es "la fase actual" bajo el criterio viejo.
      id: "mesa2", name: "MESA 2 · GT", grupo: "Launch | Lanzamiento", status: "Working on it",
      subitems: [sub({ id: "h2", status: "Working on it", deadline: daysFromToday(15) })],
    }),
    item({
      id: "xd", name: "xDocking", grupo: "Launch | Lanzamiento", status: "Future Steps",
      subitems: [sub({ id: "h3", status: "Future Steps", deadline: daysFromToday(30) })],
    }),
  ];
  const summary = buildProjectSummary(items);
  const health = deriveBoardHealth(calcBoardMetrics(items, {}));
  const data = buildStatusReportData({
    board: board({}), code: "PM-Y", name: "Y proyecto",
    summary, health, atrasos: [], atrasoDetalles: {}, responsabilidadAtraso: [],
    avancePlanificado: 50, valorProyecto: null, roi: null, payback: null,
    now: today().getTime(),
  });
  const steps = data.phases.filter((p) => p.indent === 1);

  it("POC (la que bloquea) → En curso", () => {
    expect(steps.find((p) => p.name === "POC")).toMatchObject({ status: "current", state: "En curso" });
  });

  it("MESA 2 (avance real, pero NO es la que bloquea) → también En curso, no Pendiente", () => {
    expect(steps.find((p) => p.name === "MESA 2 · GT")).toMatchObject({ status: "current", state: "En curso" });
  });

  it("xDocking (nada arrancó) → A futuro", () => {
    expect(steps.find((p) => p.name === "xDocking")).toMatchObject({ status: "future", state: "A futuro" });
  });
});

// El Gantt abre la Fase 3 en sus entregables y los lista alfabéticamente (A→Z), no por fecha ni por orden de Monday.
describe("buildStatusReportData — Fase 3: los entregables salen en orden alfabético", () => {
  const build = (items: ProjItem[]) => {
    const summary = buildProjectSummary(items);
    const health = deriveBoardHealth(calcBoardMetrics(items, {}));
    return buildStatusReportData({
      board: board({}), code: "PM-Y", name: "Y proyecto",
      summary, health, atrasos: [], atrasoDetalles: {}, responsabilidadAtraso: [],
      avancePlanificado: 50, valorProyecto: null, roi: null, payback: null,
      now: today().getTime(),
    }).phases.filter((p) => p.indent === 1).map((p) => p.name);
  };

  it("plantilla nueva: los entregables salen de la A a la Z, sin importar fechas ni el orden en Monday", () => {
    const items = [
      item({ id: "z", name: "Zeta", grupo: "Launch | Lanzamiento", status: "Working on it", startDate: daysFromToday(20), deadline: daysFromToday(40) }),
      item({ id: "a", name: "Alfa", grupo: "Launch | Lanzamiento", status: "Working on it", startDate: daysFromToday(-10), deadline: daysFromToday(10) }),
      item({ id: "m", name: "Medio", grupo: "Launch | Lanzamiento", status: "Future Steps", startDate: daysFromToday(5), deadline: daysFromToday(30) }),
      item({ id: "s", name: "Sin fecha", grupo: "Launch | Lanzamiento", status: "Future Steps" }),
    ];
    expect(build(items)).toEqual(["Alfa", "Medio", "Sin fecha", "Zeta"]);
  });

  it("plantilla vieja: los hitos de «Desarrollo por iteraciones» salen en orden alfabético", () => {
    const items = [
      item({
        id: "dev", name: "Desarrollo por iteraciones (Hitos) / Entrega CKU", grupo: "Launch | Desarrollo", status: "Working on it",
        subitems: [
          sub({ id: "h2", name: "Hito 2", status: "Future Steps", startDate: daysFromToday(30), deadline: daysFromToday(40) }),
          sub({ id: "h1", name: "Hito 1", status: "Working on it", startDate: daysFromToday(-5), deadline: daysFromToday(10) }),
          sub({ id: "h3", name: "Hito 3", status: "Future Steps", startDate: daysFromToday(10), deadline: daysFromToday(20) }),
        ],
      }),
    ];
    expect(build(items)).toEqual(["Hito 1", "Hito 2", "Hito 3"]);
  });
});

// Un solo entregable en Fase 3: el Status Card normal no lo abre (repetiría la fila de la fase); /cpm sí (siempreEntregables),
// porque ahí el CKU ve solo el suyo y sin esa fila no se ve el entregable ni se abren sus actividades.
describe("buildStatusReportData — Fase 3 con un solo entregable", () => {
  const items = [item({ id: "e1", name: "E1 POC", grupo: "Lanzamiento", status: "Working on it",
    subitems: [sub({ id: "a1", status: "Working on it", deadline: daysFromToday(10) })] })];
  const build = (siempreEntregables?: boolean) => buildStatusReportData({
    board: board({}), code: "PM-Y", name: "Y proyecto",
    summary: buildProjectSummary(items), health: deriveBoardHealth(calcBoardMetrics(items, {})),
    atrasos: [], atrasoDetalles: {}, responsabilidadAtraso: [],
    avancePlanificado: 50, valorProyecto: null, roi: null, payback: null,
    now: today().getTime(), siempreEntregables,
  }).phases.filter((p) => p.indent === 1);

  it("por defecto no saca la fila del entregable", () => {
    expect(build()).toEqual([]);
  });

  it("con siempreEntregables sale el entregable, con su item para abrir las actividades", () => {
    expect(build(true)).toMatchObject([{ name: "E1 POC", itemId: "e1", status: "current" }]);
  });
});

// Valor generado y ROI: salen de Costo $ y del Beneficio $ declarado. PM-015 no los muestra (decisión del usuario).
describe("buildStatusReportDataForBoard — Valor generado y ROI", () => {
  // Business Case validado por el VPA con Beneficio $1,000 y Costo $100, más $200 de costo en Launch: Costo total $300.
  const items = [
    item({ id: "bc", name: "Kick Off Project Meeting (Entregable Business Case redactado)", grupo: "Valuación | Formulación del proyecto", status: "Done", cost: 100, benefit: 1000, deadline: daysFromToday(-30), endDate: daysFromToday(-30) }),
    item({ id: "val", name: "VPA VALIDADO (Entregable Business Case validado por VPA)", grupo: "Valuación | Formulación del proyecto", status: "Done", cost: 0, benefit: 0, deadline: daysFromToday(-25), endDate: daysFromToday(-25) }),
    item({ id: "x1", name: "Alcance", grupo: "Launch | Lanzamiento", status: "Working on it", cost: 200, deadline: daysFromToday(10) }),
  ];
  const construir = (nombre: string, extra: Partial<ProjBoard> = {}) =>
    buildStatusReportDataForBoard({ board: board({ name: nombre, ...extra }), items, now: today().getTime() });

  it("un proyecto normal muestra Valor generado (Beneficio − Costo) y ROI", () => {
    const d = construir("PM-099 | Otro");
    expect(d.valor_generado).toBe("$700");
    expect(d.roi).toBe("233%");
  });

  it("PM-015 deja Valor generado y ROI en «—» aunque tenga Beneficio y Costo", () => {
    const d = construir("PM-015 | Gacela 100% SV");
    expect(d.valor_generado).toBe("—");
    expect(d.roi).toBe("—");
    expect(d.roi_sub).toBe("");
    expect(d.payback).toBe("—");
  });

  it("un SoftSaving también los deja en «—»", () => {
    const d = construir("PM-098 | Soft", { benefitType: "SoftSaving" });
    expect([d.valor_generado, d.roi]).toEqual(["—", "—"]);
  });
});

// Solo Fase 3 (Launch) recibe responsable/reparto en "Causas de atraso" —
// Operación (Fase 4), Revisión (Fase 5), Valuación y Aprobación quedan fuera
// del todo, aunque tengan items atrasados/Stuck: no se les asigna responsable.
describe("buildStatusReportDataForBoard — Operación/Revisión NO cuentan como atraso", () => {
  it("un checkpoint atrasado en Operación no aparece en 'Causas de atraso', aunque no haya nada atrasado en Launch", () => {
    const items: ProjItem[] = [
      item({ id: "v1", name: "Kick Off Project Meeting", grupo: "Valuación | Formulación del proyecto", status: "Done", deadline: daysFromToday(-40), endDate: daysFromToday(-40) }),
      item({ id: "o1", name: "BAT CKU", grupo: "Operación | Implementación", status: "Working on it", estado: "ATRASADO", deadline: daysFromToday(-6) }),
      item({ id: "l1", name: "MESA 2 · GT", grupo: "Launch | Lanzamiento", status: "Working on it", deadline: daysFromToday(10) }),
    ];
    const data = buildStatusReportDataForBoard({ board: board({}), items, now: today().getTime() });
    expect(data.atrasos).toHaveLength(0);
  });

  it("un checkpoint atrasado en Revisión tampoco cuenta", () => {
    const items: ProjItem[] = [
      item({ id: "r1", name: "Informe ejecutivo de valor", grupo: "Revisión | Cierre ROI", status: "Working on it", estado: "ATRASADO", deadline: daysFromToday(-12) }),
    ];
    const data = buildStatusReportDataForBoard({ board: board({}), items, now: today().getTime() });
    expect(data.atrasos).toHaveLength(0);
  });

  it("los atrasos de Launch (Fase 3) siguen apareciendo con normalidad, aunque también haya atraso en Operación", () => {
    const items: ProjItem[] = [
      item({ id: "o1", name: "BAT CKU", grupo: "Operación | Implementación", status: "Working on it", estado: "ATRASADO", deadline: daysFromToday(-3) }),
      item({ id: "l1", name: "MESA 2 · GT", grupo: "Launch | Lanzamiento", status: "Working on it", estado: "ATRASADO", deadline: daysFromToday(-10) }),
    ];
    const data = buildStatusReportDataForBoard({ board: board({}), items, now: today().getTime() });
    expect(data.atrasos.map((a) => a.hito)).toEqual(["MESA 2 · GT"]);
    expect(data.atrasos[0].fase).toBe("Launch");
  });
});

// CKU es un rol/departamento con varias personas distintas — cku_dist reparte
// el % de CKU (sobre el total del PROYECTO, mismo denominador que resp_dist)
// entre los nombres de "A cargo" de cada entregable atribuido a CKU.
describe("buildStatusReportData — cku_dist", () => {
  it("reparte el % de CKU, sobre el total de días del proyecto, por 'A cargo' distinto", () => {
    const items: ProjItem[] = [
      item({ id: "x1", name: "Entregable 1", grupo: "Launch | Lanzamiento", status: "Stuck", responsible: "Ana" }),
      item({ id: "x2", name: "Entregable 2", grupo: "Launch | Lanzamiento", status: "Stuck", responsible: "Beto" }),
    ];
    const summary = buildProjectSummary(items);
    const health = deriveBoardHealth(calcBoardMetrics(items, {}));
    const atrasos = items.map((it) => evaluarStepAtraso(it, today())).filter((x): x is StepAtraso => x !== null);
    const atrasoDetalles = {
      x1: { reparto: [{ dias: 5, resp: "CKU" }] },
      x2: { reparto: [{ dias: 3, resp: "CKU" }, { dias: 2, resp: "PM" }] },
    };
    const data = buildStatusReportData({
      board: board({}), code: "PM-999", name: "Test",
      summary, health, atrasos, atrasoDetalles, responsabilidadAtraso: [],
      avancePlanificado: 0, valorProyecto: null, roi: null, payback: null, now: today().getTime(),
    });
    // 10 días totales del proyecto (5 de x1 + 5 de x2, incluyendo el tramo de
    // PM de x2) → Ana (CKU, 5d) = 50%, Beto (CKU, 3d) = 30%.
    expect(data.cku_dist).toEqual([
      { label: "Ana", value: 50, color: "blue" },
      { label: "Beto", value: 30, color: "blue" },
    ]);
  });

  it("sin ningún tramo de CKU hoy → []", () => {
    const items: ProjItem[] = [item({ id: "x1", name: "Entregable 1", grupo: "Launch | Lanzamiento", status: "Stuck", responsible: "Ana" })];
    const summary = buildProjectSummary(items);
    const health = deriveBoardHealth(calcBoardMetrics(items, {}));
    const atrasos = items.map((it) => evaluarStepAtraso(it, today())).filter((x): x is StepAtraso => x !== null);
    const atrasoDetalles = { x1: { reparto: [{ dias: 5, resp: "PM" }] } };
    const data = buildStatusReportData({
      board: board({}), code: "PM-999", name: "Test",
      summary, health, atrasos, atrasoDetalles, responsabilidadAtraso: [],
      avancePlanificado: 0, valorProyecto: null, roi: null, payback: null, now: today().getTime(),
    });
    expect(data.cku_dist).toEqual([]);
  });
});
