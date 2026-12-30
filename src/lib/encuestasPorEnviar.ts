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
//
// Encuesta por TODO el proyecto (2026-12-30, pedido del usuario, solo VOLT): en los proyectos de ENCUESTA_POR_PROYECTO
// no salen sus entregables ni hitos; sale una sola fila, el item «Encuesta para NPS» de Revisión | Cierre ROI (su id es
// el `reqId`, que el NPS del proyecto ya cuenta: npsStepIds). Sale aunque no esté Done (decisión mía): ese item se cierra
// justamente cuando la encuesta ya se mandó.
//
// Proyectos archivados (ocultos de la lista de /tableros, `excluirBoards`) y proyectos COMPLETAMENTE CERRADOS (todos sus
// items y subitems que se miden están Done: proyectoCerrado): no salen, salvo las filas que ya tienen encuestas enviadas
// (`conEncuesta`), para no perder lo que ya se mandó o se contestó (2026-12-30, pedido del usuario; que la regla sea por
// fila y no por proyecto lo decidí yo).
// Los que están en On Hold desde la app ya no vienen: se pasa `data` de DataContext, que llega sin ellos (aplicarOnHold).
//
// PML: no tienen status Done. Salen los CERRADOS, salvo los anulados («Anulado xCKU»). Los PML en On Hold ya llegan
// filtrados por DataContext. Desde el 2026-12-30 (pedido del usuario) solo los que ya tienen encuestas enviadas.

import type { ProjItem, ReqItem } from "@/types";
import { estaFueraDeMedicion } from "@/lib/proj";
import { isDesarrolloPorIteracionesStep, isFase3 } from "@/lib/dashboard";

export type TipoEncuesta = "entregable" | "hito" | "paso-nps" | "proyecto" | "pml";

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

/** Proyectos que se encuestan una sola vez, por todo el proyecto (id del board): PM-007 VOLT. */
export const ENCUESTA_POR_PROYECTO: ReadonlySet<string> = new Set(["18415279873"]);

/** Proyectos que no salen en «Por enviar» aunque no estén archivados ni cerrados, como los archivados (quedan solo sus filas
 *  con encuestas enviadas): PM-017 Impala 2.0 (2026-12-30, pedido del usuario). Id del board. */
export const SIN_ENCUESTAS_POR_ENVIAR: ReadonlySet<string> = new Set(["18438165885"]);

const NPS_STEP_RE = /encuesta para nps/i;
const ANULADO_RE = /anulad/i;
const esDone = (s: string) => s.trim().toLowerCase() === "done";
/** «PM-007 | VOLT 🏬» → «VOLT 🏬». */
const sinCodigo = (tablero: string) => tablero.replace(/^\s*PMO?-\d+\s*[|·:-]\s*/i, "").trim() || tablero;

/** El proyecto ya cerró todo: tiene algo que se mide y todos sus items y subitems que se miden están Done. */
export function proyectoCerrado(items: ProjItem[]): boolean {
  const medibles = items.filter((p) => !estaFueraDeMedicion(p.status));
  return medibles.length > 0 && medibles.every((p) =>
    esDone(p.status) && p.subitems.every((s) => estaFueraDeMedicion(s.status) || esDone(s.status)));
}

/** Entregables (e hitos) de los proyectos, ya en Done, que llevan encuesta NPS del PM. `excluirBoards`: ids de board de los
 *  proyectos archivados; de ellos, y de los proyectos ya cerrados (proyectoCerrado), solo quedan las filas cuyo id está en
 *  `conEncuesta` (ya tienen encuestas enviadas). */
export function entregablesParaEncuesta(
  proj: ProjItem[],
  excluirBoards: ReadonlySet<string> = new Set(),
  conEncuesta: ReadonlySet<string> = new Set(),
): PorEncuestar[] {
  // La plantilla se decide por fase de cada proyecto, como en /proyectos.
  const porFase = new Map<string, ProjItem[]>();
  for (const p of proj) {
    const k = `${p.boardId}\u0000${p.grupo}`;
    const lista = porFase.get(k);
    if (lista) lista.push(p); else porFase.set(k, [p]);
  }
  // PM del proyecto (para la fila de todo el proyecto: su item no trae PM): el primero que aparezca en sus items.
  const pmDelTablero = new Map<string, string>();
  for (const p of proj) {
    const pm = p.pm || p.resp || p.responsible;
    if (pm && !pmDelTablero.has(p.boardId)) pmDelTablero.set(p.boardId, pm);
  }
  const out: PorEncuestar[] = [];
  for (const items of porFase.values()) {
    const desarrollo = isFase3(items[0].grupo)
      ? items.find((r) => !estaFueraDeMedicion(r.status) && isDesarrolloPorIteracionesStep(r.name))
      : undefined;
    for (const p of items) {
      const base = { pm: p.pm, origen: p.boardName };
      if (ENCUESTA_POR_PROYECTO.has(p.boardId)) {
        if (NPS_STEP_RE.test(p.name) && !estaFueraDeMedicion(p.status)) {
          out.push({
            ...base, pm: p.pm || pmDelTablero.get(p.boardId) || "",
            id: p.id, codigo: p.codigo || p.id, nombre: sinCodigo(p.boardName), tipo: "proyecto",
          });
        }
        continue;
      }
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
  const fuera = new Set([...excluirBoards, ...SIN_ENCUESTAS_POR_ENVIAR]);
  const porTablero = new Map<string, ProjItem[]>();
  for (const p of proj) {
    const lista = porTablero.get(p.boardId);
    if (lista) lista.push(p); else porTablero.set(p.boardId, [p]);
  }
  for (const [boardId, items] of porTablero) if (proyectoCerrado(items)) fuera.add(boardId);
  if (!fuera.size) return out;
  const boardDe = new Map<string, string>();
  for (const p of proj) {
    boardDe.set(p.id, p.boardId);
    for (const s of p.subitems) boardDe.set(s.id, p.boardId);
  }
  return out.filter((r) => !fuera.has(boardDe.get(r.id) ?? "") || conEncuesta.has(r.id));
}

/** PML cerrados (sin los anulados) que llevan encuesta NPS del PM. Con `soloConEncuesta`, solo los que ya tienen encuestas
 *  enviadas: los PML sin enviar no salen en «Por enviar» (2026-12-30, pedido del usuario). */
export function pmlParaEncuesta(req: ReqItem[], soloConEncuesta?: ReadonlySet<string>): PorEncuestar[] {
  return req
    .filter((r) => r.estado === "CERRADO" && !ANULADO_RE.test(r.status) && (!soloConEncuesta || soloConEncuesta.has(r.id)))
    .map((r) => ({ id: r.id, codigo: r.id, nombre: r.name, pm: r.pm, origen: "PML", tipo: "pml" as const }));
}
