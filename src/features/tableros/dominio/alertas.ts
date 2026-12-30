// Las ALERTAS de un elemento (pedido 2026-12-09): lo que está mal y hay que mirar. Lógica PURA; la columna «Alertas» las muestra
// (tipos-columna/alertas.ts) y calculos.ts las calcula con los valores del elemento y de su padre.
//
// Hoy son cinco:
//   1. El CPM de un SUBELEMENTO debe quedar dentro del CPM de su elemento padre (y el padre debe tener CPM para poder compararlo).
//      Desde el 2026-12-30 el CPM del padre se CALCULA de sus subelementos (dominio/reglas-cpm.ts · cpmCalculado), así que siempre
//      los cubre: la alerta queda solo de resguardo (p. ej. un tablero con columna de CPM en los subelementos y no en los items).
//   2. Fecha límite vencida: la fecha límite ya pasó (antes de hoy) y el status sigue en «Working on it» / «Future Steps».
//   3. Tiene Responsable y sigue abierto, pero no tiene CPM: no se le puede revisar la carga (2026-12-23, dominio/carga.ts).
//   4. Riesgo por sobrecarga: alguno de sus Responsables tiene OTRAS tareas en el mismo periodo (2026-12-23, dominio/carga.ts).
//   5. Un HITO con un CPM de varios días (2026-12-30): un Hito dura un solo día (dominio/reglas-cpm.ts); ya no se puede guardar así.
//   La 3 y la 4 solo salen donde se revisa la carga: el tablero abierto en pantalla, que conoce las tareas de todos los proyectos.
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
  /** Tiene Responsable, sigue abierto y no tiene CPM (dominio/carga.ts · faltaPeriodo). */
  faltaPeriodo?: boolean;
  /** Responsables con otras tareas en su mismo periodo: nombre de la persona y el texto de cada tarea (dominio/carga.ts · traslapesDe). */
  traslapes?: { persona: string; tareas: string[] }[];
  /** Es un Hito (su Tipo). */
  esHito?: boolean;
}

/** Cuántas tareas se nombran en el aviso de sobrecarga; las demás se resumen en «y N más». */
export const MAX_TAREAS_EN_AVISO = 3;

export function alertasDe(e: EntradaAlertas): string[] {
  const avisos: string[] = [];

  if (e.esSub && e.plan) {
    if (!e.planPadre) avisos.push(`El elemento padre no tiene CPM: no se puede comprobar que el del subelemento (${rango(e.plan)}) quede dentro.`);
    else if (e.plan.desde < e.planPadre.desde || e.plan.hasta > e.planPadre.hasta) {
      avisos.push(`El CPM del subelemento (${rango(e.plan)}) se sale del CPM del elemento padre (${rango(e.planPadre)}).`);
    }
  }

  if (e.esHito && e.plan && e.plan.desde !== e.plan.hasta) {
    avisos.push(`Es un Hito y su CPM dura varios días (${rango(e.plan)}): un Hito es de un solo día.`);
  }

  if (e.fechaLimite && e.fechaLimite < e.hoy && e.status && STATUS_QUE_ALERTAN.includes(clave(e.status))) {
    avisos.push(`La fecha límite (${f(e.fechaLimite)}) ya pasó y el status sigue en «${e.status}».`);
  }

  if (e.faltaPeriodo) avisos.push("Tiene Responsable pero no tiene CPM: no se puede revisar si se cruza con otras tareas de esa persona.");

  for (const t of e.traslapes ?? []) {
    const n = t.tareas.length;
    if (!n) continue;
    const nombradas = t.tareas.slice(0, MAX_TAREAS_EN_AVISO).join("; ");
    const resto = n > MAX_TAREAS_EN_AVISO ? ` y ${n - MAX_TAREAS_EN_AVISO} más` : "";
    avisos.push(`Riesgo por sobrecarga: ${t.persona} tiene ${n} ${n === 1 ? "tarea más" : "tareas más"} en el mismo periodo (${nombradas}${resto}).`);
  }

  return avisos;
}
