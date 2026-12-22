// Qué lleva encuesta NPS del PM (lo que antes solo se veía en /proyectos y /req, ahora en /encuestas → «Por enviar»).
// Las encuestas se guardan por `reqId` = id del entregable, del hito o del PML: estas funciones devuelven esos mismos
// ids, así que las encuestas ya enviadas desde /proyectos y /req siguen apareciendo en su fila.
//
// Solo sale lo que está terminado (pedido del usuario, 2026-12-21: «solo los entregables donde el status es Done»):
// - Plantilla nueva / Lite: cada item de la Fase 3 es un entregable. Sale cuando él y todas sus actividades que se miden
//   están Done (la misma condición con la que /proyectos activaba el botón).
// - Plantilla vieja (la fase tiene el step «Desarrollo por iteraciones…»): los entregables son los hitos de ese step;
//   sale cada uno que está Done.
// - Muy viejos: el step «Encuesta para NPS»; sale cada subitem que está Done.
// Lo que está fuera de medición (No Viable, On Hold) no lleva encuesta.
// Tampoco los proyectos archivados de la lista de /tableros (excluirBoards) ni los que están en On Hold desde la app: para
// eso se pasa `data` de DataContext, que ya viene sin ellos (aplicarOnHold).
//
// PML: no tienen status Done. Salen los CERRADOS, salvo los anulados («Anulado xCKU»). Los PML en On Hold ya llegan
// filtrados por DataContext.

import type { ProjItem, ReqItem } from "@/types";
import { estaFueraDeMedicion } from "@/lib/proj";
import { isDesarrolloPorIteracionesStep, isFase3 } from "@/lib/dashboard";

export type TipoEncuesta = "entregable" | "hito" | "paso-nps" | "pml";

export interface PorEncuestar {
  /** El `reqId` con el que se guarda la encuesta. */
  id: string;
  /** ID que se muestra (y se guarda como `reqCode`). */
  codigo: string;
  nombre: string;
  pm: string;
  /** Proyecto (nombre del tablero) o «PML». */
  origen: string;
  tipo: TipoEncuesta;
}

const NPS_STEP_RE = /encuesta para nps/i;
const ANULADO_RE = /anulad/i;
const esDone = (s: string) => s.trim().toLowerCase() === "done";

/** Entregables (e hitos) de los proyectos, ya en Done, que llevan encuesta NPS del PM. `excluirBoards`: ids de board de los
 *  proyectos que no van (los archivados de la lista). */
export function entregablesParaEncuesta(proj: ProjItem[], excluirBoards: ReadonlySet<string> = new Set()): PorEncuestar[] {
  // La plantilla se decide por fase de cada proyecto, como en /proyectos.
  const porFase = new Map<string, ProjItem[]>();
  for (const p of proj) {
    if (excluirBoards.has(p.boardId)) continue;
    const k = `${p.boardId}\u0000${p.grupo}`;
    const lista = porFase.get(k);
    if (lista) lista.push(p); else porFase.set(k, [p]);
  }
  const out: PorEncuestar[] = [];
  for (const items of porFase.values()) {
    const desarrollo = isFase3(items[0].grupo)
      ? items.find((r) => !estaFueraDeMedicion(r.status) && isDesarrolloPorIteracionesStep(r.name))
      : undefined;
    for (const p of items) {
      const base = { pm: p.pm, origen: p.boardName };
      if (isFase3(p.grupo) && !estaFueraDeMedicion(p.status)) {
        if (!desarrollo) {
          const medibles = p.subitems.filter((s) => !estaFueraDeMedicion(s.status));
          if (esDone(p.status) && medibles.every((s) => esDone(s.status))) {
            out.push({ ...base, id: p.id, codigo: p.codigo || p.id, nombre: p.name, tipo: "entregable" });
          }
        } else if (desarrollo.id === p.id) {
          for (const s of p.subitems) {
            if (!esDone(s.status)) continue;
            out.push({ ...base, id: s.id, codigo: s.codigo || s.pmsId || s.id, nombre: s.name, tipo: "hito" });
          }
        }
      }
      if (NPS_STEP_RE.test(p.name)) {
        for (const s of p.subitems) {
          if (!esDone(s.status)) continue;
          out.push({ ...base, id: s.id, codigo: s.pmsId || s.id, nombre: s.name, tipo: "paso-nps" });
        }
      }
    }
  }
  return out;
}

/** PML cerrados (sin los anulados) que llevan encuesta NPS del PM. */
export function pmlParaEncuesta(req: ReqItem[]): PorEncuestar[] {
  return req
    .filter((r) => r.estado === "CERRADO" && !ANULADO_RE.test(r.status))
    .map((r) => ({ id: r.id, codigo: r.id, nombre: r.name, pm: r.pm, origen: "PML", tipo: "pml" as const }));
}
