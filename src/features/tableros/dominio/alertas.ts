// Las ALERTAS de un elemento (pedido 2026-12-09): lo que está mal y hay que mirar. Lógica PURA; la columna «Alertas» las muestra
// (tipos-columna/alertas.ts) y calculos.ts las calcula con los valores del elemento y de su padre.
//
// Hoy son dos:
//   1. El CPM de un SUBELEMENTO debe quedar dentro del CPM de su elemento padre (y el padre debe tener CPM para poder compararlo).
//   2. Fecha límite vencida: la fecha límite ya pasó (antes de hoy) y el status sigue en «Working on it» / «Future Steps».
// Agregar una alerta = agregar una regla a `alertasDe`.

import { fecha } from "./tipos-columna/fecha";
import type { Rango } from "./tipos-columna/timeline";

/** Los status con los que una fecha límite vencida es una alerta. Se comparan sin tildes ni mayúsculas; «En curso» es el nombre de «Working on it» en las plantillas de la app. */
export const STATUS_QUE_ALERTAN = ["working on it", "en curso", "future steps", "futuro steps"];

const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const f = (iso: string) => fecha.valor.texto(iso, {});
const rango = (r: Rango) => `${f(r.desde)} → ${f(r.hasta)}`;

export interface EntradaAlertas {
  /** El elemento es un subelemento (se valida su CPM contra el del padre). */
  esSub: boolean;
  /** CPM del elemento (null = no tiene). */
  plan: Rango | null;
  /** CPM del padre (solo subelementos; null = el padre no tiene). */
  planPadre: Rango | null;
  /** Fecha límite (AAAA-MM-DD) o, si no hay, el fin del CPM. */
  fechaLimite: string | null;
  /** Texto de la etiqueta de su status. */
  status: string | null;
  /** Hoy, AAAA-MM-DD. */
  hoy: string;
}

export function alertasDe(e: EntradaAlertas): string[] {
  const avisos: string[] = [];

  if (e.esSub && e.plan) {
    if (!e.planPadre) avisos.push(`El elemento padre no tiene CPM: no se puede comprobar que el del subelemento (${rango(e.plan)}) quede dentro.`);
    else if (e.plan.desde < e.planPadre.desde || e.plan.hasta > e.planPadre.hasta) {
      avisos.push(`El CPM del subelemento (${rango(e.plan)}) se sale del CPM del elemento padre (${rango(e.planPadre)}).`);
    }
  }

  if (e.fechaLimite && e.fechaLimite < e.hoy && e.status && STATUS_QUE_ALERTAN.includes(clave(e.status))) {
    avisos.push(`La fecha límite (${f(e.fechaLimite)}) ya pasó y el status sigue en «${e.status}».`);
  }

  return avisos;
}
