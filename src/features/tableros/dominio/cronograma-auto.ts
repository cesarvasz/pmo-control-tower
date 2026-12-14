// CPM AUTOMÁTICO (pedido del usuario 2026-12-11). Lógica PURA.
//   · El proyecto tiene una FECHA DE INICIO (se pide al asignar la Clase en Aprobadas; se puede cambiar en el tablero).
//   · Cada elemento «hoja» lleva sus «Days» (antes «Días para completar»; días hábiles, lunes a viernes sin asuetos). La hoja es un item SIN
//     subelementos o, si el item tiene subelementos, cada subelemento.
//   · Las hojas forman UNA sola cadena en el orden del tablero (grupos, items, subelementos): la primera arranca en la fecha de inicio
//     (o el primer día hábil después); cada una siguiente arranca el día hábil SIGUIENTE al fin de la anterior. Su fin = inicio + Days
//     (inicio y fin incluidos: 1 día = empieza y termina el mismo día).
//   · Un item con subelementos toma como CPM el mínimo de los inicios y el máximo de los fines de sus subelementos.
//   · Una hoja sin Days (vacío, 0, negativo o decimal) NO tiene CPM, sale en alertas y la cadena SIGUE desde el último fin calculado.
// Ver dominio/costo-cronograma.ts (diasHabiles) y datos/cronograma-auto.ts (el que lo guarda).

import { HOLIDAY_SET } from "@/lib/holidays";
import type { Rango } from "./tipos-columna/timeline";

const DIA = 86_400_000;
/** Tope de seguridad: ningún elemento dura más de 10 años hábiles (evita recorridos sin fin con datos absurdos). */
export const MAX_DIAS_PARA_COMPLETAR = 2600;

const aMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const aIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** ¿Es una fecha AAAA-MM-DD real? */
export function esFechaIso(v: unknown): v is string {
  return typeof v === "string" && FECHA_ISO.test(v) && Number.isFinite(aMs(v)) && aIso(aMs(v)) === v;
}

export function esDiaHabil(iso: string, asuetos: ReadonlySet<string> = HOLIDAY_SET): boolean {
  const dow = new Date(aMs(iso)).getUTCDay();
  return dow !== 0 && dow !== 6 && !asuetos.has(iso);
}

/** La fecha misma si es día hábil; si no, el primer día hábil después. */
export function primerDiaHabil(iso: string, asuetos: ReadonlySet<string> = HOLIDAY_SET): string {
  let ms = aMs(iso);
  for (let i = 0; i < 400 && !esDiaHabil(aIso(ms), asuetos); i++) ms += DIA;
  return aIso(ms);
}

/** El día hábil SIGUIENTE a la fecha (estrictamente después). */
export function diaHabilSiguiente(iso: string, asuetos: ReadonlySet<string> = HOLIDAY_SET): string {
  return primerDiaHabil(aIso(aMs(iso) + DIA), asuetos);
}

/** La fecha en que termina algo que dura `dias` días hábiles y arranca en `inicio` (día hábil; el inicio cuenta como el 1.º). */
export function finPorDias(inicio: string, dias: number, asuetos: ReadonlySet<string> = HOLIDAY_SET): string {
  let fin = primerDiaHabil(inicio, asuetos);
  for (let i = 1; i < dias; i++) fin = diaHabilSiguiente(fin, asuetos);
  return fin;
}

/** Los Days de una hoja: un entero de 1 en adelante (hasta MAX_DIAS_PARA_COMPLETAR); si no, null (= falta el dato). */
export function diasValidos(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_DIAS_PARA_COMPLETAR ? v : null;
}

/** Un item en el orden del tablero, con sus subelementos en su orden. `dias` de un item con subelementos no se usa (su CPM sale de ellos). */
export interface NodoCronograma {
  id: string;
  dias: unknown;
  subs: { id: string; dias: unknown }[];
}

export interface PlanCronograma {
  /** CPM calculado de cada elemento que lo tiene (hojas y items con subelementos). */
  rangos: Map<string, Rango>;
  /** Hojas sin Days válidos (no tienen CPM). */
  sinDias: Set<string>;
}

export function planificarCronograma(inicio: string, items: NodoCronograma[], asuetos: ReadonlySet<string> = HOLIDAY_SET): PlanCronograma {
  const rangos = new Map<string, Rango>();
  const sinDias = new Set<string>();
  let desde = primerDiaHabil(inicio, asuetos);

  const poner = (id: string, dias: unknown): Rango | null => {
    const n = diasValidos(dias);
    if (n === null) { sinDias.add(id); return null; } // no se calcula y la cadena sigue donde iba
    const r = { desde, hasta: finPorDias(desde, n, asuetos) };
    rangos.set(id, r);
    desde = diaHabilSiguiente(r.hasta, asuetos);
    return r;
  };

  for (const it of items) {
    if (!it.subs.length) { poner(it.id, it.dias); continue; }
    const hijos = it.subs.map((s) => poner(s.id, s.dias)).filter((r): r is Rango => r !== null);
    if (!hijos.length) continue;
    rangos.set(it.id, {
      desde: hijos.reduce((a, r) => (r.desde < a ? r.desde : a), hijos[0].desde),
      hasta: hijos.reduce((a, r) => (r.hasta > a ? r.hasta : a), hijos[0].hasta),
    });
  }
  return { rangos, sinDias };
}

/** ¿Esta columna es un CPM que calcula la app? (el tablero tiene fecha de inicio y la columna «Days» de su nivel). */
export function cpmAutomatico(
  tablero: { fechaInicio?: string | null }, columnas: { nivel: string; rol: string | null }[], c: { nivel: string; rol: string | null },
): boolean {
  return !!tablero.fechaInicio && c.rol === "plan" && columnas.some((x) => x.nivel === c.nivel && x.rol === "dias_plan");
}

export const MENSAJE_CPM_AUTOMATICO =
  "El CPM de este proyecto se calcula solo: parte de la fecha de inicio del proyecto y de los «Days» de cada elemento (y de su orden).";

export const MENSAJE_CPM_BLOQUEADO =
  "Las fechas CPM de este proyecto están bloqueadas por su plantilla: solo un Admin puede editarlas.";

/** ¿Puede este usuario escribir a mano las fechas CPM (rol «plan»)? Si la plantilla las bloquea, solo un Admin. (El CPM automático no se escribe: ver cpmAutomatico.) */
export const puedeEditarCpm = (cpmBloqueado: boolean | undefined, esAdmin: boolean): boolean => !cpmBloqueado || esAdmin;

/** El aviso de una hoja sin Days (va a las alertas del tablero). */
export const AVISO_SIN_DIAS = "Sin «Days»: sin ese dato no se calcula su CPM.";
