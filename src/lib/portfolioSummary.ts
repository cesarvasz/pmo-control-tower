// src/lib/portfolioSummary.ts
// Resumen ejecutivo de TODO el portafolio (todos los boards a la vez), para
// /resumen-ejecutivo. Reutiliza la salud EVM (proj.ts) y el resumen por
// proyecto (projSummary.ts) — aquí solo se agrega a nivel de portafolio y se
// detectan riesgos que cruzan varios proyectos. Módulo PURO (cliente/servidor).

import { fmtMoney, today } from "@/lib/business";
import { calcBoardMetrics, splitBoardName } from "@/lib/proj";
import { buildAllProjectMetrics, boardHealthFromMetrics } from "@/lib/projectMetrics";
import { buildProjectSummary, calcAtrasoActualDias, calcPlannedProgress, evaluarHitosAtraso, evaluarStepAtraso, type StepAtraso } from "@/lib/projSummary";
import { isFase3, isDesarrolloPorIteracionesStep, findBusinessCase } from "@/lib/dashboard";
import { atrasoReparto } from "@/lib/delay";
import type { HealthStatus } from "@/lib/health";
import type { AtrasoDetalle, ProjBoard, ProjItem, ProjItemBaseline } from "@/types";

// ── Fila de portafolio (una por proyecto/board) ──────────────────────────
export interface RiskFlag { label: string; severity: "high" | "medium" | "low" }

export interface PortfolioProjectRow {
  boardId: string;
  code: string;
  name: string;
  pm: string;
  healthStatus: HealthStatus | null;
  healthIndex: number | null;
  spi: number | null;
  cpi: number | null;
  ev: number; pv: number;
  isComplete: boolean;
  progressPct: number;       // % avance físico (hitos Done / total)
  plannedPct: number;        // % que ya debería estar Done según la fecha
  budgetApproved: number;    // suma de Cost $ de todos los items del board
  budgetSpent: number;       // AC — costo real de lo hecho (o atrasado en curso)
  pctConsumed: number | null;
  /** Benefit $ del Business Case (primer ítem de la fase Valuación, "Kick Off
   *  Project Meeting") − Cost $ del board (suma de Cost $ de todos los items).
   *  null si el proyecto es Benefit Type "SoftSaving" (ahí no aplica) o si el
   *  board todavía no tiene ese ítem (Business Case aún no redactado). */
  valorProyecto: number | null;
  worstOverdueDays: number;
  overdueCount: number;
  avgSlipDays: number;
  mainRisk: RiskFlag;
}

function deriveMainRisk(r: Omit<PortfolioProjectRow, "mainRisk">): RiskFlag {
  if (r.isComplete) return { label: "Cerrado — sin riesgo abierto", severity: "low" };
  if (r.overdueCount > 0) {
    return {
      label: `${r.overdueCount} hito${r.overdueCount === 1 ? "" : "s"} atrasado${r.overdueCount === 1 ? "" : "s"} (peor: ${r.worstOverdueDays}d hábiles)`,
      severity: r.worstOverdueDays > 15 ? "high" : "medium",
    };
  }
  if (r.cpi !== null && r.cpi < 0.85) {
    return { label: `Sobrecosto: CPI ${r.cpi.toFixed(2)}`, severity: "high" };
  }
  if (r.healthStatus === null) {
    return { label: "Datos incompletos (faltan fechas o costos en el tablero)", severity: "medium" };
  }
  if (r.avgSlipDays > 0) {
    return { label: `Tendencia histórica de atraso (${r.avgSlipDays}d hábiles en promedio)`, severity: "low" };
  }
  return { label: "Sin riesgos relevantes detectados", severity: "low" };
}

export function buildPortfolioRows(
  boards: ProjBoard[],
  proj: ProjItem[],
  baselines: Record<string, ProjItemBaseline>,
): PortfolioProjectRow[] {
  // SPI/CPI/Scope/EVM salen de la medición única (projectMetrics.ts) — mismo
  // dato que "Ver cálculo" de /proyectos y que el Control Tower. `ac` sigue
  // viniendo de calcBoardMetrics (no es parte de esa medición).
  const metricsByBoard = new Map(
    buildAllProjectMetrics(boards, proj, { baselines }).map((m) => [m.boardId, m]),
  );
  return boards.map((b) => {
    const items = proj.filter((r) => r.boardId === b.id);
    const { code, name } = splitBoardName(b.name);
    const summary = buildProjectSummary(items);
    const m = metricsByBoard.get(b.id)!;
    const { ac } = calcBoardMetrics(items, baselines);
    const health = boardHealthFromMetrics(m, ac);
    const budgetApproved = items.reduce((s, it) => s + it.cost, 0);
    const budgetSpent = health.ac;
    const pctConsumed = budgetApproved > 0 ? Math.round((budgetSpent / budgetApproved) * 100) : null;

    // Beneficio = Benefit $ del Business Case, el primer ítem de la fase
    // Valuación ("Kick Off Project Meeting") — se redacta una sola vez, no se
    // suma por item ni depende de que ya se haya validado/aprobado/confirmado.
    const bc = findBusinessCase(items);
    const isSoftSaving = b.benefitType === "SoftSaving";
    const valorProyecto = !isSoftSaving && bc ? bc.benefit - budgetApproved : null;

    const base = {
      boardId: b.id, code, name, pm: b.pm,
      healthStatus: health.healthStatus, healthIndex: health.healthIndex,
      spi: health.spi, cpi: health.cpi, ev: health.ev, pv: health.pv,
      isComplete: summary.completion.isComplete,
      progressPct: summary.progress.pct, plannedPct: calcPlannedProgress(summary.units, summary.phases),
      budgetApproved, budgetSpent, pctConsumed, valorProyecto,
      worstOverdueDays: summary.delay.worstOverdueDays, overdueCount: summary.delay.overdueCount,
      avgSlipDays: summary.delay.avgSlipDays,
    };
    return { ...base, mainRisk: deriveMainRisk(base) };
  });
}

// ── Totales del portafolio ────────────────────────────────────────────
export interface PortfolioTotals {
  total: number;
  completed: number; onTrack: number; inRisk: number; offTrack: number; noData: number;
  budgetApproved: number; budgetSpent: number; burnRatePct: number | null;
  ev: number; pv: number; ac: number;
  portfolioSpi: number | null; portfolioCpi: number | null; // ponderados por EV/PV/AC del portafolio (no promedio simple)
}

export function calcPortfolioTotals(rows: PortfolioProjectRow[]): PortfolioTotals {
  const total = rows.length;
  const completed = rows.filter((r) => r.isComplete).length;
  const onTrack   = rows.filter((r) => !r.isComplete && r.healthStatus === "on-track").length;
  const inRisk    = rows.filter((r) => !r.isComplete && r.healthStatus === "in-risk").length;
  const offTrack  = rows.filter((r) => !r.isComplete && r.healthStatus === "off-track").length;
  const noData    = rows.filter((r) => !r.isComplete && r.healthStatus === null).length;

  const budgetApproved = rows.reduce((s, r) => s + r.budgetApproved, 0);
  const budgetSpent = rows.reduce((s, r) => s + r.budgetSpent, 0);
  const burnRatePct = budgetApproved > 0 ? Math.round((budgetSpent / budgetApproved) * 100) : null;

  const ev = rows.reduce((s, r) => s + r.ev, 0);
  const pv = rows.reduce((s, r) => s + r.pv, 0);
  const ac = budgetSpent;
  const portfolioSpi = pv > 0 ? ev / pv : null;
  const portfolioCpi = ac > 0 ? ev / ac : null;

  return { total, completed, onTrack, inRisk, offTrack, noData, budgetApproved, budgetSpent, burnRatePct, ev, pv, ac, portfolioSpi, portfolioCpi };
}

/** Los N proyectos que requieren intervención más urgente: primero Off Track,
 *  luego In Risk, ordenados por VEM ascendente (peor primero) y, a igualdad,
 *  por el presupuesto en juego (mayor primero). Cerrados quedan fuera. */
export function topCriticalProjects(rows: PortfolioProjectRow[], n = 3): PortfolioProjectRow[] {
  const order: Record<HealthStatus, number> = { "off-track": 0, "in-risk": 1, "on-track": 2 };
  return rows
    .filter((r) => !r.isComplete && r.healthStatus !== null && r.healthStatus !== "on-track")
    .sort((a, b) => {
      const oa = order[a.healthStatus!], ob = order[b.healthStatus!];
      if (oa !== ob) return oa - ob;
      const ha = a.healthIndex ?? 1, hb = b.healthIndex ?? 1;
      if (ha !== hb) return ha - hb;
      return b.budgetApproved - a.budgetApproved;
    })
    .slice(0, n);
}

// ── Riesgos que cruzan varios proyectos ──────────────────────────────────
export interface CrossRisk { title: string; detail: string; severity: "high" | "medium"; mitigation: string }

/**
 * Detecta hasta 3 riesgos de portafolio (no de un solo proyecto):
 *  1) Exposición financiera concentrada en proyectos Off Track.
 *  2) Un responsable de atraso que concentra una porción dominante de los
 *     atrasos atribuidos en TODO el portafolio (ver delay.ts countByResponsible;
 *     responsibleCounts se calcula en la página con los itemIds atrasados de
 *     todos los boards + delayAttributions de Supabase).
 *  3) Un PM cuya mayoría de proyectos asignados está En Riesgo u Off Track.
 */
export function buildCrossRisks(
  rows: PortfolioProjectRow[],
  totals: PortfolioTotals,
  responsibleCounts: Record<string, number>,
): CrossRisk[] {
  const risks: CrossRisk[] = [];

  // 1) Exposición financiera en Off Track.
  const offTrackRows = rows.filter((r) => !r.isComplete && r.healthStatus === "off-track");
  const offTrackSpend = offTrackRows.reduce((s, r) => s + r.budgetSpent, 0);
  const spendSharePct = totals.budgetSpent > 0 ? Math.round((offTrackSpend / totals.budgetSpent) * 100) : 0;
  if (offTrackRows.length > 0 && spendSharePct > 0) {
    risks.push({
      title: "Exposición financiera en proyectos atrasados",
      detail: `${offTrackRows.length} proyecto${offTrackRows.length === 1 ? "" : "s"} Off Track concentran ${fmtMoney(offTrackSpend)} ya ejecutados (${spendSharePct}% del gasto total del portafolio).`,
      severity: spendSharePct >= 25 ? "high" : "medium",
      mitigation: "Congelar nuevas asignaciones de presupuesto en estos proyectos hasta que presenten un plan de recuperación de cronograma.",
    });
  }

  // 2) Responsable dominante de atrasos.
  const totalAttributed = Object.values(responsibleCounts).reduce((a, b) => a + b, 0);
  const top = Object.entries(responsibleCounts).sort((a, b) => b[1] - a[1])[0];
  if (top && totalAttributed > 0) {
    const [name, count] = top;
    const pct = Math.round((count / totalAttributed) * 100);
    if (pct >= 30) {
      risks.push({
        title: `Concentración de atrasos en "${name}"`,
        detail: `"${name}" concentra ${count} de ${totalAttributed} atrasos atribuidos en todo el portafolio (${pct}%).`,
        severity: pct >= 50 ? "high" : "medium",
        mitigation: name === "Sin asignar"
          ? "Exigir a los PM que asignen responsable a cada atraso — sin eso no se puede actuar sobre la causa raíz."
          : `Revisar la carga de trabajo de "${name}" a nivel portafolio; evaluar refuerzo de capacidad o redistribución.`,
      });
    }
  }

  // 3) Concentración de riesgo por PM.
  const byPm = new Map<string, { total: number; atRisk: number }>();
  rows.forEach((r) => {
    if (!r.pm) return;
    const e = byPm.get(r.pm) ?? { total: 0, atRisk: 0 };
    e.total++;
    if (!r.isComplete && (r.healthStatus === "off-track" || r.healthStatus === "in-risk")) e.atRisk++;
    byPm.set(r.pm, e);
  });
  const worstPm = [...byPm.entries()]
    .filter(([, e]) => e.total >= 2 && e.atRisk > 0)
    .sort((a, b) => b[1].atRisk / b[1].total - a[1].atRisk / a[1].total)[0];
  if (worstPm) {
    const [pm, e] = worstPm;
    const pct = Math.round((e.atRisk / e.total) * 100);
    if (pct >= 50) {
      risks.push({
        title: `Concentración de carga en ${pm}`,
        detail: `${pm} lidera ${e.total} proyectos y ${e.atRisk} (${pct}%) están En Riesgo u Off Track.`,
        severity: pct >= 75 ? "high" : "medium",
        mitigation: `Evaluar redistribuir parte del portafolio de ${pm} o reforzarle equipo antes de asignarle nuevos proyectos.`,
      });
    }
  }

  return risks.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1)).slice(0, 3);
}

// ── Radar de Atascos — "¿quién es el responsable del atraso hoy?" ────────
// Para la Carátula Light del portafolio (/resumen-ejecutivo): una fila por
// proyecto con atraso ATRIBUIBLE en Fase 3/Launch (única fase con la tabla de
// "Causas de atraso" + reparto por rol, ver projSummary/statusReportData) —
// con sus días de atraso, el responsable dominante (más días atribuidos) y un
// action item concreto. Un proyecto atrasado en otra fase (Operación/Revisión/
// Valuación/Aprobación) NO aparece acá: no hay dónde atribuirlo, y mostrar un
// "N/D" a medias es peor que no mostrar nada (la fila completa desaparece,
// no solo el responsable).
export interface DelayRadarRow {
  boardId: string;
  code: string;
  name: string;
  diasAtraso: number;
  responsable: string;            // rol dominante, o "Sin asignar" si nadie lo atribuyó
  actionItem: string;
  /** Entregable con el peor atraso (el que da el action item). */
  entregable: string;
  /** Su «ID» propio del tablero (PM-003-027, ver features/tableros/dominio/id-elemento.ts); "" si no tiene. */
  entregableId: string;
  /** El motivo escrito en Causas de atraso del Status Card para ese entregable; "" si no hay. */
  motivo: string;
  /** Persona a cargo de ese entregable: la columna "Responsible" de Monday del MISMO item (no "Resp" ni el PM); "" si está vacía.
   *  Es la columna «A cargo» de Causas de atraso en el Status Card. */
  owner: string;
  /** El «Responsable» de ese mismo entregable en Causas de atraso del Status Card: el rol (Desarrollo, CKU…), el de más días
   *  primero. ["Sin asignar"] si nadie lo atribuyó. */
  rolesEntregable: string[];
  /** Desde cuándo está atascado: el Limit Date más antiguo entre sus atrasos de Fase 3 (null si ninguno tiene fecha). */
  desde: Date | null;
  /** Cuántos entregables/hitos de Fase 3 están atrasados. */
  nAtrasos: number;
  /** Todos esos entregables/hitos atrasados, el de más días primero (el primero es `entregable`). */
  atrasados: EntregableAtrasado[];
}

/** Un entregable (o hito, en la plantilla vieja) de Fase 3 atrasado. */
export interface EntregableAtrasado {
  id: string;
  /** Su «ID» propio del tablero (PM-003-027); "" si no tiene. */
  codigo: string;
  nombre: string;
  /** Días hábiles de atraso (null si no tiene fecha). */
  dias: number | null;
}

/** Los roles de un reparto de atraso (Causas de atraso), sumando los días de cada rol, el de más días primero. «Sin asignar» solo
 *  cuando no hay ningún rol asignado (si hay alguno, la parte sin asignar no se nombra). */
export function rolesDelReparto(reparto: { resp: string; dias: number }[]): string[] {
  const dias = new Map<string, number>();
  for (const r of reparto) dias.set(r.resp, (dias.get(r.resp) ?? 0) + r.dias);
  const roles = [...dias.entries()].filter(([r]) => r !== "Sin asignar").sort((a, b) => b[1] - a[1]).map(([r]) => r);
  return roles.length > 0 ? roles : ["Sin asignar"];
}

export function buildDelayRadar(
  rows: PortfolioProjectRow[],
  boards: ProjBoard[],
  proj: ProjItem[],
  atrasoDetalles: Record<string, AtrasoDetalle> | undefined,
): DelayRadarRow[] {
  const hoy = today();
  const boardById = new Map(boards.map((b) => [b.id, b]));

  return rows
    .filter((r) => !r.isComplete && r.worstOverdueDays > 0)
    .map((r): DelayRadarRow | null => {
      const board = boardById.get(r.boardId);
      const items = board ? proj.filter((it) => it.boardId === board.id) : [];
      const fase3Items = items.filter((it) => isFase3(it.grupo));
      const desarrolloItem = fase3Items.find((it) => isDesarrolloPorIteracionesStep(it.name));
      const atrasos = desarrolloItem
        ? evaluarHitosAtraso(desarrolloItem, hoy)
        : fase3Items.map((it) => evaluarStepAtraso(it, hoy)).filter((x): x is StepAtraso => x !== null);
      if (atrasos.length === 0) return null; // sin atraso de Fase 3 → fuera del radar

      // Días de atraso: la UNIÓN de los períodos [deadline, hoy] de cada atraso
      // de Fase 3 — igual que el KPI "Atraso actual" del Status Card
      // (calcAtrasoActualDias en statusReportData.ts) — así el número que ve
      // el gerente en el portafolio es EL MISMO que ve al entrar al proyecto,
      // sin duplicar días cuando dos entregables se atrasan en paralelo.
      const diasAtraso = calcAtrasoActualDias(atrasos, hoy);
      const diasPorResp: Record<string, number> = {};
      let peor: StepAtraso | null = null;
      for (const a of atrasos) {
        if (!peor || (a.daysLate ?? 0) > (peor.daysLate ?? 0)) peor = a;
        const td = a.daysLate != null && a.daysLate > 0 ? a.daysLate : 0;
        for (const rep of atrasoReparto(atrasoDetalles?.[a.id], td)) {
          diasPorResp[rep.resp] = (diasPorResp[rep.resp] ?? 0) + rep.dias;
        }
      }
      const top = Object.entries(diasPorResp).sort((a, b) => b[1] - a[1])[0];
      const responsable = top ? top[0] : "Sin asignar";
      // Owner = la columna «Responsible» del MISMO item atrasado (en la plantilla vieja, la del hito) — nunca la
      // columna «Resp» / el PM del proyecto ni la del step padre. Vacía en Monday → vacío aquí.
      const hito = peor ? desarrolloItem?.subitems.find((s) => s.id === peor.id) : undefined;
      const owner = (hito ? hito.responsible : peor?.responsible ?? "").trim();
      // Mismo reparto (y mismos días) que la fila de ese entregable en Causas de atraso del Status Card (statusReportData).
      const rolesEntregable = peor
        ? rolesDelReparto(atrasoReparto(atrasoDetalles?.[peor.id], peor.daysLate != null && peor.daysLate > 0 ? peor.daysLate : 0))
        : [];
      const motivo = peor ? atrasoDetalles?.[peor.id]?.motivo?.trim() ?? "" : "";
      const actionItem = motivo || (peor ? `Quitar atasco "${peor.name}" (a cargo de ${owner || "sin asignar"}).` : `Atender: ${r.mainRisk.label}`);
      const fechas = atrasos.map((a) => a.deadline).filter((d): d is Date => d != null);
      const desde = fechas.length > 0 ? new Date(Math.min(...fechas.map((d) => d.getTime()))) : null;
      // El «ID» del tablero: el del hito en la plantilla vieja (los atrasos son hitos), el del item en la nueva.
      const codigoDe = (id: string) =>
        (desarrolloItem ? desarrolloItem.subitems.find((s) => s.id === id)?.codigo : fase3Items.find((it) => it.id === id)?.codigo) ?? "";
      // Orden estable: con empate de días queda primero el mismo que `peor`.
      const atrasados = [...atrasos]
        .sort((a, b) => (b.daysLate ?? 0) - (a.daysLate ?? 0))
        .map((a): EntregableAtrasado => ({ id: a.id, codigo: codigoDe(a.id), nombre: a.name, dias: a.daysLate }));
      return {
        boardId: r.boardId, code: r.code, name: r.name, diasAtraso, responsable, actionItem,
        entregable: peor?.name ?? "", entregableId: peor ? codigoDe(peor.id) : "", motivo, owner, rolesEntregable, desde,
        nAtrasos: atrasos.length, atrasados,
      };
    })
    .filter((x): x is DelayRadarRow => x !== null)
    .sort((a, b) => b.diasAtraso - a.diasAtraso);
}
