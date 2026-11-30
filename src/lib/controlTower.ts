// src/lib/controlTower.ts
// Cálculos de las tarjetas principales del Control Tower que también usa la Reunión Diaria
// (/reunion-diaria): la nota EVM del equipo, las VPA Actions que se muestran, el semáforo de
// Calidad y Cumplimiento de Entrega y la meta de Confirmación (ROI) del Pipeline. Viven aquí para que las dos páginas den SIEMPRE el mismo
// número — si cambias una regla, cámbiala aquí, no en la página. Módulo PURO (cliente/servidor).

import type { CalMap, ClaseEntry, IniItem, ProjBoard, ProjItem, ProjItemBaseline, ReqItem } from "@/types";
import { calcIniPMHealth, iniSaludDelPM } from "@/lib/ini";
import { buildBoardMaps, listPMs } from "@/lib/players";
import { notasPorClase, partesEvm } from "@/lib/evmClase";
import { claseDeBoard, claseDePml, fuenteDeClase } from "@/lib/claseProyecto";
import { EVM_WEIGHTS, FUENTES_EVM, healthStatusFromIndex, weightedEvm, type FuenteEvm, type HealthStatus } from "@/lib/health";
import { splitBoardName } from "@/lib/proj";
import { REQ_ACTIVE_GRUPOS } from "@/lib/req";
import { buildVpaActions, type VpaAction } from "@/lib/vpaActions";
import { today } from "@/lib/business";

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

/** Un Proyecto, PML o Iniciativa que le resta a la nota EVM del equipo. */
export interface EvmQueAfecta {
  tipo: "Proyecto" | "PML" | "Iniciativa";
  id: string;
  nombre: string;
  pm: string;
  /** La fuente en la que cuenta: Iniciativas o su Clase (A, B, C). */
  fuente: FuenteEvm;
  /** Su nota en % entero. */
  nota: number;
  estado: HealthStatus;
  /** Puntos (sobre 100) que le quita a la nota del equipo: lo que le falta para el 100 %, por el peso de
   *  su fuente, repartido entre los elementos de esa fuente. La suma de todos = 100 − nota del equipo. */
  resta: number;
}

/** Desglose de la nota EVM del equipo (el mismo cálculo de evmDelEquipo): cada Proyecto, PML e Iniciativa
 *  por debajo del 100 % con los puntos que le resta, de mayor a menor. Una Iniciativa vale su parte dentro
 *  de su PM (la nota de Iniciativas es el promedio de los PM). Incluye los On Track: quien lo muestra decide
 *  cuáles listar. Los proyectos ocultos de la vista (HIDDEN_FROM_CONTROL_TOWER) cuentan pero no se listan. */
export function evmQueAfectan(input: EvmEquipoInput): EvmQueAfecta[] {
  const { ini, req, projBoards, calMap, clases = {} } = input;
  const { boardHealthMap, allPMs, teamPartes } = evmDelEquipo(input);
  const wSum = FUENTES_EVM.reduce((s, f) => s + (teamPartes[f] !== null ? EVM_WEIGHTS[f] : 0), 0);
  if (wSum === 0) return [];
  const peso = (f: FuenteEvm) => EVM_WEIGHTS[f] / wSum;
  const elemento = (o: Omit<EvmQueAfecta, "nota" | "estado" | "resta">, valor: number, resta: number): EvmQueAfecta =>
    ({ ...o, nota: Math.round(valor * 100), estado: healthStatusFromIndex(valor) ?? "off-track", resta: resta * 100 });

  // Proyectos y PML por clase (mismos filtros que notasPorClase en evmDelEquipo).
  const porClase: { o: Omit<EvmQueAfecta, "nota" | "estado" | "resta">; valor: number; oculto: boolean }[] = [];
  for (const r of req) {
    if (!REQ_ACTIVE_GRUPOS.has(r.grupo) || r.vem == null) continue;
    const f = fuenteDeClase(claseDePml(r.id, clases));
    if (f) porClase.push({ o: { tipo: "PML", id: r.id, nombre: r.name, pm: r.pm, fuente: f }, valor: r.vem, oculto: false });
  }
  for (const b of projBoards) {
    const h = boardHealthMap.get(b.id);
    if (!h || h.healthStatus === null || h.healthIndex == null) continue;
    const f = fuenteDeClase(claseDeBoard(b, clases));
    if (!f) continue;
    const { code, name } = splitBoardName(b.name);
    porClase.push({
      o: { tipo: "Proyecto", id: b.id, nombre: code ? `${code} · ${name}` : name, pm: b.pm, fuente: f },
      valor: h.healthIndex, oculto: isHiddenFromControlTower(b.name),
    });
  }
  const n: Record<FuenteEvm, number> = { ini: 0, A: 0, B: 0, C: 0 };
  for (const x of porClase) n[x.o.fuente]++;

  const out: EvmQueAfecta[] = porClase
    .filter((x) => !x.oculto && x.valor < 1)
    .map((x) => elemento(x.o, x.valor, (peso(x.o.fuente) * (1 - x.valor)) / n[x.o.fuente]));

  // Iniciativas: la nota de la fuente es el promedio de los PM que tienen alguna.
  if (teamPartes.ini !== null) {
    const pms = allPMs.map((pm) => ({ pm, items: iniSaludDelPM(pm, ini, calMap) })).filter((p) => p.items.length > 0);
    for (const { pm, items } of pms) {
      for (const it of items) {
        if (it.indice >= 1) continue;
        out.push(elemento(
          { tipo: "Iniciativa", id: it.id, nombre: it.name, pm, fuente: "ini" },
          it.indice, (peso("ini") * (1 - it.indice)) / (pms.length * items.length),
        ));
      }
    }
  }
  return out.sort((a, b) => b.resta - a.resta || a.nombre.localeCompare(b.nombre, "es"));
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

// ── Confirmación (ROI) del portafolio — tarjeta «Pipeline» ─────────────────

/** Meta ANUAL de Confirmación (ROI) del portafolio. El avance se mide contra la meta A LA FECHA
 *  (metaRoiALaFecha), no contra el total del año. */
export const META_CONFIRMACION_ROI_ANUAL = 250_000;

/** Meta a la fecha: la anual ÷ 12 × los meses COMPLETOS ya transcurridos del año (el mes en curso no
 *  cuenta, todavía no cierra): en octubre son 9 (ene–sep); en enero, 0. */
export function metaRoiALaFecha(hoy: Date = today()): { meses: number; meta: number } {
  const meses = hoy.getMonth();
  return { meses, meta: (META_CONFIRMACION_ROI_ANUAL / 12) * meses };
}

/** Avance (fracción) del Confirmado contra la meta a la fecha. Sin meta todavía (enero): 2 si ya hay algo
 *  confirmado — fuera de rango — y 0 si no. */
export const avanceRoi = (confirmado: number, metaAFecha: number): number =>
  metaAFecha > 0 ? confirmado / metaAFecha : confirmado > 0 ? 2 : 0;

/** Semáforo del avance: rojo por debajo de 25 %, amarillo 25–60 %, verde 60–100 % y rojo otra vez por
 *  encima de 100 % (dato fuera del rango esperado). */
export function tonoAvanceRoi(avance: number): "ok" | "warn" | "bad" {
  if (avance > 1) return "bad";
  if (avance >= 0.6) return "ok";
  if (avance >= 0.25) return "warn";
  return "bad";
}
