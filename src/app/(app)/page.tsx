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
import {
  reqStageAmounts, projStageAmounts, sumStageAmounts, type StageAmounts,
  calcPmEvm, calcPmValue, conConfirmacionRoi, type ConfirmacionRoiPm, calcEntregaStats, calcEntregaStatsRaw, calcReprocesoPct, calcReprocesoStats, calcReprocesoStatsRaw, buildReprocesoRowsRaw, buildLateResponsibleRows, buildLateResponsibleRowsRaw,
} from "@/lib/dashboard";
import type { DelayMap } from "@/lib/delay";
import { healthStatusFromIndex, pmHealthStatus, EVM_PESOS_TXT, EVM_WEIGHTS, FUENTES_EVM, HEALTH_CFG, VEM_RANGOS_TXT, type HealthStatus } from "@/lib/health";
import { calcNpsFromRecords, npsCfg } from "@/lib/nps";
import { REQ_ACTIVE_GRUPOS } from "@/lib/req";
import { resumenPorClase } from "@/lib/claseCard";
import type { CalMap, ClaseEntry, DashboardData, IniItem, NpsRecord, OnHoldDoc, ProjBoard, ProjItem, ReqItem } from "@/types";
import { OnHoldChip } from "@/components/OnHoldButton";
import { ErrorBox, Loader } from "@/components/ui";
import NpsModal from "@/components/NpsModal";
import NpsRangesModal from "@/components/NpsRangesModal";
import ValueGateModal from "@/components/ValueGateModal";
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
  const [showReprocesoDetail, setShowReprocesoDetail] = useState(false);
  const [showEntregaDetail, setShowEntregaDetail] = useState(false);
  const [showPreprodDates, setShowPreprodDates] = useState(false);
  const [hardOnly, setHardOnly] = useState(false); // filtro "Solo HardSaving" para Costo & Beneficio
  const [pmView, setPmView] = useState<"tabla" | "tarjetas">("tarjetas"); // vista de Portafolios por PM (default: Tarjetas)

  const { ini, req, proj, projBoards, projItemBaselines, calMap, nps, npsRecords, delayAttributions: delays, reprocesoAttributions: reproceso, metodologiaCalifs, clases } = data;
  // Confirmación del PORTAFOLIO (tarjeta Costo & Beneficio), vía ROI — ver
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
            {/* Confirmación (ROI): lo ya confirmado, destacado. Ahorro real con Ducafast (ROI 003) + ahorro de Clonación de
                Files: no tiene costo (es puro ahorro) ni cambia con Solo HardSaving. El avance es contra la meta a la fecha
                (meta anual ÷ 12 × meses completos del año, metaRoiALaFecha en lib/controlTower.ts, la misma de la Reunión
                Diaria). Sin dato todavía (cargando o fallo) no se muestra $0: se leería como «no hemos confirmado nada». */}
            {(() => {
              const { meses, meta } = metaRoiALaFecha();
              const pct = confirmacionRoi != null ? avanceRoi(confirmacionRoi, meta) : null;
              const tono = pct != null ? HEX_AVANCE_ROI[tonoAvanceRoi(pct)] : "var(--text-muted)";
              return (
                <div
                  className="mt-3 border-t pt-3"
                  style={{ borderColor: "var(--border)" }}
                  title={`Ahorro real con Ducafast (ROI 003) + Ahorro $ de Clonación de Files. Meta anual ${fmtMoney(META_CONFIRMACION_ROI_ANUAL)} ÷ 12 × ${meses} ${meses === 1 ? "mes completo" : "meses completos"} = ${fmtMoney(meta)}`}
                >
                  <div className="text-[0.66rem] font-bold uppercase tracking-wider text-[var(--text-secondary)] md:text-[0.72rem]">Confirmación (ROI)</div>
                  {confirmacionRoi != null ? (
                    <div className="mt-1 text-[1.2rem] font-extrabold leading-none md:text-[1.6rem]" style={{ color: "var(--ok)" }}>{fmtMoney(confirmacionRoi)}</div>
                  ) : confirmacionRoiFallo ? (
                    <button onClick={reintentarConfirmacionRoi} className="mt-1 text-[0.78rem] font-bold underline" style={{ color: "var(--bad)" }}
                      title="No se pudo leer ROI (Apps Script falla de forma intermitente). Clic para volver a intentar.">
                      No disponible · reintentar
                    </button>
                  ) : (
                    <div className="mt-1 text-[1.2rem] font-extrabold leading-none md:text-[1.6rem]" style={{ color: "var(--ok)" }} title="Leyendo ROI…">…</div>
                  )}
                  {pct != null && (
                    <>
                      <div className="mx-auto mt-2 h-1.5 w-full max-w-[180px] overflow-hidden rounded-full" style={{ background: "var(--bg-hover)" }}>
                        <div className="h-1.5 rounded-full" style={{ width: `${Math.min(Math.round(pct * 100), 100)}%`, background: tono }} />
                      </div>
                      <div className="mt-1 text-[0.68rem] font-semibold text-[var(--text-muted)]">
                        <span style={{ color: tono }}>{Math.round(pct * 100)}%</span> de la meta a la fecha {fmtMoney(meta)}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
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

/** Colores de la barra de Confirmación (ROI) por tono del avance (tonoAvanceRoi, lib/controlTower.ts). */
const HEX_AVANCE_ROI = { ok: "#10b981", warn: "#f59e0b", bad: "#ef4444" } as const;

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
