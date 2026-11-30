// src/lib/controlTower.ts
// Cálculos de las tarjetas principales del Control Tower que también usa la Reunión Diaria
// (/reunion-diaria): la nota EVM del equipo, las VPA Actions que se muestran y el semáforo de
// Calidad y Cumplimiento de Entrega. Viven aquí para que las dos páginas den SIEMPRE el mismo
// número — si cambias una regla, cámbiala aquí, no en la página. Módulo PURO (cliente/servidor).

import type { CalMap, ClaseEntry, IniItem, ProjBoard, ProjItem, ProjItemBaseline, ReqItem } from "@/types";
import { calcIniPMHealth } from "@/lib/ini";
import { buildBoardMaps, listPMs } from "@/lib/players";
import { notasPorClase, partesEvm } from "@/lib/evmClase";
import { weightedEvm } from "@/lib/health";
import { REQ_ACTIVE_GRUPOS } from "@/lib/req";
import { buildVpaActions, type VpaAction } from "@/lib/vpaActions";

/** Proyectos ocultos de la VISTA del Control Tower por decisión de negocio — no se excluyen de
 *  ningún cálculo (Player/KPI, EVM, Beneficio, etc.), solo de las listas/tarjetas que los muestran
 *  por nombre (Value Gate, la lista de proyectos de su PM, VPA Actions). */
export const HIDDEN_FROM_CONTROL_TOWER = ["PM-014"];
export const isHiddenFromControlTower = (boardName: string) => HIDDEN_FROM_CONTROL_TOWER.some((code) => boardName.startsWith(code));

/** Las VPA Actions que muestra el Control Tower (sin las de proyectos ocultos de la vista). */
export function vpaActionsVisibles(proj: ProjItem[], req: ReqItem[]): VpaAction[] {
  return buildVpaActions(proj, req).filter((a) => a.source !== "PM" || !isHiddenFromControlTower(a.title));
}

/** Conteo de las VPA Actions pendientes por estado (tarjeta «VPA Actions»). */
export function conteoVpaActions(actions: VpaAction[]) {
  const pendientes = actions.filter((a) => !a.done);
  return {
    pendientes,
    enTiempo: pendientes.filter((a) => a.estado === "EN TIEMPO").length,
    hoy: pendientes.filter((a) => a.estado === "PARA HOY").length,
    atrasado: pendientes.filter((a) => a.estado === "ATRASADO").length,
  };
}

export interface EvmEquipoInput {
  ini: IniItem[];
  req: ReqItem[];
  proj: ProjItem[];
  projBoards: ProjBoard[];
  projItemBaselines: Record<string, ProjItemBaseline>;
  calMap: CalMap;
  clases: Record<string, ClaseEntry> | undefined;
}

/** Nota EVM del equipo (tarjeta «EVM · PMO»): promedio PONDERADO de Iniciativas y de las Clases A, B y C
 *  (cada clase vale el promedio de sus Proyectos y PML, según Calidad & Cumplimiento → Clasificación; ver
 *  EVM_WEIGHTS / weightedEvm en lib/health.ts y partesEvm en lib/evmClase.ts). Devuelve también los mapas de
 *  salud por board, que el Control Tower reutiliza en otras tarjetas. */
export function evmDelEquipo({ ini, req, proj, projBoards, projItemBaselines, calMap, clases }: EvmEquipoInput) {
  const reqProc = req.filter((r) => REQ_ACTIVE_GRUPOS.has(r.grupo));
  const { boardHealthMap, boardCompleteMap } = buildBoardMaps(proj, projBoards, projItemBaselines);
  const boardsWithHealth = projBoards.filter((b) => boardHealthMap.get(b.id)?.healthStatus !== null);
  const allPMs = listPMs(ini, req);

  const teamIniHIs = allPMs
    .map((pm) => calcIniPMHealth(pm, ini, calMap))
    .filter((h) => h.total > 0)
    .map((h) => h.index);
  const teamIniHealth = teamIniHIs.length > 0 ? teamIniHIs.reduce((a, b) => a + b, 0) / teamIniHIs.length : null;

  const teamPartes = partesEvm(teamIniHealth, notasPorClase(
    reqProc,
    boardsWithHealth.map((board) => ({ board, healthIndex: boardHealthMap.get(board.id)?.healthIndex })),
    clases ?? {},
  ));
  const teamVem = weightedEvm(teamPartes);
  return { boardHealthMap, boardCompleteMap, allPMs, teamPartes, teamVem };
}

/** Tono del semáforo de las tarjetas «Calidad de Entregas» y «Cumplimiento de Entrega»:
 *  ≥ 90 % verde, ≥ 75 % amarillo, menos rojo; sin dato, null. */
export const UMBRAL_ENTREGAS = { ok: 90, warn: 75 } as const;
export function tonoEntregas(pct: number | null): "ok" | "warn" | "bad" | null {
  if (pct === null) return null;
  return pct >= UMBRAL_ENTREGAS.ok ? "ok" : pct >= UMBRAL_ENTREGAS.warn ? "warn" : "bad";
}

/** Color de tema de un tono (para las tarjetas del Control Tower). */
export const colorDeTono = (t: "ok" | "warn" | "bad" | null): string =>
  t === "ok" ? "var(--ok)" : t === "warn" ? "var(--warn)" : t === "bad" ? "var(--bad)" : "#6b7280";
