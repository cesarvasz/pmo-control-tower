// src/lib/portafolio.ts
// Los Proyectos y PML del portafolio con su salud, clase, Unidad de Negocio y fase, y su EVM por Clase. Lo usa Prioridades GG
// (antes también la página /portafolio, quitada el 2026-12-23). No inventa métricas: la salud de cada proyecto es la de
// buildBoardMaps (la misma del Control Tower), la de un PML es su VEM, y el EVM se pondera por Clase con partesEvm, así que sin
// filtros da exactamente el «EVM · PMO» del Control Tower.
// Módulo PURO. Recibe el `data` SIN lo que está en On Hold (ver aplicarOnHold).

import { claseDeBoard, claseDePml, type Clase } from "@/lib/claseProyecto";
import { sinLetraDeFase } from "@/lib/dashboard";
import { partesEvm } from "@/lib/evmClase";
import { healthStatusFromIndex, type HealthStatus, type PartesEvm } from "@/lib/health";
import { lookupEstrategia, type BoardHealthData } from "@/lib/proj";
import { buildProjectSummary, currentPhaseIndex } from "@/lib/projSummary";
import { REQ_ACTIVE_GRUPOS } from "@/lib/req";
import { codigoYNombre } from "@/lib/clasificacion";
import type { DashboardData, ProjItem } from "@/types";

export type TipoPortafolio = "proyecto" | "pml";

/** Un Proyecto o un PML del portafolio. */
export interface ElementoPortafolio {
  tipo: TipoPortafolio;
  /** Id del board (proyecto) o del item (PML). */
  id: string;
  codigo: string;
  nombre: string;
  pm: string;
  clase: Clase;
  /** Unidad de Negocio de su Estrategia; "" si no la tiene. */
  uNeg: string;
  /** País de su Estrategia; "" si no lo tiene. */
  pais: string;
  /** Nota EVM (0–1): índice del board o VEM del PML; null si no se puede calcular. */
  healthIndex: number | null;
  salud: HealthStatus | null;
  /** Fase en la que va (proyecto: la primera que no está 100 % Done; PML: su grupo). */
  fase: string;
  /** Proyecto completo. Cuenta en el EVM (igual que en el Control Tower) pero no en las listas
   *  de lo activo. Un PML del portafolio nunca está completo (los CERRADOS no entran). */
  completo: boolean;
}

// ── Elementos ─────────────────────────────────────────────

/** Todos los Proyectos (también los completos) y los PML activos (REQ_ACTIVE_GRUPOS: los mismos
 *  que cuentan en el EVM), con su salud, clase, Unidad de Negocio y fase. Primero los proyectos
 *  por su ID y luego los PML en orden natural. */
export function elementosPortafolio(
  data: Pick<DashboardData, "projBoards" | "proj" | "req" | "clases" | "estrategiaMap">,
  boardHealthMap: Map<string, BoardHealthData>,
): ElementoPortafolio[] {
  const itemsPorBoard = agruparPorBoard(data.proj);
  const out: ElementoPortafolio[] = [];

  for (const b of data.projBoards) {
    const { code, name } = codigoYNombre(b.name);
    const { phases, completion } = buildProjectSummary(itemsPorBoard.get(b.id) ?? []);
    const idx = currentPhaseIndex(phases);
    const healthIndex = boardHealthMap.get(b.id)?.healthIndex ?? null;
    out.push({
      tipo: "proyecto", id: b.id, codigo: code || b.name, nombre: code ? name : "",
      pm: b.pm || "", clase: claseDeBoard(b, data.clases),
      uNeg: lookupEstrategia(data.estrategiaMap, b.estrategia ?? "")?.uNeg || "",
      pais: (lookupEstrategia(data.estrategiaMap, b.estrategia ?? "")?.pais || "").trim(),
      healthIndex, salud: healthStatusFromIndex(healthIndex),
      fase: completion.isComplete ? "Completado" : idx >= 0 ? sinLetraDeFase(phases[idx].grupo) : "—",
      completo: completion.isComplete,
    });
  }

  for (const r of data.req) {
    if (!REQ_ACTIVE_GRUPOS.has(r.grupo)) continue;
    out.push({
      tipo: "pml", id: r.id, codigo: r.id, nombre: r.name,
      pm: r.pm || "", clase: claseDePml(r.id, data.clases),
      uNeg: lookupEstrategia(data.estrategiaMap, r.estrategia)?.uNeg || "",
      pais: (lookupEstrategia(data.estrategiaMap, r.estrategia)?.pais || "").trim(),
      healthIndex: r.vem, salud: healthStatusFromIndex(r.vem),
      fase: r.grupo, completo: false,
    });
  }

  return out.sort((a, b) =>
    (a.tipo === b.tipo ? 0 : a.tipo === "proyecto" ? -1 : 1)
    || a.codigo.localeCompare(b.codigo, "es", { numeric: true }));
}

function agruparPorBoard(proj: ProjItem[]): Map<string, ProjItem[]> {
  const m = new Map<string, ProjItem[]>();
  for (const it of proj) {
    const arr = m.get(it.boardId);
    if (arr) arr.push(it); else m.set(it.boardId, [it]);
  }
  return m;
}

/** Las partes del EVM de los elementos que se pasan (proyectos completos incluidos, como en el
 *  Control Tower): Iniciativas tal cual y el promedio de cada Clase A, B y C. */
export function partesEvmPortafolio(ini: number | null, elementos: ElementoPortafolio[]): PartesEvm {
  return partesEvm(ini, elementos.filter((e) => e.healthIndex != null).map((e) => ({ clase: e.clase, valor: e.healthIndex! })));
}
