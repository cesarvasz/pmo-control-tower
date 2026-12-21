// Lo que necesita el informe de un proyecto (ProjectReportModal), armado desde el modelo del dashboard. Lo usan
// /proyectos y el tablero del proyecto (/tableros), así que los dos muestran los mismos números.
// - Encabezado (EV, PV, AC, Scope, SPI, CPI): la misma medición que las tarjetas (buildAllProjectMetrics +
//   boardHealthFromMetrics, AC de calcBoardMetrics), solo con lo que se mide (itemsMedibles).
// - Pestañas: buildProjectMetrics con atrasos, calidad, NPS y equipo de desarrollo.
// Recibe `dataTodo` (sin quitar lo que está On Hold): un proyecto en pausa también tiene su informe.
//
// El id del board es el de Monday si el tablero vino de allá, o el id del tablero si nació en la app
// (ver idBoard en features/tableros/datos/fuente-dashboard.ts): idBoardDeTablero hace esa misma cuenta.

import type { DashboardData, ProjBoard, ProjItem } from "@/types";
import { calcBoardMetrics, itemsMedibles } from "@/lib/proj";
import { boardHealthFromMetrics, buildProjectMetrics, type ProjectMetrics } from "@/lib/projectMetrics";

export interface DatosReporteProyecto {
  board: ProjBoard;
  /** Los items que se miden (sin No Viable / On Hold). */
  items: ProjItem[];
  ev: number; pv: number; ac: number;
  scope: number | null; spi: number | null; cpi: number | null;
  metrics: ProjectMetrics;
}

export const idBoardDeTablero = (t: { id: string; mondayBoardId: string | null }): string => t.mondayBoardId ?? t.id;

/** null si el proyecto no está en el dashboard o no tiene items. */
export function datosReporteProyecto(
  d: Pick<DashboardData, "projBoards" | "proj" | "projItemBaselines" | "delayAttributions" | "reprocesoAttributions"
    | "atrasoDetalles" | "npsRecords" | "devTeamRoster" | "boardAlcance">,
  boardId: string,
): DatosReporteProyecto | null {
  const board = d.projBoards.find((b) => b.id === boardId);
  if (!board) return null;
  const items = itemsMedibles(d.proj.filter((r) => r.boardId === boardId));
  if (!items.length) return null;
  const metrics = buildProjectMetrics({
    board, items,
    baselines: d.projItemBaselines,
    delays: d.delayAttributions,
    reproceso: d.reprocesoAttributions,
    atrasoDetalles: d.atrasoDetalles,
    npsRecords: d.npsRecords,
    devTeamRoster: d.devTeamRoster,
    alcance: d.boardAlcance[boardId]?.alcance ?? "",
  });
  // El EVM solo depende de items y baselines: es la misma cuenta que buildAllProjectMetrics hace para las tarjetas.
  const { ac } = calcBoardMetrics(items, d.projItemBaselines);
  const h = boardHealthFromMetrics(metrics, ac);
  return { board, items, ev: h.ev, pv: h.pv, ac: h.ac, scope: h.scope, spi: h.spi, cpi: h.cpi, metrics };
}
