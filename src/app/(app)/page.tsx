"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtMoney, fmtMoneyShort, fmtDateWithWeekday, today, parseYMD, businessDays } from "@/lib/business";
import { authedFetch, pedirJson } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { useMe } from "@/context/PermissionsContext";
import { calcIniPMHealth, countPlanFuturoDue, iniSaludDelPM } from "@/lib/ini";
import type { BoardHealthData } from "@/lib/proj";
import { buildUnits, calcEvm, detectPlantilla } from "@/lib/projectMetrics";
import { buildProjectSummary, currentPhaseIndex } from "@/lib/projSummary";
import {
  reqStageAmounts, projStageAmounts, sumStageAmounts, type StageAmounts,
  calcPmEvm, calcPmValue, conConfirmacionRoi, type ConfirmacionRoiPm, calcEntregaStats, calcEntregaStatsRaw, calcReprocesoPct, calcReprocesoStats, calcReprocesoStatsRaw, buildReprocesoRowsRaw, buildLateResponsibleRows, buildLateResponsibleRowsRaw,
  isFase1, isFase2, isFase5,
} from "@/lib/dashboard";
import type { DelayMap } from "@/lib/delay";
import { healthStatusFromIndex, pmHealthStatus, vemCfg, EVM_PESOS_TXT, EVM_WEIGHTS, FUENTES_EVM, HEALTH_CFG, VEM_RANGOS_TXT, type HealthStatus } from "@/lib/health";
import { calcNpsFromRecords, npsCfg } from "@/lib/nps";
import { REQ_ACTIVE_GRUPOS } from "@/lib/req";
import { resumenPorClase } from "@/lib/claseCard";
import type { CalMap, ClaseEntry, DashboardData, IniItem, NpsRecord, OnHoldDoc, ProjBoard, ProjItem, ReqItem } from "@/types";
import { OnHoldChip } from "@/components/OnHoldButton";
import { ErrorBox, Loader } from "@/components/ui";
import NpsModal from "@/components/NpsModal";
import NpsRangesModal from "@/components/NpsRangesModal";
import ValueGateModal from "@/components/ValueGateModal";
import ValueGatePendingModal from "@/components/ValueGatePendingModal";
import PMValueModal from "@/components/PMValueModal";
import KpiModal from "@/components/KpiModal";
import ReprocesoDetailModal from "@/components/ReprocesoDetailModal";
import EntregaDetailModal from "@/components/EntregaDetailModal";
import { colorIndicadorCku, computeKpi, kpiColorFor, metaConfirmacionAcumulada, ratioConfirmacion } from "@/lib/kpi";
import {
  avanceRoi, colorDeTono, conteoVpaActions, evmDelEquipo, isHiddenFromControlTower, META_CONFIRMACION_ROI_ANUAL, metaRoiALaFecha,
  tonoAvanceRoi, tonoEntregas, vpaActionsVisibles,
} from "@/lib/controlTower";
import type { EnOnHold } from "@/lib/onHold";
import WeeklyProgressChart from "@/components/WeeklyProgressChart";
import NotificationsBell from "@/components/NotificationsBell";
import PreprodRestoreDatesModal from "@/components/PreprodRestoreDatesModal";
import BuenasNoticias from "@/components/BuenasNoticias";
import PmScoreboard, { playerPalette } from "@/components/PmScoreboard";
import MetricCell from "@/components/MetricCell";
import VpaPlayerCard from "@/components/VpaPlayerCard";
import { listPMs, pmLabel } from "@/lib/players";
import { metodologiaActual, metodologiaPromedioActual, type MetodologiaMap } from "@/lib/metodologia";

const INI_HEALTH_CFG = HEALTH_CFG;

// Proyectos ocultos de la VISTA del Control Tower (PM-014): ver isHiddenFromControlTower en lib/controlTower.ts.

export default function ControlTowerPage() {
  const { data, enPausa, loading, error } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  if (loading && !data) return <Loader />;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;
  return <ControlTower data={data} enPausa={enPausa} />;
}

// `data` ya viene SIN los Proyectos y PML en On Hold (no cuentan en ninguna métrica); `enPausa`
// los trae solo para listarlos en la franja «On Hold» de la tarjeta de cada PM.
function ControlTower({ data, enPausa }: { data: DashboardData; enPausa: EnOnHold }) {
  const router = useRouter();
  const { me } = useMe();
  const greetName = me?.displayName || "";
  const [showNps, setShowNps] = useState(false);
  const [showValueGate, setShowValueGate] = useState(false);
  const [vgPendingRow, setVgPendingRow] = useState<ValueGateRow | null>(null);
  const [showReprocesoDetail, setShowReprocesoDetail] = useState(false);
  const [showEntregaDetail, setShowEntregaDetail] = useState(false);
  const [showPreprodDates, setShowPreprodDates] = useState(false);
  const [hardOnly, setHardOnly] = useState(false); // filtro "Solo HardSaving" para Costo & Beneficio
  const [pmView, setPmView] = useState<"tabla" | "tarjetas">("tarjetas"); // vista de Portafolios por PM (default: Tarjetas)

  const { ini, req, proj, projBoards, projItemBaselines, calMap, nps, npsRecords, delayAttributions: delays, reprocesoAttributions: reproceso, metodologiaCalifs, clases } = data;
  // Para listas que muestran proyectos por nombre (Value Gate) — projBoards
  // SIN filtrar sigue siendo la base de todos los cálculos/KPIs.
  const visibleProjBoards = projBoards.filter((b) => !isHiddenFromControlTower(b.name));

  // Confirmación del PORTAFOLIO (Costo & Beneficio + Pipeline), vía ROI — ver
  // calcConfirmacionRoi en lib/dashboard.ts. Fetch APARTE del dashboard
  // principal (fuente externa más lenta, Google Sheets vía Apps Script) —
  // null mientras carga; el KPI por PM sigue con su propia Confirmación de
  // Monday (pmValueHard.confirmacionBenefit, sin cambios).
  const [confirmacionRoi, setConfirmacionRoi] = useState<number | null>(null);
  // Su reparto por PM (Luis: T0 + T4→T5 · David: T1→T3) — reemplaza la
  // Confirmación de Monday en sus Players; vacío mientras carga.
  const [confirmacionRoiPm, setConfirmacionRoiPm] = useState<Record<string, ConfirmacionRoiPm>>({});
  // La carga puede tardar (~10-15 s) o fallar (Apps Script da 404 intermitentes): mientras
  // tanto NO se muestra $0, que parecería un resultado real: "…" al cargar, "reintentar" si falló.
  const [confirmacionRoiFallo, setConfirmacionRoiFallo] = useState(false);
  const cargarConfirmacionRoi = useCallback(() => {
    authedFetch("/api/dashboard/confirmacion-roi")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((d: { confirmacionBenefit: number; porPm?: Record<string, ConfirmacionRoiPm> }) => {
        setConfirmacionRoi(d.confirmacionBenefit);
        setConfirmacionRoiPm(d.porPm ?? {});
      })
      .catch((err) => {
        console.warn("Confirmación ROI: no se pudo cargar:", err);
        setConfirmacionRoiFallo(true);
      });
  }, []);
  useEffect(() => { cargarConfirmacionRoi(); }, [cargarConfirmacionRoi]);
  const reintentarConfirmacionRoi = () => { setConfirmacionRoiFallo(false); cargarConfirmacionRoi(); };

  // Fechas de restauración de Pre-producción, administradas a mano en el popup
  // (ver PreprodRestoreDatesModal) — null mientras carga. El banner solo
  // muestra la más próxima A FUTURO (hoy incluido); las pasadas quedan en la
  // lista (atenuadas en el popup) por si sirven de referencia.
  const [preprodDates, setPreprodDates] = useState<string[] | null>(null);
  useEffect(() => {
    authedFetch("/api/preprod-restore-dates")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((d: { dates: string[] }) => setPreprodDates(d.dates))
      .catch((err) => console.warn("Fechas de restauración Pre-producción: no se pudo cargar:", err));
  }, []);
  // En vivo: las fechas que otro cambie en el popup se ven sin recargar.
  useRecargaEnVivo<{ dates: string[] }>({
    url: preprodDates ? "/api/preprod-restore-dates" : null,
    cargar: () => pedirJson<{ dates: string[] }>("/api/preprod-restore-dates", "silenciosa"),
    aplicar: (d) => setPreprodDates(d.dates),
  });
  const nextPreprodDate = useMemo(() => {
    if (!preprodDates) return null;
    const todayMs = today().getTime();
    const future = preprodDates
      .map((d) => parseYMD(d))
      .filter((d): d is Date => !!d && d.getTime() >= todayMs)
      .sort((a, b) => a.getTime() - b.getTime());
    return future[0] ?? null;
  }, [preprodDates]);
  const preprodBusinessDays = nextPreprodDate ? businessDays(today(), nextPreprodDate, true) : null;

  // Todas las derivaciones dependen solo de los datos (estáticos entre refreshes) y del
  // filtro hardOnly. Se memoizan para no recalcular al abrir modales o cambiar de vista.
  const {
    boardHealthMap, boardCompleteMap,
    allPMs, teamPartes, vemPct, hColor, hBg, hLabel, hIcon,
    totalCost, colValidacionCost, colValidacionBenefit, colAprobacionCost, colAprobacionBenefit,
    pipelineAgg, boardPhase125, reqPhase125, valueGateAvgHealth,
    vpaActions, vpaPending, vgEnTiempo, vgHoy, vgAtrasado,
    entOn, entLate, entTotal, entPct, entColor, entLateRows,
    mainReprocesoStats, mainReprocesoPct, mainRepColor, mainReprocesoRows,
  } = useMemo(() => {
  // ── Board health map + VEM del equipo ──
  // SPI/CPI/Scope/EVM de cada board salen de la medición única de proyectos
  // (projectMetrics.ts — misma fórmula que el Status Card/reporte por proyecto
  // y que /proyectos → "Ver cálculo"). La nota EVM del equipo es el promedio
  // PONDERADO de Iniciativas y de las Clases A, B y C — compartida con la
  // Reunión Diaria (ver evmDelEquipo en lib/controlTower.ts).
  const { boardHealthMap, boardCompleteMap, allPMs, teamPartes, teamVem } = evmDelEquipo({
    ini, req, proj, projBoards, projItemBaselines, calMap, clases,
  });
  const vemPct = teamVem !== null ? Math.round(teamVem * 100) : null;
  // Estado del equipo = el de su nota EVM (el % de arriba) con los mismos umbrales que cada PM
  // (VEM_THRESHOLDS). Ya no es «el peor de los PMs»; sin nota queda «Sin datos».
  const teamStatus: HealthStatus | null = healthStatusFromIndex(teamVem);
  const teamCfg = teamStatus ? HEALTH_CFG[teamStatus] : null;
  const hColor = teamCfg?.color ?? "#6b7280";
  const hBg    = teamCfg?.bg ?? "var(--health-neutral-bg)";
  const hLabel = teamCfg?.label ?? "Sin datos";
  const hIcon  = teamCfg?.icon ?? "—";

  // ── Costos y beneficios totales (REQ + Proyectos) ──
  // 3 etapas evaluadas de forma DESCENDENTE (Confirmación VPC > Aprobación VPB >
  // Validación VPA) por reqStage/resolveProjStage. Filtro "Solo HardSaving": limita a
  // los ítems/boards con Benefit Type = HardSaving.
  const hardBoardIds = new Set(projBoards.filter((b) => b.benefitType === "HardSaving").map((b) => b.id));

  const reqStages = req
    .filter((r) => !hardOnly || r.benefitType === "HardSaving")
    .map(reqStageAmounts)
    .filter((s): s is StageAmounts => s != null);

  const projItemsByBoard = new Map<string, ProjItem[]>();
  for (const r of proj) {
    if (hardOnly && !hardBoardIds.has(r.boardId)) continue;
    const arr = projItemsByBoard.get(r.boardId);
    if (arr) arr.push(r); else projItemsByBoard.set(r.boardId, [r]);
  }
  const projStages = [...projItemsByBoard.values()]
    .map(projStageAmounts)
    .filter((s): s is StageAmounts => s != null);

  // Etapas ACUMULATIVAS: Aprobación incluye a los confirmados (a su valor aprobado /
  // Business Case); Confirmación es el subconjunto ya medido. Total = Validación +
  // Aprobación (Confirmación no se re-suma). El Beneficio grande usa Aprobación.
  const colAgg = sumStageAmounts([...reqStages, ...projStages]);
  const colValidacionCost = colAgg.validacion.cost, colValidacionBenefit = colAgg.validacion.benefit;
  const colAprobacionCost = colAgg.aprobacion.cost, colAprobacionBenefit = colAgg.aprobacion.benefit;
  const totalCost = colAgg.totalCost;

  // ── Pipeline (tarjeta fija a Solo HardSaving, independiente del toggle
  // "hardOnly" de la tarjeta Costo & Beneficio de arriba) ──
  const pipelineReqStages = req
    .filter((r) => r.benefitType === "HardSaving")
    .map(reqStageAmounts)
    .filter((s): s is StageAmounts => s != null);
  const pipelineProjItemsByBoard = new Map<string, ProjItem[]>();
  for (const r of proj) {
    if (!hardBoardIds.has(r.boardId)) continue;
    const arr = pipelineProjItemsByBoard.get(r.boardId);
    if (arr) arr.push(r); else pipelineProjItemsByBoard.set(r.boardId, [r]);
  }
  const pipelineProjStages = [...pipelineProjItemsByBoard.values()].map(projStageAmounts).filter((s): s is StageAmounts => s != null);
  const pipelineAgg = sumStageAmounts([...pipelineReqStages, ...pipelineProjStages]);

  // ── Value Gate (Fase 1/2/5): en qué fase está CADA proyecto AHORA MISMO
  // (currentPhaseIndex — la primera fase que aún no está 100% Done), y su
  // salud EVM calculada SOLO con units/items de Valuación+Aprobación+Confirmación
  // (buildUnits + calcEvm, misma fórmula única de projectMetrics.ts, pero con
  // el input filtrado a esas 3 fases). Un proyecto cuya fase actual sea Launch
  // (Fase 3) u Operación (Fase 4) no entra en ninguna columna de esta tarjeta.
  // Los proyectos ya completados (cerrados) SÍ se muestran — quedan en
  // Confirmación como constancia de que ya pasaron por esa fase.
  const hoy = today();
  const boardPhase125 = new Map<string, { faseKey: "valuacion" | "aprobacion" | "revision"; healthIndex: number | null; healthStatus: HealthStatus | null; pending: ValueGatePendingRow[] }>();
  projBoards.forEach((b) => {
    const boardItems = proj.filter((r) => r.boardId === b.id);
    if (boardItems.length === 0) return;
    const curPhases = buildProjectSummary(boardItems).phases;
    const curIdx = currentPhaseIndex(curPhases);
    let faseKey: "valuacion" | "aprobacion" | "revision" | null;
    if (curIdx === -1) {
      faseKey = "revision"; // proyecto completo — ya pasó por esa fase (ahora "Confirmación" en la UI)
    } else {
      const curGrupo = curPhases[curIdx].grupo;
      faseKey = isFase1(curGrupo) ? "valuacion" : isFase2(curGrupo) ? "aprobacion" : isFase5(curGrupo) ? "revision" : null;
    }
    if (!faseKey) return; // fase actual es Launch u Operación → fuera de esta tarjeta

    const plantilla = detectPlantilla(boardItems);
    const units125 = buildUnits(boardItems, plantilla, hoy).filter((u) => isFase1(u.fase) || isFase2(u.fase) || isFase5(u.fase));
    const items125 = boardItems.filter((it) => isFase1(it.grupo) || isFase2(it.grupo) || isFase5(it.grupo));
    const healthIndex = calcEvm(units125, items125, projItemBaselines, hoy).evm;
    // Pendientes = las mismas units125 que ya no están Done — el detalle que
    // se ve al hacer clic en el proyecto (ver ValueGatePendingModal).
    const pending: ValueGatePendingRow[] = units125
      .filter((u) => !u.entregada)
      .map((u) => ({ name: u.name, fase: u.fase, deadline: u.limitDate, status: u.status, atrasada: u.atrasada }));
    boardPhase125.set(b.id, { faseKey, healthIndex, healthStatus: healthStatusFromIndex(healthIndex), pending });
  });

  // PML (Requerimientos) en fase 1/2/5: r.grupo YA es el label corto
  // (reqProcess lo resuelve con REQ_GROUP_LABEL), así que el match es directo.
  // La salud es r.vem, la misma métrica que usa la Sección "PML" de la
  // tarjeta de PM — no hay que recalcular EVM como en proyectos.
  const REQ_FASEKEY_BY_GRUPO: Record<string, "valuacion" | "aprobacion" | "revision"> = {
    "Valuación": "valuacion",
    "Aprobación": "aprobacion",
    "Cierre ROI": "revision",
  };
  const reqPhase125 = new Map<string, { faseKey: "valuacion" | "aprobacion" | "revision"; healthIndex: number | null; healthStatus: HealthStatus | null }>();
  req.forEach((r) => {
    const faseKey = REQ_FASEKEY_BY_GRUPO[r.grupo];
    if (!faseKey) return;
    reqPhase125.set(r.id, { faseKey, healthIndex: r.vem, healthStatus: healthStatusFromIndex(r.vem) });
  });

  // Nota general del EVM de la tarjeta Value Gate: promedio simple de la
  // salud (healthIndex/vem) de TODO lo que aparece en las 3 columnas —
  // proyectos + PML — sin ponderar por tipo, para tener un solo número que
  // resuma el estado de Valuación+Aprobación+Confirmación. Los proyectos ocultos
  // de la vista (HIDDEN_FROM_CONTROL_TOWER) tampoco entran acá — el badge
  // dice explícitamente que resume "todo lo listado abajo".
  const hiddenBoardIdsVG = new Set(projBoards.filter((b) => isHiddenFromControlTower(b.name)).map((b) => b.id));
  const valueGateHealthValues = [
    ...[...boardPhase125.entries()].filter(([id]) => !hiddenBoardIdsVG.has(id)).map(([, p]) => p.healthIndex),
    ...[...reqPhase125.values()].map((p) => p.healthIndex),
  ].filter((v): v is number => v != null);
  const valueGateAvgHealth = valueGateHealthValues.length
    ? valueGateHealthValues.reduce((s, v) => s + v, 0) / valueGateHealthValues.length
    : null;

  // ── VPA Actions ──
  // Acciones que debe realizar el VPA, con visibilidad de su estado — toda la
  // lógica (qué steps de Proyecto / qué fases de REQ cuentan) vive en
  // lib/vpaActions.ts (pura, con test).
  const vpaActions = vpaActionsVisibles(proj, req);
  const { pendientes: vpaPending, enTiempo: vgEnTiempo, hoy: vgHoy, atrasado: vgAtrasado } = conteoVpaActions(vpaActions);

  // ── Cumplimiento de Entrega (tarjeta principal) ──
  // % REAL sin excusas: REQ cerrados + hitos ÚNICOS de Proyectos (por PMS ID — el
  // mismo hito se repite como subitem en varios steps del ciclo de vida; cada hito
  // pesa 1 unidad, aportando su propio % entre sus ocurrencias ya Done) + Iniciativas
  // APROBADAS (retrospectivo vía Meeting 1/Meeting 2, ver iniEntregaVerdict). Cuenta
  // TODO atraso sin importar el responsable asignado. Players/KPI sí excusan por
  // responsable (ver calcEntregaStats, usada en calcPmMetrics y en la tarjeta de PM).
  const { onTime: entOn, late: entLate, total: entTotal, pct: entPct } = calcEntregaStatsRaw(req, proj, ini);
  const entColor = colorDeTono(tonoEntregas(entPct));
  const entLateRows = buildLateResponsibleRowsRaw(req, proj, projBoards, delays, ini);

  // ── Calidad de Entregas (Reproceso) ──
  // % de unidades "limpias" (REQ cerrados + fases de proyecto completadas) sin
  // reproceso imputable al PM. Misma regla de excusa que Cumplimiento de Entrega.
  // Equipo: promedio de la nota vigente de cada PM.
  const teamMetodologiaPct = metodologiaPromedioActual(metodologiaCalifs, listPMs(ini, req));
  const reprocesoStats = calcReprocesoStats(req, proj, reproceso, ini);
  const teamReprocesoPct = reprocesoStats.pct;

  // Variante "real, sin filtros" — SOLO para la tarjeta principal del Control Tower
  // (Players/KPI siguen con la regla de excusa de arriba). Cuenta únicamente las
  // unidades con selección ya hecha en el dropdown de Reproceso: "Sin reproceso" = 100,
  // cualquier otra selección = 0; sin selección se ignora.
  const mainReprocesoStats = calcReprocesoStatsRaw(req, proj, reproceso, ini);
  const mainReprocesoPct = mainReprocesoStats.pct;
  const mainRepColor = colorDeTono(tonoEntregas(mainReprocesoPct));
  const mainReprocesoRows = buildReprocesoRowsRaw(req, proj, projBoards, reproceso, ini);

  // ── KPI PMO ──
  // Beneficio HardSaving del KPI: etapas Aprobación VPB y Confirmación VPC por separado
  // (excluye Validación), independiente del toggle "Solo HardSaving" de la tarjeta
  // (siempre HardSaving). Ver computeBenefitKpi en lib/kpi.ts para el reparto 70/30.
  const kpiReqStages = req
    .filter((r) => r.benefitType === "HardSaving")
    .map(reqStageAmounts)
    .filter((s): s is StageAmounts => s != null);
  const kpiProjItemsByBoard = new Map<string, ProjItem[]>();
  for (const r of proj) {
    if (!hardBoardIds.has(r.boardId)) continue;
    const arr = kpiProjItemsByBoard.get(r.boardId);
    if (arr) arr.push(r); else kpiProjItemsByBoard.set(r.boardId, [r]);
  }
  const kpiProjStages = [...kpiProjItemsByBoard.values()]
    .map(projStageAmounts)
    .filter((s): s is StageAmounts => s != null);
  // Acumulativo: Aprobación incluye a los confirmados (a su valor aprobado / BC).
  const kpiAgg = sumStageAmounts([...kpiReqStages, ...kpiProjStages]);
  const kpiBenefitAprobado = kpiAgg.aprobacion.benefit;
  const kpiBenefitConfirmado = kpiAgg.confirmacion.benefit;

  // Reproceso del equipo (componente del KPI, peso 10) — ver teamReprocesoPct arriba.
  const kpi = computeKpi({ evm: teamVem, nps: nps.nps, benefitAprobado: kpiBenefitAprobado, benefitConfirmado: kpiBenefitConfirmado, entregasPct: entPct, reprocesoPct: teamReprocesoPct, metodologiaPct: teamMetodologiaPct });
  const kpiPct = Math.round(kpi.score);
  const kpiAchievable = kpi.achievable; // 80 hoy (el 5º componente está pendiente)
  const kpiColor = kpiColorFor(kpi.ratio);

  return {
    boardHealthMap, boardCompleteMap,
    allPMs, teamPartes, vemPct, hColor, hBg, hLabel, hIcon,
    totalCost, colValidacionCost, colValidacionBenefit, colAprobacionCost, colAprobacionBenefit,
    pipelineAgg, boardPhase125, reqPhase125, valueGateAvgHealth,
    vpaActions, vpaPending, vgEnTiempo, vgHoy, vgAtrasado,
    entOn, entLate, entTotal, entPct, entColor, entLateRows,
    mainReprocesoStats, mainReprocesoPct, mainRepColor, mainReprocesoRows,
    kpi, kpiPct, kpiAchievable, kpiColor,
  };
  }, [ini, req, proj, projBoards, projItemBaselines, calMap, nps, hardOnly, delays, reproceso, metodologiaCalifs, clases]);

  return (
    <div>
      {/* Próxima restauración de Pre-producción — fechas administradas a mano
          (ver PreprodRestoreDatesModal). Afuera del cuadro de saludo/campanita,
          alineado a la derecha ("float right"), tamaño justo al contenido. */}
      <div className="mb-2 flex flex-wrap justify-end gap-2">
        <BuenasNoticias />
        <button
          onClick={() => setShowPreprodDates(true)}
          // Teléfono: puede bajar de línea (en una sola era más ancho que la pantalla y se cortaba a la izquierda).
          className="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg border px-3 py-1.5 text-left text-[0.78rem] md:shrink-0 md:flex-nowrap md:whitespace-nowrap"
          style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
          title="Ver y administrar las próximas fechas de restauración de Pre-producción"
        >
          <span className="font-semibold text-[var(--text-primary)]">Próxima restauración de Pre-producción:</span>
          {nextPreprodDate ? (
            <>
              <span className="capitalize">{fmtDateWithWeekday(nextPreprodDate)}</span>
              <span className="text-[var(--text-muted)]">(faltan {preprodBusinessDays} día{preprodBusinessDays === 1 ? "" : "s"})</span>
            </>
          ) : (
            <span className="text-[var(--text-muted)]">sin fecha programada</span>
          )}
        </button>
      </div>

      {/* Saludo + acceso directo a la campanita de notificaciones (arriba de todo). */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
        <span className="text-xl font-bold text-[var(--text-primary)]">
          Hola{greetName ? `, ${greetName}` : ""} 👋
        </span>

        <div className="flex items-center gap-2">
          <span className="text-[0.85rem] font-semibold text-[var(--text-secondary)]">Mira las acciones pendientes</span>
          <NotificationsBell />
        </div>
      </div>

      {/* ── Resumen: tarjetas núcleo del equipo — mismo orden que las tarjetas de PM
          y la tabla de KPI: EVM, Beneficio, Calidad de Entregas, Cumplimiento de
          Entrega, NPS. VPA Actions (fuera del KPI) queda al final. ── */}
      <div className="mb-4">
        {/* Teléfono: de 2 en 2 y más compactas (antes una por fila, ~170 px de alto cada una). */}
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fit,minmax(210px,1fr))] md:gap-4">

          {/* EVM */}
          <div className="flex flex-col justify-center rounded-xl border-2 p-3 text-center md:p-5" style={{ background: "var(--bg-surface)", borderColor: hColor }}>
            <div className="mb-2 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-secondary)] md:text-[0.82rem]">EVM · PMO</div>
            <div className="text-[2rem] font-extrabold leading-none md:text-5xl" style={{ color: hColor }}>
              {vemPct !== null ? `${vemPct}%` : "—"}
            </div>
            <div className="mt-2 flex justify-center">
              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.72rem] font-bold" style={{ color: hColor, background: hBg }}>{hIcon} {hLabel}</span>
            </div>
            <div
              className="flex flex-wrap justify-center gap-x-3 gap-y-1 pt-3 text-[0.78rem] font-semibold text-[var(--text-muted)]"
              title={`Nota EVM ponderada: ${EVM_PESOS_TXT}`}
            >
              {FUENTES_EVM.map((f) => teamPartes[f] !== null && (
                <span key={f}>
                  {f === "ini" ? "INI" : f} {Math.round((teamPartes[f] as number) * 100)}%{" "}
                  <span className="font-normal opacity-70">·{Math.round(EVM_WEIGHTS[f] * 100)}%</span>
                </span>
              ))}
            </div>
          </div>

          {/* Costo & Beneficio — REQ + Proyectos */}
          <div className="flex flex-col justify-center rounded-xl border-2 p-3 text-center md:p-5" style={{ background: "var(--bg-surface)", borderColor: hardOnly ? "var(--ok)" : "var(--accent)" }}>
            <div className="mb-2 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-secondary)] md:text-[0.82rem]">Costo &amp; Beneficio</div>
            <div className="text-[1.35rem] font-extrabold leading-none md:text-[2rem]" style={{ color: "var(--ok)" }} title="Beneficio de la etapa Aprobación VPB">{fmtMoney(colAprobacionBenefit)}</div>
            <div className="mt-1 text-[0.78rem] font-semibold text-[var(--text-muted)]">
              Costo <span style={{ color: "var(--info)" }}>{fmtMoney(totalCost)}</span>
            </div>
            <div className="flex flex-col gap-0.5 pt-3 text-[0.72rem] font-semibold text-[var(--text-muted)]">
              <span>Validación <span style={{ color: "var(--info)" }}>{fmtMoney(colValidacionCost)}</span> / <span style={{ color: "var(--ok)" }}>{fmtMoney(colValidacionBenefit)}</span></span>
              <span>Aprobación <span style={{ color: "var(--info)" }}>{fmtMoney(colAprobacionCost)}</span> / <span style={{ color: "var(--ok)" }}>{fmtMoney(colAprobacionBenefit)}</span></span>
              <span title="Ahorro real con Ducafast (ROI 003) + Ahorro $ de Clonación de Files — no tiene costo asociado (es puro ahorro) ni cambia con el toggle Solo HardSaving">
                Confirmación (ROI){" "}
                {confirmacionRoi != null ? (
                  <span style={{ color: "var(--ok)" }}>{fmtMoney(confirmacionRoi)}</span>
                ) : confirmacionRoiFallo ? (
                  <button onClick={reintentarConfirmacionRoi} className="font-semibold underline" style={{ color: "var(--bad)" }}>no disponible · reintentar</button>
                ) : (
                  <span style={{ color: "var(--ok)" }}>…</span>
                )}
              </span>
              <button
                onClick={() => setHardOnly((v) => !v)}
                title="Filtrar Costo y Beneficio a solo HardSaving (afecta también el beneficio por PM)"
                className="mt-1.5 self-center rounded-full border px-3 py-1 text-[0.64rem] font-bold uppercase tracking-wide transition-colors"
                style={hardOnly
                  ? { borderColor: "var(--ok)", color: "var(--ok)", background: "var(--ok-bg)" }
                  : { borderColor: "var(--border)", color: "var(--text-muted)" }}
              >
                {hardOnly ? "✓ Solo HardSaving" : "Solo HardSaving"}
              </button>
            </div>
          </div>

          {/* Calidad de Entregas — % REAL sin filtros: solo unidades ya seleccionadas en el
              dropdown de Reproceso ("Sin reproceso" = limpia, cualquier otra selección =
              con reproceso; sin selección se ignora). Regla exclusiva de esta tarjeta —
              Players/KPI siguen con la regla de excusa. */}
          <div
            onClick={() => setShowReprocesoDetail(true)}
            title="% real: solo cuenta unidades con selección ya hecha en el dropdown de Reproceso. 'Sin reproceso' = limpia; cualquier otra selección (incluido PM) = con reproceso. Sin selección se ignora. Click para ver detalle."
            className="flex cursor-pointer flex-col justify-center rounded-xl border-2 p-3 text-center md:p-5 transition-transform hover:-translate-y-0.5" style={{ background: "var(--bg-surface)", borderColor: mainRepColor }}
          >
            <div className="mb-2 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-secondary)] md:text-[0.82rem]">Calidad de Entregas</div>
            <div className="text-[2rem] font-extrabold leading-none md:text-5xl" style={{ color: mainRepColor }}>
              {mainReprocesoPct !== null ? `${mainReprocesoPct}%` : "—"}
            </div>
            <div className="mt-2 text-[0.8rem] font-bold uppercase tracking-wide" style={{ color: mainRepColor }}>de calidad</div>
            <div className="flex flex-col items-center gap-1 pt-3 text-[0.78rem] font-semibold text-[var(--text-muted)]">
              <span style={{ color: "var(--ok)" }}>{mainReprocesoStats.limpias} sin reproceso</span>
              <span style={{ color: "var(--bad)" }}>{mainReprocesoStats.conReproceso} con reproceso</span>
              <span>{mainReprocesoStats.total} entregados</span>
            </div>
          </div>

          {/* Cumplimiento de Entrega — % real: TODO atraso cuenta, sin excusar por responsable */}
          <div
            onClick={() => setShowEntregaDetail(true)}
            title="% real: cuenta TODO PML/hito atrasado, sin importar el responsable asignado (a diferencia de Players/KPI, que sí excusan por responsable). Click para ver detalle."
            className="flex cursor-pointer flex-col justify-center rounded-xl border-2 p-3 text-center md:p-5 transition-transform hover:-translate-y-0.5" style={{ background: "var(--bg-surface)", borderColor: entColor }}
          >
            <div className="mb-2 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-secondary)] md:text-[0.82rem]">Cumplimiento de Entrega</div>
            <div className="text-[2rem] font-extrabold leading-none md:text-5xl" style={{ color: entColor }}>
              {entPct !== null ? `${entPct}%` : "—"}
            </div>
            <div className="mt-2 text-[0.8rem] font-bold uppercase tracking-wide" style={{ color: entColor }}>A tiempo</div>
            <div className="flex flex-col items-center gap-1 pt-3 text-[0.78rem] font-semibold text-[var(--text-muted)]">
              <span style={{ color: "var(--ok)" }}>{entOn} a tiempo</span>
              <span style={{ color: "var(--bad)" }}>{entLate} con atraso</span>
              <span>{entTotal} entregas</span>
            </div>
          </div>

          {/* NPS — encuesta PMO */}
          {(() => {
            const cfg = npsCfg(nps.nps);
            const npsColor = cfg?.color ?? "#6b7280";
            return (
              <div
                onClick={() => setShowNps(true)}
                title="Ver detalle NPS"
                className="flex cursor-pointer flex-col justify-center rounded-xl border-2 p-3 text-center md:p-5 transition-transform hover:-translate-y-0.5"
                style={{ background: "var(--bg-surface)", borderColor: npsColor }}
              >
                <div className="mb-2 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-secondary)] md:text-[0.82rem]">NPS</div>
                <div className="text-[2rem] font-extrabold leading-none md:text-5xl" style={{ color: npsColor }}>
                  {nps.nps !== null ? nps.nps : "—"}
                </div>
                <div className="mt-2 text-[0.8rem] font-bold uppercase tracking-wide" style={{ color: npsColor }}>
                  {cfg?.label ?? "Sin datos"}
                </div>
                <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 pt-3 text-[0.78rem] font-semibold text-[var(--text-muted)]">
                  <span style={{ color: "var(--ok)" }}>{nps.promoters} prom.</span>
                  <span style={{ color: "var(--bad)" }}>{nps.detractors} detr.</span>
                  <span>{nps.total} resp.</span>
                </div>
              </div>
            );
          })()}

          {/* VPA Actions — subida al bloque de tarjetas de resumen */}
          <div
            onClick={() => setShowValueGate(true)}
            title="Ver acciones del VPA"
            className="flex cursor-pointer flex-col justify-center rounded-xl border-2 p-3 text-center md:p-5 transition-transform hover:-translate-y-0.5"
            style={{ background: "var(--bg-surface)", borderColor: "#8b5cf6" }}
          >
            <div className="mb-2 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-secondary)] md:text-[0.82rem]">VPA Actions</div>
            <div className="text-[2rem] font-extrabold leading-none md:text-5xl" style={{ color: "#8b5cf6" }}>{vpaPending.length}</div>
            <div className="mt-2 text-[0.8rem] font-bold uppercase tracking-wide text-[var(--text-muted)]">Pendientes</div>
            <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 pt-3 text-[0.78rem] font-semibold">
              <span style={{ color: "#10b981" }}>✓ {vgEnTiempo} En Tiempo</span>
              <span style={{ color: "#f59e0b" }}>⚠ {vgHoy} Hoy</span>
              <span style={{ color: "#ef4444" }}>✕ {vgAtrasado} Atrasado</span>
            </div>
          </div>

        </div>

      </div>

      {/* Fases 1·2·5 (Valuación/Aprobación/Confirmación) + Pipeline HardSaving —
          entre las tarjetas principales y Portafolios por PM. */}
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">

        {/* Value Gate: en qué fase (Valuación/Aprobación/Confirmación) está cada
            proyecto Y cada PML AHORA MISMO, con su salud calculada solo con
            esas 3 fases (boardPhase125 para proyectos vía EVM escalado;
            reqPhase125 para PML vía su propio VEM). Launch (Fase 3) y
            Operación (Fase 4) no entran — ni como columna ni en el cálculo
            de salud. Mismas líneas divisorias verticales que separan las
            secciones (Iniciativas/PML/PM) en las tarjetas de PM, para que
            las 3 columnas no se vean corridas entre sí. */}
        <div className="rounded-xl border-2" style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
          <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3">
            <span className="text-[0.82rem] font-bold uppercase tracking-wider text-[var(--text-secondary)]">Value Gate</span>
            {valueGateAvgHealth != null && (() => {
              const cfg = vemCfg(valueGateAvgHealth);
              return (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[0.62rem] font-bold leading-none"
                  style={{ color: cfg.color, background: cfg.bg }}
                  title="EVM promedio de todo lo listado abajo (proyectos + PML en Valuación/Aprobación/Confirmación)"
                >
                  {cfg.icon} {cfg.label} · {Math.round(valueGateAvgHealth * 100)}%
                </span>
              );
            })()}
          </div>
          {/* Teléfono: las tres fases apiladas (lado a lado los IDs se partían en dos líneas). */}
          <div className="flex flex-col border-t md:flex-row" style={{ borderColor: "var(--border)" }}>
            <ValueGateColumn label="Valuación" rows={valueGateRows("valuacion", visibleProjBoards, boardPhase125, req, reqPhase125)} onSelect={setVgPendingRow} />
            <div className="h-px flex-shrink-0 md:h-auto md:w-px" style={{ background: "var(--border)" }} />
            <ValueGateColumn label="Aprobación" rows={valueGateRows("aprobacion", visibleProjBoards, boardPhase125, req, reqPhase125)} onSelect={setVgPendingRow} />
            <div className="h-px flex-shrink-0 md:h-auto md:w-px" style={{ background: "var(--border)" }} />
            <ValueGateColumn label="Confirmación" rows={valueGateRows("revision", visibleProjBoards, boardPhase125, req, reqPhase125)} onSelect={setVgPendingRow} />
          </div>
        </div>

        {/* Pipeline — solo el Beneficio HardSaving de cada etapa, como funnel
            (barras decrecientes): Validación → Aprobación → Confirmación. */}
        <div className="rounded-xl border-2 p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--ok)" }}>
          <div className="mb-3 text-[0.82rem] font-bold uppercase tracking-wider text-[var(--text-secondary)]">Pipeline · HardSaving</div>
          <div className="flex flex-col gap-3">
            {(() => {
              // Validación/Aprobación: barras relativas a la etapa MÁS GRANDE. (Antes, a Validación: con
              // Validación en $0 el máximo quedaba en 1 y Aprobación salía al 65 millones %.)
              const funnelStages = [
                { label: "Validación", value: pipelineAgg.validacion.benefit },
                { label: "Aprobación", value: pipelineAgg.aprobacion.benefit },
              ];
              const max = Math.max(...funnelStages.map((s) => s.value), 1);

              // Confirmación (ROI): ya NO es un paso del funnel — es una barra de
              // PROGRESO contra la meta "a la fecha": la meta ANUAL ($250k) dividida en
              // 12 y multiplicada por los MESES COMPLETOS que ya pasaron del año (ver
              // metaRoiALaFecha en lib/controlTower.ts, la misma que usa la Reunión
              // Diaria). El semáforo (tonoAvanceRoi) y el % se calculan sobre ESA meta.
              const { meses: mesesCompletos, meta: metaAFecha } = metaRoiALaFecha();
              // Sin dato todavía (cargando o fallo): ni monto, ni %, ni semáforo — un $0 en rojo
              // se leería como «no hemos confirmado nada».
              const confirmacionListo = confirmacionRoi != null;
              const confirmacionValue = confirmacionRoi ?? 0;
              const confirmacionPct = avanceRoi(confirmacionValue, metaAFecha);
              const confirmacionColor = confirmacionListo ? HEX_AVANCE_ROI[tonoAvanceRoi(confirmacionPct)] : "var(--text-muted)";

              return (
                <>
                  {funnelStages.map((s) => (
                    <div key={s.label} className="flex flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[0.78rem] font-semibold text-[var(--text-secondary)]">{s.label}</span>
                        <span className="text-[1.05rem] font-extrabold" style={{ color: "var(--ok)" }}>{fmtMoney(s.value)}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full" style={{ background: "var(--bg-hover)" }}>
                        <div className="h-2 rounded-full" style={{ width: `${Math.min(Math.round((s.value / max) * 100), 100)}%`, background: "var(--ok)" }} />
                      </div>
                    </div>
                  ))}

                  <div className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[0.78rem] font-semibold text-[var(--text-secondary)]">Confirmación (ROI)</span>
                      {confirmacionListo ? (
                        <span className="text-[1.05rem] font-extrabold" style={{ color: confirmacionColor }}>
                          {fmtMoney(confirmacionValue)}
                          <span className="ml-1 text-[0.78rem] font-bold">({Math.round(confirmacionPct * 100)}%)</span>
                        </span>
                      ) : confirmacionRoiFallo ? (
                        <button onClick={reintentarConfirmacionRoi} className="text-[0.78rem] font-bold underline" style={{ color: "var(--bad)" }}
                          title="No se pudo leer ROI (Apps Script falla de forma intermitente). Clic para volver a intentar.">
                          No disponible · reintentar
                        </button>
                      ) : (
                        <span className="text-[1.05rem] font-extrabold" style={{ color: confirmacionColor }} title="Leyendo ROI…">…</span>
                      )}
                    </div>
                    <div className="h-2 overflow-hidden rounded-full" style={{ background: "var(--bg-hover)" }}>
                      {confirmacionListo && (
                        <div className="h-2 rounded-full" style={{ width: `${Math.min(Math.round(confirmacionPct * 100), 100)}%`, background: confirmacionColor }} />
                      )}
                    </div>
                    <div
                      className="text-right text-[0.66rem] font-semibold text-[var(--text-muted)]"
                      title={`Meta anual $${META_CONFIRMACION_ROI_ANUAL.toLocaleString("es-GT")} ÷ 12 × ${mesesCompletos} meses completos ya transcurridos`}
                    >
                      Meta a la fecha ({mesesCompletos} {mesesCompletos === 1 ? "mes" : "meses"}) {fmtMoney(metaAFecha)}
                      <span className="ml-1 font-normal text-[var(--text-disabled)]">· Meta anual {fmtMoney(META_CONFIRMACION_ROI_ANUAL)}</span>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>

      </div>

      {/* Portafolios por PM */}
      <div className="mb-4 mt-6 flex items-center gap-2.5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Portafolios por PM</h2>
        <span className="rounded-full bg-[var(--bg-hover)] px-2 py-0.5 text-[0.72rem] text-[var(--text-secondary)]">{allPMs.length} PM{allPMs.length !== 1 ? "s" : ""}</span>
        <div className="ml-auto flex rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }}>
          {(["tabla", "tarjetas"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setPmView(v)}
              className="rounded-md px-2.5 py-1 text-[0.72rem] font-bold transition-colors"
              style={pmView === v ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}
            >
              {v === "tabla" ? "Players" : "Tarjetas"}
            </button>
          ))}
        </div>
      </div>
      {pmView === "tabla" ? (
        <PmScoreboard pms={allPMs} ini={ini} req={req} proj={proj} projBoards={projBoards} boardHealthMap={boardHealthMap} calMap={calMap} npsRecords={npsRecords} delays={delays} reproceso={reproceso} metodologia={metodologiaCalifs} confirmacionRoiPm={confirmacionRoiPm} clases={clases} />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {allPMs.map((pm) => {
            const q = encodeURIComponent(pm);
            return (
              <PMPortfolioCard key={pm} pm={pm} ini={ini} req={req} proj={proj} projBoards={projBoards} boardHealthMap={boardHealthMap} boardCompleteMap={boardCompleteMap} calMap={calMap} npsRecords={npsRecords} delays={delays} reproceso={reproceso} metodologia={metodologiaCalifs} clases={data.clases} confirmacionRoi={confirmacionRoiPm[pm]} onHoldProyectos={enPausa.proyectos.filter((b) => b.pm === pm)} onHoldPml={enPausa.pml.filter((r) => r.pm === pm)} onHoldInfo={data.onHold} onGoIni={() => router.push(`/portafolio?vista=iniciativas&pm=${q}`)} onGoReq={() => router.push(`/portafolio?vista=pml&pm=${q}`)} onGoProj={() => router.push(`/tableros?pm=${q}`)} />
            );
          })}
        </div>
      )}

      {/* Player del VPA: debajo de los portafolios, con el mes en curso y selector de mes. */}
      <VpaPlayerCard />

      <WeeklyProgressChart />

      {showNps && <NpsModal nps={nps} onClose={() => setShowNps(false)} />}
      {showValueGate && <ValueGateModal items={vpaActions} onClose={() => setShowValueGate(false)} />}
      {showPreprodDates && (
        <PreprodRestoreDatesModal
          dates={preprodDates ?? []}
          onChange={setPreprodDates}
          onClose={() => setShowPreprodDates(false)}
        />
      )}
      {vgPendingRow && (
        <ValueGatePendingModal
          code={vgPendingRow.code}
          title={vgPendingRow.title}
          rows={vgPendingRow.pending}
          onClose={() => setVgPendingRow(null)}
        />
      )}
      {showReprocesoDetail && <ReprocesoDetailModal rows={mainReprocesoRows} onClose={() => setShowReprocesoDetail(false)} />}
      {showEntregaDetail && <EntregaDetailModal rows={entLateRows} onClose={() => setShowEntregaDetail(false)} />}
    </div>
  );
}

function Stat({ n, color, label, showZero }: { n: number; color: string; label: string; showZero?: boolean }) {
  if (n <= 0 && !showZero) return null;
  return (
    <div className="flex items-center gap-1.5 text-[0.82rem] text-[var(--text-secondary)]">
      <span className="h-[7px] w-[7px] flex-shrink-0 rounded-full" style={{ background: color }} />
      {n} {label}
    </div>
  );
}

const PROJ_HEALTH_COLOR: Record<string, string> = {
  "on-track":  "#10b981",
  "in-risk":   "#f59e0b",
  "off-track": "#ef4444",
};

/** Colores de la barra de Confirmación (ROI) por tono del avance (tonoAvanceRoi, lib/controlTower.ts). */
const HEX_AVANCE_ROI = { ok: "#10b981", warn: "#f59e0b", bad: "#ef4444" } as const;

/** Un pendiente (unidad/step no Done) de un proyecto o PML del Value Gate —
 *  lo que se ve al hacer clic en una fila (ver ValueGatePendingModal). Para
 *  un PML (que no se descompone en steps) la lista es el ítem mismo. */
export type ValueGatePendingRow = { name: string; fase: string; deadline: Date | null; status: string; atrasada: boolean };

type ValueGateRow = { id: string; code: string; title: string; healthIndex: number | null; healthStatus: HealthStatus | null; pending: ValueGatePendingRow[] };

/** Arma las filas de una columna del Value Gate mezclando proyectos (código =
 *  nombre del board, ej. "PM-002") y PML (código = r.id, ej. "PML-022") que
 *  estén actualmente en esa fase — mismo formato de fila que PMPortfolioCard
 *  usa para listar proyectos (punto de color + código + % de salud). */
function valueGateRows(
  faseKey: "valuacion" | "aprobacion" | "revision",
  projBoards: ProjBoard[],
  boardPhase125: Map<string, { faseKey: string; healthIndex: number | null; healthStatus: HealthStatus | null; pending: ValueGatePendingRow[] }>,
  req: ReqItem[],
  reqPhase125: Map<string, { faseKey: string; healthIndex: number | null; healthStatus: HealthStatus | null }>,
): ValueGateRow[] {
  const projRows: ValueGateRow[] = projBoards
    .filter((b) => boardPhase125.get(b.id)?.faseKey === faseKey)
    .map((b) => {
      const p = boardPhase125.get(b.id)!;
      return { id: b.id, code: b.name.slice(0, 6), title: b.name, healthIndex: p.healthIndex, healthStatus: p.healthStatus, pending: p.pending };
    });
  const reqRows: ValueGateRow[] = req
    .filter((r) => reqPhase125.get(r.id)?.faseKey === faseKey)
    .map((r) => {
      const p = reqPhase125.get(r.id)!;
      // El PML no se descompone en steps — el "pendiente" es el ítem mismo,
      // ya que estar en Valuación/Aprobación/Confirmación significa que esa fase
      // todavía no cierra para él.
      const pending: ValueGatePendingRow[] = [{ name: r.name, fase: r.grupo, deadline: r.deadline, status: r.estado, atrasada: r.estado === "ATRASADO" }];
      return { id: r.id, code: r.id, title: r.name, healthIndex: p.healthIndex, healthStatus: p.healthStatus, pending };
    });
  return [...projRows, ...reqRows];
}

/** Una columna del Value Gate — mismo formato de fila que usa PMPortfolioCard
 *  para listar proyectos (punto de color + código + % de salud). Cada fila
 *  es clicable → muestra sus pendientes (ValueGatePendingModal). */
function ValueGateColumn({ label, rows, onSelect }: { label: string; rows: ValueGateRow[]; onSelect: (row: ValueGateRow) => void }) {
  return (
    <div className="min-w-0 flex-1 px-[18px] py-3.5">
      <div className="mb-2 text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-muted)]">
        {label} <span className="font-normal text-[var(--text-disabled)]">({rows.length})</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {rows.length === 0 ? (
          <span className="text-[0.75rem] text-[var(--text-disabled)]">—</span>
        ) : rows.map((row) => {
          const color = row.healthStatus ? PROJ_HEALTH_COLOR[row.healthStatus] : "#6b7280";
          return (
            <button
              key={row.id}
              onClick={() => onSelect(row)}
              title={`Ver pendientes de ${row.title}`}
              className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded px-1 py-0.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
            >
              <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: color }} />
              <span className="text-[0.75rem] font-mono text-[var(--text-secondary)]">{row.code}</span>
              {row.healthIndex != null && <span className="ml-auto text-[0.72rem] font-bold tabular-nums" style={{ color }}>{Math.round(row.healthIndex * 100)}%</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PMPortfolioCard({
  pm, ini, req, proj, projBoards, boardHealthMap, boardCompleteMap, calMap, npsRecords, delays, reproceso, metodologia, clases, confirmacionRoi, onHoldProyectos, onHoldPml, onHoldInfo, onGoIni, onGoReq, onGoProj,
}: {
  pm: string; ini: IniItem[]; req: ReqItem[]; proj: ProjItem[];
  projBoards: ProjBoard[]; boardHealthMap: Map<string, BoardHealthData>; boardCompleteMap: Map<string, boolean>; calMap: CalMap;
  npsRecords: NpsRecord[]; delays: DelayMap; reproceso: DelayMap; metodologia: MetodologiaMap;
  /** Clase A/B/C asignada a mano a Proyectos y PML (Calidad & Cumplimiento → Clasificación): la tarjeta
   *  se divide por clase en vez de por PML y Proyectos. */
  clases: Record<string, ClaseEntry>;
  /** Confirmación vía ROI de este PM, si le aplica (ver CONFIRMACION_ROI_PM). */
  confirmacionRoi?: ConfirmacionRoiPm;
  /** Proyectos y PML de este PM en On Hold: no entran en ninguna de las cifras de la tarjeta,
   *  solo se listan en la franja «On Hold» del pie. */
  onHoldProyectos: ProjBoard[]; onHoldPml: ReqItem[];
  /** Quién, cuándo y por qué se pausó cada uno (para el popup de cada chip). */
  onHoldInfo: OnHoldDoc;
  /** Los de Req y Proyectos solo los usan los chips de la franja On Hold (ir a la lista). */
  onGoIni: () => void; onGoReq: () => void; onGoProj: () => void;
}) {
  const [showValue, setShowValue] = useState(false);
  const [showKpi, setShowKpi] = useState(false);
  const [showNpsRanges, setShowNpsRanges] = useState(false);
  const [showEntregaDetail, setShowEntregaDetail] = useState(false);

  const {
    pmValueAll, pmValueHard, pmBenefitDisplay, iniHealth, iniLista, planFuturoDue, pmNps, npsColor,
    entOn, entLate, entTotal, entPct, entColor, entLateRows,
    resumenClases, ihc, pmEvmPct, pmReprocesoPct,
    pmKpi, pmKpiPct, pmKpiColor, hc,
  } = useMemo(() => {
  // Luis y David: su Confirmación sale de ROI, no de Monday (ver conConfirmacionRoi).
  const pmValueAll = conConfirmacionRoi(calcPmValue(pm, req, proj, projBoards, false), confirmacionRoi);
  const pmValueHard = conConfirmacionRoi(calcPmValue(pm, req, proj, projBoards, true), confirmacionRoi); // el badge $ muestra siempre solo HardSaving
  const iniHealth = calcIniPMHealth(pm, ini, calMap);
  const iniLista = iniSaludDelPM(pm, ini, calMap);
  const planFuturoDue = countPlanFuturoDue(pm, ini);

  // NPS personal del PM (mismas fórmulas, filtrando por PM).
  const pmNps = calcNpsFromRecords(npsRecords, pm);
  const npsColor = npsCfg(pmNps.nps)?.color ?? "#6b7280";

  // Cumplimiento de Entrega del PM: REQ cerrados + hitos ÚNICOS de sus proyectos
  // (por PMS ID, 1 unidad c/u) + sus Iniciativas APROBADAS (ver calcEntregaStats).
  // Un atraso solo cuenta si su responsable asignado es "PM"; los demás se excluyen.
  const pmBoardIdSet = new Set(projBoards.filter((b) => b.pm === pm).map((b) => b.id));
  const pmReqFiltered = req.filter((r) => r.pm === pm);
  const pmProjFiltered = proj.filter((p) => pmBoardIdSet.has(p.boardId));
  const pmIniFiltered = ini.filter((i) => i.pm === pm);
  const { onTime: entOn, late: entLate, total: entTotal, pct: entPct } = calcEntregaStats(pmReqFiltered, pmProjFiltered, delays, pmIniFiltered);
  const entColor = entPct === null ? "#6b7280" : colorIndicadorCku(entPct);
  const entLateRows = buildLateResponsibleRows(pmReqFiltered, pmProjFiltered, projBoards, delays, pmIniFiltered);

  // En vez de PML y Proyectos por separado, la tarjeta se divide por CLASE (A, B, C): los PML activos
  // y los proyectos del PM, cada uno en la clase que se le asignó en Clasificación. Los proyectos que se
  // listan son los sin completar (boardCompleteMap — NO por healthIndex=100 %, porque un proyecto activo
  // y sano también puede mostrar 100 % sin haber terminado) y no ocultos del Control Tower; los completos
  // siguen contando en el promedio de salud de su clase, como antes en la sección de Proyectos.
  // El EVM del PM pondera estas mismas clases (ver calcPmEvm).
  const reqItems = req.filter((r) => r.pm === pm && r.estado !== "CERRADO");
  const reqAct = reqItems.filter((r) => REQ_ACTIVE_GRUPOS.has(r.grupo));
  const resumenClases = resumenPorClase(
    projBoards.filter((b) => b.pm === pm).map((board) => ({
      board,
      healthIndex: boardHealthMap.get(board.id)?.healthIndex ?? null,
      visible: !boardCompleteMap.get(board.id) && !isHiddenFromControlTower(board.name),
    })),
    reqAct,
    clases,
  );

  const ihc = INI_HEALTH_CFG[iniHealth.status];

  // Nota EVM del PM: Iniciativas y sus Clases A, B y C con los pesos de EVM_WEIGHTS (ver calcPmEvm).
  // Una fuente sin nada que medir reparte su peso entre las demás (no un 1.0 gratis).
  const pmEvmRaw = calcPmEvm(pm, ini, req, projBoards, boardHealthMap, calMap, clases);
  const pmEvmPct = pmEvmRaw !== null ? Math.round(pmEvmRaw * 100) : null;

  // KPI del PM: mismo cálculo ponderado que el del equipo, con las métricas del PM
  // (EVM propio, NPS propio, beneficio HardSaving confirmado propio, su % de entregas y su % de reproceso).
  const pmReprocesoPct = calcReprocesoPct(
    req.filter((r) => r.pm === pm),
    proj.filter((p) => pmBoardIdSet.has(p.boardId)),
    reproceso,
    ini.filter((i) => i.pm === pm),
  );
  // Beneficio mostrado en la tarjeta = solo Aprobación VPB. El del KPI usa Aprobación y
  // Confirmación por separado (70/30 contra la meta mensual acumulada — ver lib/kpi.ts).
  const pmBenefitDisplay = pmValueHard.aprobacionBenefit;
  const pmKpi = computeKpi({
    evm: pmEvmRaw, nps: pmNps.nps,
    benefitAprobado: pmValueHard.aprobacionBenefit, benefitConfirmado: pmValueHard.confirmacionBenefit,
    entregasPct: entPct, reprocesoPct: pmReprocesoPct,
    metodologiaPct: metodologiaActual(metodologia, pm),
  });
  const pmKpiPct = Math.round(pmKpi.score);
  const pmKpiColor = kpiColorFor(pmKpi.ratio);

  // Estado de la tarjeta = el de su nota EVM (el % de arriba), con los umbrales de VEM_THRESHOLDS.
  const pmHealth: HealthStatus = pmHealthStatus(pmEvmRaw);
  const hc = HEALTH_CFG[pmHealth];

  return {
    pmValueAll, pmValueHard, pmBenefitDisplay, iniHealth, iniLista, planFuturoDue, pmNps, npsColor,
    entOn, entLate, entTotal, entPct, entColor, entLateRows,
    resumenClases, ihc, pmEvmPct, pmReprocesoPct,
    pmKpi, pmKpiPct, pmKpiColor, hc,
  };
  }, [pm, ini, req, proj, projBoards, boardHealthMap, boardCompleteMap, calMap, npsRecords, delays, reproceso, metodologia, clases, confirmacionRoi]);

  // Mismo esquema de color del "Player" que la tabla de KPIs (por rango de %).
  const player = playerPalette(pmKpiPct);
  const hayOnHold = onHoldProyectos.length > 0 || onHoldPml.length > 0;

  return (
    <div className="overflow-hidden rounded-xl border-2" style={{ background: "var(--bg-surface)", borderColor: hc.color }}>
      <div className="flex items-center justify-between border-b px-[18px] py-3.5" style={{ borderColor: "var(--border)" }}>
        <div>
          <span className="text-[0.95rem] font-bold text-[var(--text-primary)]">{pmLabel(pm)}</span>
          <div className="mt-0.5 text-[0.75rem] text-[var(--text-muted)]">PM · {pm}</div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={() => setShowKpi(true)}
            title={`Player (KPI) del PM: ${pmKpiPct}/100 · clic para ver el detalle`}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.78rem] font-extrabold transition-transform hover:-translate-y-0.5"
            style={{ color: player.fg, background: player.bg, boxShadow: "inset 0 0 0 1px rgba(128,128,128,0.35)" }}
          >
            Player {pmKpiPct}
          </button>
        </div>
      </div>

      {/* Fila de métricas (los 5 componentes del KPI): EVM · Beneficio · Calidad · Cumplimiento · NPS */}
      {(() => {
        // Las métricas del PM usan la misma escala que los indicadores de los CKUs: 100 % verde · 95–99 amarillo · menos de 95 rojo.
        const evmColor = pmEvmPct !== null ? colorIndicadorCku(pmEvmPct) : "#6b7280";
        const repColor = pmReprocesoPct === null ? "#6b7280" : colorIndicadorCku(pmReprocesoPct);
        const npsLabel = pmNps.nps !== null ? npsCfg(pmNps.nps)?.label : undefined;
        // Confirmado en semáforo contra la meta por PM a meses TERMINADOS
        // ($84K ÷ 12 × meses cerrados; el mes en curso no cuenta).
        const confRatio = ratioConfirmacion(pmValueHard.confirmacionBenefit);
        const confColor = colorIndicadorCku(confRatio * 100);
        const metrics: { label: string; value: React.ReactNode; color: string; onClick?: () => void; title: string; sub?: string; badge?: { text: string; color: string; bg: string } }[] = [
          // La salud del PM (también el borde de la tarjeta) sale de esta misma nota (umbrales en VEM_THRESHOLDS, lib/health.ts).
          { label: "EVM", value: pmEvmPct !== null ? `${pmEvmPct}%` : "—", color: evmColor, badge: { text: `${hc.icon} ${hc.label}`, color: hc.color, bg: hc.bg }, title: `EVM del PM · ponderado ${EVM_PESOS_TXT} · su salud sale de esta nota: ${VEM_RANGOS_TXT}` },
          { label: "Beneficio $", value: (
            // Validado arriba (negro) y Confirmado abajo (semáforo), apilados para no ensanchar la celda.
            <span className="flex flex-col items-center gap-0.5 text-[0.8rem] leading-none">
              <span style={{ color: "var(--text-primary)" }}>{fmtMoneyShort(pmBenefitDisplay)}</span>
              <span style={{ color: confColor }}>{fmtMoneyShort(pmValueHard.confirmacionBenefit)}</span>
            </span>
          ), color: "var(--ok)", onClick: () => setShowValue(true), title: `Beneficio HardSaving · Validado (Aprobación VPB): ${fmtMoney(pmBenefitDisplay)} · Confirmado (VPC${pmValueHard.confirmacionRoi ? `, ${pmValueHard.confirmacionRoi}` : ""}): ${fmtMoney(pmValueHard.confirmacionBenefit)} (${Math.round(confRatio * 100)}% de la meta a ${today().getMonth()} meses terminados, ${fmtMoney(metaConfirmacionAcumulada())}) · clic para ver el detalle` },
          { label: "Calidad de Entrega", value: pmReprocesoPct !== null ? `${pmReprocesoPct}%` : "—", color: repColor, title: "Calidad de Entrega · % de unidades limpias sin reproceso imputable al PM" },
          { label: "Cumplimiento de Entrega", value: entPct !== null ? `${entPct}%` : "—", color: entColor, onClick: () => setShowEntregaDetail(true), title: `Cumplimiento de Entrega · ${entOn} a tiempo / ${entLate} con atraso de ${entTotal} · clic para ver el detalle` },
          { label: "NPS", value: pmNps.nps !== null ? String(pmNps.nps) : "—", color: npsColor, onClick: () => setShowNpsRanges(true), title: `NPS del PM · ${pmNps.total} respuesta${pmNps.total !== 1 ? "s" : ""} · clic para ver cómo se mide`, sub: npsLabel },
        ];
        return (
          <div className="grid grid-cols-5 border-b" style={{ borderColor: "var(--border)" }}>
            {metrics.map((m, i) => (
              <MetricCell key={m.label} {...m} divider={i > 0} />
            ))}
          </div>
        );
      })()}
      {/* Fila 1: Iniciativas y una columna por PM A, B y C («Sin clasificar» solo si hay). Junto al nombre de cada una va
          solo su nota EVM (el número, con el color de su estado; el estado completo va en el tooltip). */}
      {/* Teléfono: 2 columnas (con 4 o 5 los IDs se cortaban); desde md, una columna por clase. */}
      <div
        className="grid grid-cols-2 md:grid-cols-[var(--cols-clases)]"
        style={{ ["--cols-clases" as string]: `repeat(${resumenClases.length + 1}, minmax(0, auto))` }}
      >
        <Section
          label={`Iniciativas (${iniHealth.total})`}
          has={true}
          className="px-3!"
          onClick={onGoIni}
          badge={
            <span className="text-[0.8rem] font-extrabold tabular-nums leading-none" style={{ color: ihc.color }} title={`${ihc.label} · ${Math.round(iniHealth.index * 100)}%`}>
              {Math.round(iniHealth.index * 100)}%
            </span>
          }
        >
          {/* Una sola columna, como las clases: el ID de cada iniciativa con el color de su estado y su valor. */}
          <div className="flex flex-col gap-1">
            {iniLista.map((it) => {
              const color = HEALTH_CFG[it.estado].color;
              return (
                <div key={it.id} className="flex items-center gap-1.5" title={it.name}>
                  <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: color }} />
                  <span className="truncate font-mono text-[0.75rem] text-[var(--text-secondary)]">{it.id}</span>
                  <span className="ml-auto text-[0.72rem] font-bold tabular-nums" style={{ color }}>{Math.round(it.indice * 100)}%</span>
                </div>
              );
            })}
            {iniLista.length === 0 && <div className="text-[0.75rem] text-[var(--text-disabled)]">—</div>}
            {planFuturoDue > 0 && <Stat n={planFuturoDue} color="#6c63ff" label="Plan Futuro" />}
          </div>
        </Section>
        {resumenClases.map((rc) => {
          const cfg = rc.estado ? HEALTH_CFG[rc.estado] : null;
          const items = [
            rc.proyectos.length ? `Proyectos: ${rc.proyectos.join(", ")}` : "",
            rc.pml.length ? `PML: ${rc.pml.join(", ")}` : "",
          ].filter(Boolean).join("\n");
          return (
            <Section
              key={rc.clase}
              label={`${rc.clase === "Sin clasificar" ? "S/C" : `PM ${rc.clase}`} (${rc.total})`}
              has={rc.hay}
              title={items || "Sin Proyectos ni PML en esta clase"}
              className="border-l px-3!"
              badge={cfg && rc.promedio !== null ? (
                <span className="text-[0.8rem] font-extrabold tabular-nums leading-none" style={{ color: cfg.color }} title={`${cfg.label} · ${Math.round(rc.promedio * 100)}%`}>
                  {Math.round(rc.promedio * 100)}%
                </span>
              ) : undefined}
            >
              {/* Los IDs de lo que cuenta en la clase (proyectos primero, luego PML), con su salud: el punto lleva
                  el color de su estado y a la derecha va su %. */}
              <div className="flex flex-col gap-1">
                {rc.items.map((it) => {
                  const color = it.estado ? HEALTH_CFG[it.estado].color : "#6b7280";
                  return (
                    <div key={`${it.tipo}-${it.id}`} className="flex items-center gap-1.5" title={it.nombre}>
                      <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: color }} />
                      <span className="truncate font-mono text-[0.75rem] text-[var(--text-secondary)]">{it.id}</span>
                      {it.healthIndex !== null && <span className="ml-auto text-[0.72rem] font-bold tabular-nums" style={{ color }}>{Math.round(it.healthIndex * 100)}%</span>}
                    </div>
                  );
                })}
                {rc.items.length === 0 && <div className="text-[0.75rem] text-[var(--text-disabled)]">—</div>}
              </div>
            </Section>
          );
        })}
      </div>

      {/* Fila 2: On Hold, solo si el PM tiene algo pausado (fuera de toda cifra de esta tarjeta). */}
      <div className={hayOnHold ? "border-t" : ""} style={{ borderColor: "var(--border)" }}>
        {hayOnHold && (
          <Section label={`On Hold (${onHoldProyectos.length + onHoldPml.length})`} has={true}>
            <div className="flex flex-wrap gap-1.5">
              {onHoldPml.map((r) => (
                <OnHoldChip key={`pml-${r.id}`} tipo="pml" codigo={r.id} nombre={r.name} entry={onHoldInfo.pml[r.id]} onIr={onGoReq} />
              ))}
              {onHoldProyectos.map((b) => (
                <OnHoldChip key={`proy-${b.id}`} tipo="proyecto" codigo={b.name.slice(0, 6)} nombre={b.name} entry={onHoldInfo.proyectos[b.id]} onIr={onGoProj} />
              ))}
            </div>
          </Section>
        )}
      </div>

      {showValue && (
        <PMValueModal pm={pm} valueAll={pmValueAll} valueHard={pmValueHard} initialHard={true} onClose={() => setShowValue(false)} />
      )}
      {showKpi && (
        <KpiModal title={`KPI · ${pm}`} pct={pmKpiPct} achievable={pmKpi.achievable} pendingWeight={100 - pmKpi.achievable} color={pmKpiColor} components={pmKpi.components} onClose={() => setShowKpi(false)} />
      )}
      {showNpsRanges && <NpsRangesModal nps={pmNps.nps} onClose={() => setShowNpsRanges(false)} />}
      {showEntregaDetail && <EntregaDetailModal rows={entLateRows} onClose={() => setShowEntregaDetail(false)} />}
    </div>
  );
}

function Section({ label, has, onClick, children, badge, className = "", title }: {
  label: string; has: boolean; onClick?: () => void; children: React.ReactNode; badge?: React.ReactNode; className?: string; title?: string;
}) {
  const clicable = has && !!onClick;
  return (
    <div
      onClick={clicable ? onClick : undefined} title={title} style={{ borderColor: "var(--border)" }}
      className={`min-w-0 flex-1 px-[18px] py-2.5 transition-colors ${clicable ? "cursor-pointer hover:bg-[var(--bg-hover)]" : ""} ${className}`}>
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className="text-[0.7rem] font-bold uppercase tracking-wider text-[var(--text-muted)]">{label}</span>
        {badge}
      </div>
      {has ? <div className="flex flex-col gap-1.5">{children}</div> : <div className="pt-1 text-[0.8rem] text-[var(--text-disabled)]">—</div>}
    </div>
  );
}
