// Costo por CRONOGRAMA (pedido del usuario 2026-12-10). Lógica PURA; la usa calcularTablero.
//   · La columna manual son las HORAS POR DÍA que dedica el Responsable.
//   · Horas plan  = horas por día × días hábiles del CPM (inicio → fin, ambos incluidos).
//   · Costo plan  = Horas plan × costo por hora del rol de CADA Responsable (principal y secundarios SUMAN; falta un costo → vacío).
//   · Costo       = lo mismo, pero hasta la fecha que realmente rige: la Fecha Done si ya se cerró; si no, la Nueva fecha límite
//                   (reprogramado); si no, el fin del CPM (= el plan). Si pasa del Costo plan es un SOBRECOSTO (se pinta en rojo).
//   · Lo que SIGUE ABIERTO (sin Fecha Done y sin Status «hecho») y ya pasó su fin sigue sumando costo hasta HOY (decisión del usuario 2026-12-10).
//   · Una Fecha Done o Nueva fecha límite ANTERIOR al inicio del CPM deja el costo en 0 con aviso (decisión del usuario 2026-12-10).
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

/** De dónde sale la fecha hasta la que se cuenta el costo: Fecha Done, Nueva fecha límite, fin del CPM, o HOY (sigue abierto y ya pasó su fin). */
export type OrigenFin = "done" | "nueva" | "cpm" | "abierto";

export interface EntradaCronograma {
  /** Horas por día (la columna manual). */
  horasDia: unknown;
  plan: Rango | null;
  nuevaFecha: string | null;
  fechaDone: string | null;
  /** Costo por hora de cada Responsable (ver costoPorHoras). */
  tarifas: (number | null | undefined)[];
  /** Hoy (AAAA-MM-DD): lo que sigue abierto después de su fin suma costo hasta hoy. Sin él no sigue sumando. */
  hoy?: string;
  /** Su Status ya está en una etiqueta «hecho» (Done), aunque no tenga Fecha Done: no sigue sumando. */
  cerrado?: boolean;
}

export interface Cronograma {
  horasPlan: number | null;
  costoPlan: number | null;
  /** Costo hasta la fecha que rige (Done › Nueva fecha límite › fin del CPM; o hoy si sigue abierto y ya pasó su fin). */
  costo: number | null;
  fechaFin: string | null;
  origenFin: OrigenFin | null;
}

/** Hasta qué fecha se cuenta el costo real de un elemento con CPM, y de dónde sale esa fecha. */
export function finDelCosto(x: Pick<EntradaCronograma, "nuevaFecha" | "fechaDone" | "hoy" | "cerrado"> & { plan: Rango }): { fecha: string; origen: OrigenFin } {
  if (x.fechaDone) return { fecha: x.fechaDone, origen: "done" };
  const planeado = x.nuevaFecha ?? x.plan.hasta;
  const origen: OrigenFin = x.nuevaFecha ? "nueva" : "cpm";
  // Una Nueva fecha límite anterior al inicio del CPM es un dato mal puesto: costo 0 con aviso (fin_antes), no sigue sumando.
  if (planeado < x.plan.desde) return { fecha: planeado, origen };
  if (!x.cerrado && x.hoy && x.hoy > planeado) return { fecha: x.hoy, origen: "abierto" };
  return { fecha: planeado, origen };
}

const VACIO: Cronograma = { horasPlan: null, costoPlan: null, costo: null, fechaFin: null, origenFin: null };
const centavos = (n: number) => Math.round(n * 100) / 100;

export function calcularCronograma(x: EntradaCronograma): Cronograma {
  const hd = x.horasDia;
  if (typeof hd !== "number" || !Number.isFinite(hd) || hd < 0 || !x.plan) return VACIO;
  const horasPlan = centavos(hd * diasHabiles(x.plan.desde, x.plan.hasta));
  const { fecha: fechaFin, origen: origenFin } = finDelCosto({ ...x, plan: x.plan });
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

/**
 * Lo que le FALTA a un elemento para que se le calcule el costo (pedido 2026-12-10: el botón de alertas se prende cuando faltan datos).
 *   · plan        — sin CPM.
 *   · horas_dia   — sin horas por día.
 *   · responsable — sin Responsable.
 *   · costo_hora  — tiene Responsable, pero su rol no tiene Costo Hora en el Directorio.
 *   · fin_antes   — la Fecha Done (o la Nueva fecha límite) es ANTERIOR al inicio del CPM: el costo queda en 0.
 */
export type FaltaCosto = "plan" | "horas_dia" | "responsable" | "costo_hora" | "fin_antes";

export function faltantesDeCosto(x: EntradaCronograma): FaltaCosto[] {
  const r: FaltaCosto[] = [];
  if (!x.plan) r.push("plan");
  const hd = x.horasDia;
  if (typeof hd !== "number" || !Number.isFinite(hd) || hd < 0) r.push("horas_dia");
  if (!x.tarifas.length) r.push("responsable");
  else if (x.tarifas.some((t) => typeof t !== "number" || !Number.isFinite(t))) r.push("costo_hora");
  const fin = x.fechaDone ?? x.nuevaFecha;
  if (x.plan && fin && fin < x.plan.desde) r.push("fin_antes");
  return r;
}

/** Cuánto pasó el costo de lo planeado (0 si no pasó o falta alguno de los dos). Tolera el redondeo de centavos. */
export function sobrecosto(c: Pick<Cronograma, "costo" | "costoPlan">): number {
  if (c.costo === null || c.costoPlan === null) return 0;
  const d = centavos(c.costo - c.costoPlan);
  return d > 0.004 ? d : 0;
}
