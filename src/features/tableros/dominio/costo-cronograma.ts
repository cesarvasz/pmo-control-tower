// Costo por CRONOGRAMA (pedido del usuario 2026-12-10). Lógica PURA; la usa calcularTablero.
//   · La columna manual son las HORAS POR DÍA que dedica el Responsable.
//   · Horas plan  = horas por día × días hábiles del CPM (inicio → fin, ambos incluidos).
//   · Costo plan  = Horas plan × costo por hora del rol del Responsable (promedio si hay varios; falta un costo → vacío).
//   · Costo       = lo mismo, pero hasta la fecha que realmente rige: la Fecha Done si ya se cerró; si no, la Nueva fecha límite
//                   (reprogramado); si no, el fin del CPM (= el plan). Si pasa del Costo plan es un SOBRECOSTO (se pinta en rojo).
// Días hábiles = lunes a viernes sin asuetos (lib/holidays.ts: 2026 y 2027).

import { HOLIDAY_SET } from "@/lib/holidays";
import { costoPorHoras } from "./costo-horas";
import type { Rango } from "./tipos-columna/timeline";

const DIA = 86_400_000;
const MAX_DIAS = 3660; // 10 años: tope de seguridad del recorrido

/** Días hábiles entre dos fechas AAAA-MM-DD, AMBAS incluidas (un CPM de lunes a viernes = 5). Si `hasta` < `desde`, 0. */
export function diasHabiles(desde: string, hasta: string, asuetos: ReadonlySet<string> = HOLIDAY_SET): number {
  const a = Date.parse(`${desde}T00:00:00Z`);
  const b = Date.parse(`${hasta}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  let n = 0;
  const total = Math.min(Math.round((b - a) / DIA), MAX_DIAS);
  for (let i = 0; i <= total; i++) {
    const d = new Date(a + i * DIA);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && !asuetos.has(d.toISOString().slice(0, 10))) n++;
  }
  return n;
}

export type OrigenFin = "done" | "nueva" | "cpm";

export interface EntradaCronograma {
  /** Horas por día (la columna manual). */
  horasDia: unknown;
  plan: Rango | null;
  nuevaFecha: string | null;
  fechaDone: string | null;
  /** Costo por hora de cada Responsable (ver costoPorHoras). */
  tarifas: (number | null | undefined)[];
}

export interface Cronograma {
  horasPlan: number | null;
  costoPlan: number | null;
  /** Costo hasta la fecha que rige (Done › Nueva fecha límite › fin del CPM). */
  costo: number | null;
  fechaFin: string | null;
  origenFin: OrigenFin | null;
}

const VACIO: Cronograma = { horasPlan: null, costoPlan: null, costo: null, fechaFin: null, origenFin: null };
const centavos = (n: number) => Math.round(n * 100) / 100;

export function calcularCronograma(x: EntradaCronograma): Cronograma {
  const hd = x.horasDia;
  if (typeof hd !== "number" || !Number.isFinite(hd) || hd < 0 || !x.plan) return VACIO;
  const horasPlan = centavos(hd * diasHabiles(x.plan.desde, x.plan.hasta));
  const origenFin: OrigenFin = x.fechaDone ? "done" : x.nuevaFecha ? "nueva" : "cpm";
  const fechaFin = x.fechaDone ?? x.nuevaFecha ?? x.plan.hasta;
  const horasHasta = centavos(hd * diasHabiles(x.plan.desde, fechaFin));
  return { horasPlan, costoPlan: costoPorHoras(horasPlan, x.tarifas), costo: costoPorHoras(horasHasta, x.tarifas), fechaFin, origenFin };
}

/** Lo de un item con subelementos = la suma de lo de ellos (cada uno con su CPM, su Responsable y su fecha). null si ninguno tiene. */
export function sumarCronogramas(subs: Cronograma[]): Cronograma {
  const suma = (f: (c: Cronograma) => number | null): number | null => {
    const v = subs.map(f).filter((n): n is number => n !== null);
    return v.length ? centavos(v.reduce((a, b) => a + b, 0)) : null;
  };
  const r = { ...VACIO, horasPlan: suma((c) => c.horasPlan), costoPlan: suma((c) => c.costoPlan), costo: suma((c) => c.costo) };
  return r;
}

/** Cuánto pasó el costo de lo planeado (0 si no pasó o falta alguno de los dos). Tolera el redondeo de centavos. */
export function sobrecosto(c: Pick<Cronograma, "costo" | "costoPlan">): number {
  if (c.costo === null || c.costoPlan === null) return 0;
  const d = centavos(c.costo - c.costoPlan);
  return d > 0.004 ? d : 0;
}
