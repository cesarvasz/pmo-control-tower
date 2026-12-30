// src/lib/statusReportData.ts
// Adaptador PURO: convierte el resumen de un proyecto (ProjectSummary + salud +
// atrasos) al esquema `data.json` del "Status Ejecutivo PMO" (skill
// `/status-pdf`), que es lo que consume <StatusReport>. Toda la lógica de
// "qué dato va en cada casilla del reporte" vive aquí; el componente solo
// dibuja. Sin React ni red — con test.

import { businessDays, fmtDate, fmtMoney, today } from "@/lib/business";
import { addMonth, startOfMonth } from "@/lib/dateAxis";
import { isFase3, isCierreVmoStep, isDesarrolloPorIteracionesStep, projStageAmounts, shortPhaseName } from "@/lib/dashboard";
import { classifyDev } from "@/lib/devTimeline";
import {
  buildProjectSummary, calcAtrasoActualDias, calcPlannedProgress, currentPhaseIndex, enScope,
  evaluarHitosAtraso, evaluarStepAtraso, groupFase3Units,
  type PhaseSummary, type ProjectSummary, type Responsabilidad, type StepAtraso, type WorkUnit,
} from "@/lib/projSummary";
import { valorLateStages, valorProgress, valorStageOf } from "@/lib/valorStepper";
import { atrasoReparto } from "@/lib/delay";
import { atrasoRespSlot, type Tone } from "@/lib/reportTheme";
import { calcBoardMetrics, splitBoardName, type BoardHealthData } from "@/lib/proj";
import { buildProjectMetrics, boardHealthFromMetrics } from "@/lib/projectMetrics";
import { responsablesDe, type ResponsableFila } from "@/lib/responsablesCku";
import { estadoCpm } from "@/lib/statusActividades";
import type { AtrasoDetalle, ProjBoard, ProjItem, ProjItemBaseline } from "@/types";

export type StatusBand = "V" | "A" | "L" | "O" | "R";
export type StatusPhaseStatus = "done" | "current" | "late" | "pending_progress" | "pending" | "future";

export interface StatusPhase {
  name: string;
  state: string;                 // "Completada" | "En curso" | "Atrasada" | "Pendiente" | "A futuro"
  status: StatusPhaseStatus;
  indent: 0 | 1 | 2;             // 2 = actividad de un entregable (solo en pantalla, al expandirlo)
  bold: boolean;
  band?: StatusBand;             // solo en filas de nivel 0
  progress?: number;             // 0..1 (barras start/due)
  start?: string;                // YYYY-MM-DD
  due?: string;                  // YYYY-MM-DD
  milestone?: string;            // YYYY-MM-DD (rombo, en vez de start/due)
  itemId?: string;               // solo en entregables de Fase 3 (indent 1): id del item de Monday, para abrir sus actividades en pantalla
  /** Columna «Responsible» del CPM (2026-12-30): el responsable del entregable (indent 1) o de la actividad (indent 2), con los
   *  CKU marcados para resaltarlos. Las fases (indent 0) no llevan. */
  responsables?: ResponsableFila[];
}

export interface StatusRepartoTramo {
  dias: number;                  // días hábiles atribuidos a `resp`
  resp: string;                  // rol o "Sin asignar"
  tone: string;                  // "violet" | "blue" | "neutral" | hex
}

export interface StatusAtraso {
  id: string;                    // itemId de Monday (para editar reparto/Motivo en pantalla)
  hito: string;
  fase: string;                  // fase del entregable (antes solo se mostraban atrasos de Launch)
  fecha: string;
  acargo: string;
  dias: string;                  // etiqueta ("11 d" | "Stuck" | "—")
  diasNum: number;               // días de atraso como número (0 si solo "Stuck") — tope del reparto
  reparto: StatusRepartoTramo[]; // reparto de los días de atraso por rol
  resp: string;                  // rol dominante (más días) — para vistas de valor único
  resp_tone: string;             // "violet" | "blue" | "neutral" | hex del rol dominante
  motivo: string;
  actividades: string;
}

export interface StatusRespDist { label: string; value: number; color: string }

export interface StatusReportData {
  project: { id: string; name: string; pm: string; sponsor: string; cku: string; estrategia: string; alcance: string };
  today: string;
  plan_date: string;
  timeline_start: string;
  timeline_end: string;
  timeline_hint: string;
  current_band: StatusBand;
  late_bands: StatusBand[];
  spi: number | null;
  avance_real: string;
  avance_plan: string;
  salud_pct: string;
  salud_estado: string;
  salud_tone: Tone;
  atraso_valor: string;
  atraso_tone: Tone;
  fecha_cierre_plan: string;
  cierre_estimado: string;
  cierre_estimado_sub: string;
  cierre_estimado_tone: Tone;
  valor_generado: string;
  roi: string;
  roi_sub: string;
  payback: string;
  phases: StatusPhase[];
  atrasos: StatusAtraso[];
  resp_dist: StatusRespDist[];
  /** Desglose del % de CKU por nombre de "A cargo": CKU es un rol/departamento
   *  con varias personas distintas — cuando entregables diferentes se le
   *  atribuyen a CKU, cada uno puede tener un "A cargo" distinto, y
   *  `resp_dist` los lumpea a todos bajo un solo "CKU". `value` = % de ese
   *  nombre sobre el total de días de atraso del PROYECTO completo (mismo
   *  denominador que `resp_dist`). [] si nadie tiene atraso atribuido a CKU hoy. */
  cku_dist: StatusRespDist[];
  footer_left: string;
  footer_right: string;
}

const STAGE_LETTER: StatusBand[] = ["V", "A", "L", "O", "R"];

/** Proyectos (por código) cuyo Status Card no muestra Valor generado ni ROI: salen «—», como un SoftSaving. Sin
 *  Beneficio declarado, la cuenta daría un valor negativo y un ROI de -100 % que no dicen nada. */
const SIN_VALOR_EN_STATUS_CARD: ReadonlySet<string> = new Set(["PM-015"]);
const toYMD = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const bandOf = (grupo: string): StatusBand | undefined => {
  const s = valorStageOf(grupo);
  return s >= 0 ? STAGE_LETTER[s] : undefined;
};

// shortPhaseName vive en dashboard.ts (compartida con portfolioSummary.ts para
// la tabla de Causas de atraso fuera de Fase 3) — se reexporta acá porque este
// módulo es su consumidor histórico (Gantt, statusReportData.test.ts).
export { shortPhaseName };

const HEALTH_LABEL: Record<string, string> = { "on-track": "On Track", "in-risk": "At Risk", "off-track": "Off Track" };
const HEALTH_TONE: Record<string, Tone> = { "on-track": "good", "in-risk": "warn", "off-track": "crit" };

// ── Gantt: filas de nivel 0 (fases) + Fase 3 expandida en sus steps/hitos ──
// La Fase 3 del Gantt es la etapa L de VALOR: «Launch…» (Monday) o «Lanzamiento» (plantillas de la app, 2026-12-29); en la app
// cada item del grupo es un entregable con sus actividades.
interface GRow { grupo: string; total: number; done: number; offTrack: boolean; started: boolean; isCurrent: boolean; indent: 0 | 1; units: WorkUnit[] }

/** `siempreEntregables`: abre la Fase 3 aunque tenga UN solo entregable (en el Status Card normal esa fila repetiría la de la fase;
 *  en /cpm, donde un CKU ve solo el suyo, sin ella no se ve el entregable ni se pueden abrir sus actividades). */
function buildGanttRows(phases: PhaseSummary[], units: WorkUnit[], siempreEntregables = false): GRow[] {
  const curPhaseIdx = currentPhaseIndex(phases);
  const rows: GRow[] = [];
  phases.forEach((p, i) => {
    rows.push({ grupo: p.grupo || "Sin grupo", total: p.total, done: p.done, offTrack: p.offTrack, started: p.started, isCurrent: i === curPhaseIdx, indent: 0, units: units.filter((u) => u.grupo === p.grupo) });
    if (valorStageOf(p.grupo) !== 2) return;
    // Los entregables salen ordenados alfabéticamente (A→Z, números en orden natural).
    const groups = [...groupFase3Units(units, p.grupo)].sort((a, b) =>
      a.name.localeCompare(b.name, "es", { numeric: true, sensitivity: "base" }));
    if (groups.length === 0 || (groups.length === 1 && !siempreEntregables)) return;
    const stepPhases = groups.map((g) => ({
      grupo: g.name,
      total: g.units.length,
      done: g.units.filter((u) => u.status === "Done").length,
      offTrack: g.units.some((u) => enScope(u.status, u.estado, u.deadline)),
      started: g.units.some((u) => classifyDev(u.status) !== "future"),
      units: g.units,
    }));
    const curStepIdx = currentPhaseIndex(stepPhases);
    stepPhases.forEach((sp, si) => {
      rows.push({ ...sp, isCurrent: si === curStepIdx, indent: 1 });
    });
  });
  return rows;
}

/** Rango [start,end] de una fila del Gantt.
 *  Plantilla VIEJA (isOldTemplate):
 *   · fila de hito de Fase 3 (indent 1 — ver groupFase3Units): un solo punto,
 *     el Limit Date de ESE hito (nunca Actual End) — así la línea de tiempo
 *     refleja el compromiso, no cuándo se cerró de hecho.
 *   · fases 1/2/4/5 (V/A/O/R, indent 0): min/max del Limit Date de TODOS sus
 *     ITEMS — nunca de sus hitos/subitems (`stepDeadline`, no `deadline`; no
 *     hay Start Date confiable en esta plantilla, ver proj.ts). La fase 5
 *     (Revisión) es la excepción: su fin no es el máximo, es el Limit Date
 *     del item "Cierre VMO (OP) del proyecto" (mismo criterio que
 *     calcCompletionEstimate para "Fecha cierre plan" — un solo dato, dos usos).
 *  Todo lo demás (plantilla nueva, o Fase 3/Launch de nivel 0 en cualquier
 *  plantilla): el criterio de siempre, min/max de Limit Date + Actual End
 *  a nivel HITO (deadline/actualEnd, no stepDeadline).
 */
function rowRange(r: GRow, isOldTemplate: boolean): { start: number; end: number } | null {
  if (isOldTemplate) {
    if (r.indent === 1) {
      const d = r.units[0]?.deadline;
      return d ? { start: d.getTime(), end: d.getTime() } : null;
    }
    const stage = valorStageOf(r.grupo);
    if (stage === 0 || stage === 1 || stage === 3 || stage === 4) {
      const deadlines = r.units.map((u) => u.stepDeadline).filter((d): d is Date => d !== null);
      if (!deadlines.length) return null;
      const start = Math.min(...deadlines.map((d) => d.getTime()));
      let end = Math.max(...deadlines.map((d) => d.getTime()));
      if (stage === 4) {
        const cierre = r.units.find((u) => isCierreVmoStep(u.stepName))?.stepDeadline;
        if (cierre) end = cierre.getTime();
      }
      return { start, end };
    }
  }
  const ds: number[] = [];
  r.units.forEach((u) => {
    if (u.deadline) ds.push(u.deadline.getTime());
    if (u.actualEnd) ds.push(u.actualEnd.getTime());
  });
  return ds.length ? { start: Math.min(...ds), end: Math.max(...ds) } : null;
}

// "Pendiente" (gris) solo si YA arrancó algo dentro de la fila (`started`, ej.
// un hito en curso que no es el que bloquea el avance) — si NADA arrancó
// todavía, es "A futuro" (azul), no "Pendiente": mismo criterio que
// fase3EntregableStatus para Future Steps en Fase 3 de plantilla vieja.
function phaseStatusOf(r: GRow): StatusPhaseStatus {
  if (r.total > 0 && r.done === r.total) return "done";
  if (r.offTrack) return "late";
  if (r.isCurrent) return "current";
  if (r.started) return "pending_progress";
  return "future";
}
function phaseStateLabel(r: GRow): string {
  if (r.total > 0 && r.done === r.total) return "Completada";
  if (r.offTrack) return "Atrasada";
  if (r.isCurrent) return "En curso";
  return r.started ? "Pendiente" : "A futuro";
}

/** Fila de hito de Fase 3, plantilla VIEJA: el color/estado viene del status
 *  crudo de Monday (Done/Working on it/Future Steps), no de "es la fase
 *  actual" — pero un hito vencido (mismo criterio que la tabla Atrasos,
 *  enScope) siempre se pinta "Atrasada" en rojo, sin importar su status. */
function fase3EntregableStatus(u: WorkUnit): { status: StatusPhaseStatus; state: string } {
  if (enScope(u.status, u.estado, u.deadline)) return { status: "late", state: "Atrasada" };
  if (u.status === "Done") return { status: "done", state: "Completada" };
  if (u.status === "Working on it") return { status: "current", state: "En curso" };
  if (u.status === "Future Steps") return { status: "future", state: "A futuro" };
  return { status: "pending", state: u.status || "Pendiente" };
}

/** Estado de una fila de FASE PARALELA — entregables/steps de Fase 3 (Launch,
 *  cualquier plantilla nueva) y la fila de Fase 4 (Operación) completa: a
 *  diferencia de las fases secuenciales (phaseStatusOf/phaseStateLabel), acá
 *  "En curso" no se reserva para lo ÚNICO que bloquea el avance — en Launch y
 *  Operación suele trabajarse EN PARALELO (equipos distintos: desarrollo,
 *  soporte, capacitación...), así que cualquiera con avance real (`started`)
 *  se pinta "En curso", sin importar si es o no lo que hoy frena la fase. Sin
 *  avance real → "A futuro". */
function parallelPhaseStatus(r: GRow): { status: StatusPhaseStatus; state: string } {
  if (r.total > 0 && r.done === r.total) return { status: "done", state: "Completada" };
  if (r.offTrack) return { status: "late", state: "Atrasada" };
  if (r.started) return { status: "current", state: "En curso" };
  return { status: "future", state: "A futuro" };
}

// ── Entrada del adaptador ───────────────────────────────────────────────
export interface StatusReportInput {
  board: ProjBoard;
  code: string;
  name: string;
  summary: ProjectSummary;
  health: BoardHealthData;
  atrasos: StepAtraso[];
  atrasoDetalles?: Record<string, AtrasoDetalle>;
  responsabilidadAtraso: Responsabilidad[];
  avancePlanificado: number;
  valorProyecto: number | null;
  roi: number | null;
  payback: number | null;
  /** Texto libre de "Alcance" del proyecto (Supabase, ver BoardAlcance) — línea
   *  del header debajo de PM/Sponsor/CKU/Estrategia. "" si aún no se documenta. */
  alcance?: string;
  /** "hoy" fijado (Date.now del montaje) — para que el reporte no cambie entre renders. */
  now?: number;
  /** Muestra la fila del entregable aunque la Fase 3 tenga uno solo (ver buildGanttRows). Solo /cpm. */
  siempreEntregables?: boolean;
  /** Quiénes son CKU (lib/responsablesCku.ts → nombresCku del Directorio): el CPM resalta sus nombres en «Responsible». */
  ckus?: ReadonlySet<string>;
}

export function buildStatusReportData(input: StatusReportInput): StatusReportData {
  const {
    board, code, name, summary, health, atrasos, atrasoDetalles, responsabilidadAtraso,
    avancePlanificado, valorProyecto, roi, payback, alcance,
  } = input;
  const nowDate = input.now != null ? new Date(input.now) : today();
  const { units, progress, phases, completion } = summary;
  const { plannedFinish, estimatedFinish, scheduleSlipDays } = completion;

  // Plantilla vieja: existe el step "Desarrollo por iteraciones..." en Fase 3
  // (ver isDesarrolloPorIteracionesStep) — decide cómo se arman las fases 1/2/4/5
  // y las filas de Fase 3 (ver rowRange/fase3EntregableStatus abajo), y también
  // el dominio temporal del eje de meses (ver abajo: por qué no usa `units` crudo).
  const isOldTemplate = units.some((u) => isFase3(u.grupo) && isDesarrolloPorIteracionesStep(u.stepName));
  const gRows = buildGanttRows(phases, units, input.siempreEntregables);

  // ── dominio temporal ──
  // El eje cubre SOLO lo que de verdad se dibuja (rowRange de cada fila), más hoy y la fecha planificada: nada de
  // meses vacíos al inicio o al final por fechas que ninguna barra usa (el inicio de cada item, el fin estimado, las fases
  // administrativas de la plantilla vieja con Limit Date meses después del cierre real…).
  const dateNums: number[] = [nowDate.getTime()];
  gRows.forEach((r) => {
    const range = rowRange(r, isOldTemplate);
    if (range) { dateNums.push(range.start, range.end); }
  });
  if (plannedFinish) dateNums.push(plannedFinish.getTime());
  if (estimatedFinish) dateNums.push(estimatedFinish.getTime());
  const rawMin = new Date(Math.min(...dateNums));
  const rawMax = new Date(Math.max(...dateNums));
  const tlStart = startOfMonth(rawMin);
  const tlEnd = addMonth(rawMax);
  const monthYear = (d: Date) => d.toLocaleDateString("es-GT", { month: "long", year: "numeric" });

  // ── fases del Gantt ──
  const fallbackMs = (plannedFinish ?? tlEnd).getTime();
  const statusPhases: StatusPhase[] = gRows.map((r) => {
    const range = rowRange(r, isOldTemplate);
    // indent 1 = siempre un entregable/step/hito de Fase 3 (ver buildGanttRows) —
    // plantilla vieja: color por status crudo del hito; plantilla nueva: el status
    // del entregable en el tablero (estadoCpm, 2026-12-30: «debe coincidir»; antes
    // salía de sus actividades y un Future Steps con una actividad en curso decía
    // «En curso»). La fila de Fase 4 (Operación, indent 0) usa el
    // mismo criterio paralelo que Fase 3 — Valuación/Aprobación/Revisión siguen
    // siendo secuenciales ("solo la que bloquea = En curso").
    const isFase4Row = r.indent === 0 && valorStageOf(r.grupo) === 3;
    const { status, state } = r.indent === 1
      ? (isOldTemplate ? fase3EntregableStatus(r.units[0]) : estadoCpm(r.units[0]?.stepStatus, r.units[0]?.stepDeadline ?? null, nowDate.getTime()))
      : isFase4Row
        ? parallelPhaseStatus(r)
        : { status: phaseStatusOf(r), state: phaseStateLabel(r) };
    const base: StatusPhase = {
      name: r.indent === 0 ? shortPhaseName(r.grupo) : r.grupo,
      state,
      status,
      indent: r.indent,
      bold: r.indent === 0,
      ...(r.indent === 0 && bandOf(r.grupo) ? { band: bandOf(r.grupo) } : {}),
      ...(r.indent === 1 && r.units[0] ? { itemId: r.units[0].stepId } : {}),
      // El responsable del entregable (el item); en la plantilla vieja cada fila es un hito: el suyo.
      ...(r.indent === 1 && r.units[0]
        ? { responsables: responsablesDe(isOldTemplate ? r.units[0].responsible : r.units[0].stepResponsible, input.ckus) } : {}),
    };
    if (range && range.start !== range.end) {
      return { ...base, start: toYMD(new Date(range.start)), due: toYMD(new Date(range.end)), progress: r.total ? r.done / r.total : 0 };
    }
    return { ...base, milestone: toYMD(new Date(range ? range.end : fallbackMs)) };
  });

  // ── stepper VALOR ──
  const vp = valorProgress(phases);
  const currentBand = vp.allDone ? "R" : STAGE_LETTER[Math.min(Math.max(vp.current, 0), 4)];
  const lateBands = [...valorLateStages(phases)].sort((a, b) => a - b).map((i) => STAGE_LETTER[i]);

  // ── KPIs ──
  const spi = avancePlanificado > 0 ? progress.pct / avancePlanificado : null;
  const healthPct = health.healthIndex !== null ? `${Math.round(health.healthIndex * 100)}%` : "—";
  const saludEstado = health.healthStatus ? HEALTH_LABEL[health.healthStatus] : "Sin datos";
  const saludTone: Tone = health.healthStatus ? HEALTH_TONE[health.healthStatus] : "neutral";
  const atrasoActualDias = calcAtrasoActualDias(atrasos, today());
  const slipVsPlan = plannedFinish && estimatedFinish && estimatedFinish > plannedFinish
    ? businessDays(plannedFinish, estimatedFinish, true) : scheduleSlipDays;

  const statusAtrasos: StatusAtraso[] = atrasos.map((a) => {
    const det = atrasoDetalles?.[a.id];
    const n = a.nHitos || 1;
    const diasNum = a.daysLate != null && a.daysLate > 0 ? a.daysLate : 0;
    const reparto: StatusRepartoTramo[] = atrasoReparto(det, diasNum).map((r) => ({
      dias: r.dias, resp: r.resp, tone: atrasoRespSlot(r.resp),
    }));
    const dom = reparto.reduce((best, r) => (r.dias > best.dias ? r : best), reparto[0]);
    return {
      id: a.id,
      hito: a.name,
      fase: shortPhaseName(a.grupo),
      fecha: fmtDate(a.deadline),
      acargo: a.responsible || "—",
      dias: a.daysLate != null && a.daysLate > 0 ? `${a.daysLate} d` : a.stuck ? "Stuck" : "—",
      diasNum,
      reparto,
      resp: dom?.resp ?? "Sin asignar",
      resp_tone: dom ? dom.tone : "neutral",
      motivo: det?.motivo || "—",
      actividades: `${n} actividad${n === 1 ? "" : "es"}${a.stuck ? " · Stuck" : ""}`,
    };
  });

  const respDist: StatusRespDist[] = responsabilidadAtraso.map((r) => ({
    label: r.label, value: r.pct, color: atrasoRespSlot(r.label),
  }));

  // cku_dist: de los tramos atribuidos a "CKU" (cualquier entregable), agrupa
  // por "A cargo" (acargo) — % de ese nombre sobre el total de días de atraso
  // del proyecto COMPLETO (mismo denominador que `responsabilidadAtraso`/
  // `resp_dist`, no solo el total de CKU — más fácil de leer en el reporte).
  const ckuDias: Record<string, number> = {};
  let totalDiasProyecto = 0;
  for (const a of statusAtrasos) {
    for (const r of a.reparto) {
      totalDiasProyecto += r.dias;
      if (r.resp !== "CKU" || r.dias <= 0) continue;
      const nombre = a.acargo !== "—" ? a.acargo : "Sin asignar";
      ckuDias[nombre] = (ckuDias[nombre] ?? 0) + r.dias;
    }
  }
  const ckuDist: StatusRespDist[] = Object.entries(ckuDias)
    .map(([label, v]) => ({
      label,
      value: totalDiasProyecto > 0 ? Math.round((v / totalDiasProyecto) * 100) : 0,
      color: "blue",
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  return {
    project: {
      id: code, name,
      pm: board.pm || "—", sponsor: board.sponsor || "—",
      cku: board.cku || "—", estrategia: board.estrategia || "—",
      alcance: alcance?.trim() ?? "",
    },
    today: toYMD(nowDate),
    plan_date: toYMD(plannedFinish ?? tlEnd),
    timeline_start: toYMD(tlStart),
    timeline_end: toYMD(tlEnd),
    timeline_hint: `Fases VALOR y entregables · ${monthYear(rawMin)} – ${monthYear(rawMax)}`,
    current_band: currentBand,
    late_bands: lateBands,
    spi,
    avance_real: `${progress.pct}%`,
    avance_plan: `${avancePlanificado}%`,
    salud_pct: healthPct,
    salud_estado: saludEstado,
    salud_tone: saludTone,
    atraso_valor: atrasos.length > 0 ? `${atrasoActualDias} d hábiles` : "Sin atrasos",
    atraso_tone: atrasos.length > 0 ? "crit" : "good",
    fecha_cierre_plan: fmtDate(plannedFinish),
    cierre_estimado: fmtDate(estimatedFinish),
    cierre_estimado_sub: slipVsPlan > 0 ? `+${slipVsPlan} días vs plan` : plannedFinish ? "en fecha" : "",
    cierre_estimado_tone: slipVsPlan > 0 ? "warn" : plannedFinish ? "good" : "neutral",
    valor_generado: fmtMoney(valorProyecto),
    roi: roi !== null ? `${Math.round(roi).toLocaleString("en-US")}%` : "—",
    roi_sub: roi !== null ? "Retorno inversión" : "",
    payback: payback !== null ? `${payback.toFixed(1)} meses` : "—",
    phases: statusPhases,
    atrasos: statusAtrasos,
    resp_dist: respDist,
    cku_dist: ckuDist,
    footer_left: `${code ? `${code} ` : ""}${name} · Reporte Ejecutivo PMO`,
    footer_right: "Confidencial · Uso interno",
  };
}

// ─────────────────────────────────────────────────────────────────────
// ATAJO — arma el StatusReportData completo desde los items crudos de un
// board. MISMA lógica que la ventana del Status Card (StatusCardVentana) — extraída
// acá para que cualquier otra pantalla (ej. el reporte de /proyectos) pueda
// mostrar el mismo Status Card sin duplicar el cálculo de atrasos/ROI/salud.
// ─────────────────────────────────────────────────────────────────────
export interface BuildStatusReportForBoardInput {
  board: ProjBoard;
  items: ProjItem[];
  baselines?: Record<string, ProjItemBaseline>;
  atrasoDetalles?: Record<string, AtrasoDetalle>;
  alcance?: string;
  now?: number;
  /** Ver StatusReportInput.siempreEntregables. */
  siempreEntregables?: boolean;
  /** Ver StatusReportInput.ckus. */
  ckus?: ReadonlySet<string>;
}

export function buildStatusReportDataForBoard(input: BuildStatusReportForBoardInput): StatusReportData {
  const { board, items, baselines = {}, atrasoDetalles, alcance = "", now, siempreEntregables, ckus } = input;

  const summary = buildProjectSummary(items);
  const m = buildProjectMetrics({ board, items, baselines });
  const { ac } = calcBoardMetrics(items, baselines);
  const health = boardHealthFromMetrics(m, ac);

  // Beneficio $ se declara UNA vez (Business Case o medición real); Costo $ se
  // ACUMULA item por item — mismo criterio que ProjectReportModal/ProjectDetailView.
  const stageAmounts = projStageAmounts(items);
  const costoProyecto = items.reduce((s, it) => s + it.cost, 0);
  const beneficioParaRoi = stageAmounts?.confirmacion?.benefit ?? stageAmounts?.aprobacion?.benefit ?? stageAmounts?.validacion?.benefit;
  // Benefit Type "SoftSaving" = beneficio no cuantificable de forma rigurosa → Valor/ROI/Payback quedan null ("—").
  // Lo mismo para los proyectos de SIN_VALOR_EN_STATUS_CARD (decisión del usuario).
  const { code, name } = splitBoardName(board.name);
  const isSoftSaving = board.benefitType === "SoftSaving" || SIN_VALOR_EN_STATUS_CARD.has(code);
  const valorProyecto = !isSoftSaving && costoProyecto != null && beneficioParaRoi != null ? beneficioParaRoi - costoProyecto : null;
  const roi = !isSoftSaving && costoProyecto && costoProyecto > 0 ? ((beneficioParaRoi ?? 0) - costoProyecto) / costoProyecto * 100 : null;
  const payback = !isSoftSaving && costoProyecto && beneficioParaRoi && beneficioParaRoi > 0 ? costoProyecto / (beneficioParaRoi / 12) : null;

  const avancePlanificado = calcPlannedProgress(summary.units, summary.phases);

  // Atrasos de Fase 3 (Launch): plantilla vieja → una fila por HITO atrasado del
  // step "Desarrollo por iteraciones..."; plantilla nueva → una fila por STEP.
  // Solo Fase 3 recibe responsable/reparto — Operación/Revisión/Valuación/
  // Aprobación quedan fuera de "Causas de atraso" (no se les asigna nada).
  const hoy = today();
  const fase3Items = items.filter((it) => isFase3(it.grupo));
  const desarrolloItem = fase3Items.find((it) => isDesarrolloPorIteracionesStep(it.name));
  const atrasos = (desarrolloItem
    ? evaluarHitosAtraso(desarrolloItem, hoy)
    : fase3Items.map((it) => evaluarStepAtraso(it, hoy)).filter((x): x is StepAtraso => x !== null)
  ).sort((a, b) => (b.daysLate ?? 0) - (a.daysLate ?? 0));

  // Distribución de responsabilidad del atraso, ponderada por días.
  const responsabilidadAtraso: Responsabilidad[] = (() => {
    if (atrasos.length === 0) return [];
    const dias: Record<string, number> = {};
    const cnt: Record<string, number> = {};
    let totalDias = 0;
    for (const a of atrasos) {
      const td = a.daysLate != null && a.daysLate > 0 ? a.daysLate : 0;
      for (const r of atrasoReparto(atrasoDetalles?.[a.id], td)) {
        dias[r.resp] = (dias[r.resp] ?? 0) + r.dias;
        cnt[r.resp] = (cnt[r.resp] ?? 0) + 1;
        totalDias += r.dias;
      }
    }
    const base = totalDias > 0 ? dias : cnt;
    const denom = totalDias > 0 ? totalDias : Object.values(cnt).reduce((s, n) => s + n, 0);
    return Object.entries(base)
      .map(([label, v]) => ({ label, pct: denom > 0 ? Math.round((v / denom) * 100) : 0 }))
      .sort((a, b) => b.pct - a.pct || a.label.localeCompare(b.label));
  })();

  return buildStatusReportData({
    board, code, name, summary, health, atrasos, atrasoDetalles,
    responsabilidadAtraso, avancePlanificado, valorProyecto, roi, payback, alcance, now, siempreEntregables, ckus,
  });
}
