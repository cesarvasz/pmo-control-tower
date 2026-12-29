// src/lib/prioridades.ts
// /prioridades (reunión de los lunes con Gerencia General): lo que se CALCULA de cada prioridad con los datos que la app ya
// carga (useData). Qué proyectos y PML tiene ligados lo decide el servidor (features/tableros/dominio/prioridades.ts); aquí
// se buscan en el portafolio y se resumen. No inventa métricas:
//  · Salud: la misma cuenta que el EVM · PMO del Control Tower filtrado a esos elementos (nota de cada Proyecto/PML promediada por
//    Clase y ponderada con los pesos del EVM; sin Iniciativas, porque esas son por PM). Sin clase no cuenta.
//  · Hitos: los items y subitems de sus proyectos con Type «Hito» y Limit Date en las próximas `dias` semanas, los
//    atrasados (regla de la app: Limit Date vencida sin Done) y lo cerrado en los últimos 7 días.
//  · Metas (año, trimestre, semana): actividades (items y subitems) con Limit Date del periodo que ya debían cerrarse vs
//    las cerradas.
//  · Resumen de la semana: las actividades (items y subitems) cerradas en esos 7 días y el «Avance real» del Status Card de sus proyectos.
// Módulo PURO. Recibe el `data` SIN lo que está en On Hold (ver aplicarOnHold).

import { classifyDev } from "@/lib/devTimeline";
import { sinLetraDeFase } from "@/lib/dashboard";
import { weightedEvm } from "@/lib/health";
import { buildProjectSummary, calcProgress } from "@/lib/projSummary";
import { partesEvmPortafolio, type ElementoPortafolio, type TipoPortafolio } from "@/lib/portafolio";
import type { ProjItem } from "@/types";

/** Lo ligado a una prioridad (viene del servidor). */
export interface LigadosPrioridad {
  proyectos: string[];
  pml: string[];
}

/** Los Proyectos y PML del portafolio ligados a la prioridad, y los códigos que no están en los datos (On Hold, o un
 *  proyecto que la app aún no mide). Proyectos por su código (PM-011), PML por su id. */
export function elementosDePrioridad(
  p: LigadosPrioridad, elementos: ElementoPortafolio[],
): { elementos: ElementoPortafolio[]; faltantes: { tipo: TipoPortafolio; id: string }[] } {
  const codigos = new Set(p.proyectos.map((c) => c.toUpperCase()));
  const pml = new Set(p.pml);
  const out = elementos.filter((e) => (e.tipo === "proyecto" ? codigos.has(e.codigo.toUpperCase()) : pml.has(e.id)));
  const vistos = new Set(out.map((e) => (e.tipo === "proyecto" ? e.codigo.toUpperCase() : e.id)));
  return {
    elementos: out,
    faltantes: [
      ...p.proyectos.filter((c) => !vistos.has(c.toUpperCase())).map((id) => ({ tipo: "proyecto" as const, id })),
      ...p.pml.filter((id) => !vistos.has(id)).map((id) => ({ tipo: "pml" as const, id })),
    ],
  };
}

/** Nota de salud (0–1) de la prioridad: el EVM por Clase de sus elementos (proyectos completos incluidos, como en el
 *  Control Tower). null si ninguno tiene nota y clase. */
export function saludPrioridad(elementos: ElementoPortafolio[]): number | null {
  return weightedEvm(partesEvmPortafolio(null, elementos));
}

/** PM de la prioridad: el que se cargó en el tablero Estrategia; si no hay, los PM de lo que tiene ligado. */
export function pmsDePrioridad(pmEstrategia: string[], elementos: ElementoPortafolio[]): { pms: string[]; deLoLigado: boolean } {
  if (pmEstrategia.length) return { pms: pmEstrategia, deLoLigado: false };
  const pms = [...new Set(elementos.map((e) => e.pm.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  return { pms, deLoLigado: pms.length > 0 };
}

// ── Hitos ───────────────────────────────────────────────────────────────

export type EstadoHito = "Atrasado" | "En curso" | "Pendiente" | "Completado";

export interface HitoPrioridad {
  id: string;
  /** Código del proyecto (PM-011). */
  codigo: string;
  /** Nombre del proyecto. */
  proyecto: string;
  /** Nombre del hito. */
  nombre: string;
  /** El entregable (item) al que pertenece el hito si es un subitem; null si el hito es el item mismo. */
  entregable: string | null;
  fase: string;
  /** Limit Date (la que manda para «atrasado»). */
  fecha: Date | null;
  /** «New Limit Date» si la fecha se movió. */
  nuevaFecha: Date | null;
  /** Fecha real de cierre (solo los Completados). */
  fin: Date | null;
  responsable: string;
  estado: EstadoHito;
}

/** Semanas hacia adelante que mira el bloque de hitos (4 semanas = 28 días naturales). */
export const DIAS_HITOS = 28;
/** Días hacia atrás en que un hito cerrado todavía se muestra (lo logrado la semana pasada). */
export const DIAS_COMPLETADOS = 7;

const inicioDelDia = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const finDelDia = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const masDias = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const ORDEN_ESTADO: Record<EstadoHito, number> = { Atrasado: 0, "En curso": 1, Pendiente: 1, Completado: 1 };

/** Abierto: Atrasado si venció su Limit Date (la regla de la app), si no En curso / Pendiente según su status. */
function estadoAbierto(status: string, estado: string, fecha: Date | null): EstadoHito {
  if (estado === "ATRASADO" && fecha !== null) return "Atrasado";
  return classifyDev(status) === "working" ? "En curso" : "Pendiente";
}

/** ¿La columna «Type» dice Hito? Sin distinguir mayúsculas ni tildes. */
export const esHito = (tipo: string | undefined) =>
  (tipo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() === "hito";

/** Los hitos de la prioridad: los items y subitems de sus proyectos con Type «Hito» (solo eso, lo demás no se lista) que
 *  vencen en las próximas `dias` semanas, los atrasados y los cerrados en los últimos 7 días. Atrasados primero (del más
 *  viejo al más nuevo) y luego todo por fecha. Los PML no entran: no tienen Type. */
export function hitosPrioridad(elementos: ElementoPortafolio[], proj: ProjItem[], hoy: Date, dias = DIAS_HITOS): HitoPrioridad[] {
  const desde = inicioDelDia(masDias(hoy, -DIAS_COMPLETADOS));
  const hasta = finDelDia(masDias(hoy, dias));
  const hoyFin = finDelDia(hoy);
  const out: HitoPrioridad[] = [];

  const agregar = (base: Omit<HitoPrioridad, "fin" | "estado">, status: string, estadoFecha: string, cierre: Date | null) => {
    if (status === "Done") {
      if (cierre && cierre >= desde && cierre <= hoyFin) out.push({ ...base, fin: cierre, estado: "Completado" });
      return;
    }
    const estado = estadoAbierto(status, estadoFecha, base.fecha);
    const vigente = base.nuevaFecha ?? base.fecha;
    if (estado === "Atrasado" || (vigente !== null && vigente <= hasta)) out.push({ ...base, fin: null, estado });
  };

  const proyectos = new Map(elementos.filter((e) => e.tipo === "proyecto").map((e) => [e.id, e]));
  for (const it of proj) {
    const e = proyectos.get(it.boardId);
    if (!e) continue;
    const comun = { codigo: e.codigo, proyecto: e.nombre || e.codigo, fase: sinLetraDeFase(it.grupo) };
    if (esHito(it.tipo)) {
      agregar({
        ...comun, id: it.id, nombre: it.name, entregable: null, fecha: it.deadline, nuevaFecha: it.newLimitDate ?? null,
        responsable: it.responsible || it.resp || "",
      }, it.status, it.estado, it.endDate);
    }
    for (const sub of it.subitems) {
      if (!esHito(sub.tipo)) continue;
      agregar({
        ...comun, id: sub.id, nombre: sub.name, entregable: it.name, fecha: sub.deadline, nuevaFecha: sub.newLimitDate ?? null,
        responsable: sub.responsible || it.responsible || it.resp || "",
      }, sub.status, sub.estado, sub.actualEnd);
    }
  }

  const cuando = (h: HitoPrioridad) => (h.fin ?? (h.estado === "Atrasado" ? h.fecha : h.nuevaFecha ?? h.fecha))?.getTime() ?? Infinity;
  return out.sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || cuando(a) - cuando(b)
    || a.codigo.localeCompare(b.codigo, "es", { numeric: true }));
}

/** Cuántos hitos hay en cada estado. */
export function conteoHitos(hitos: HitoPrioridad[]): Record<EstadoHito, number> {
  const c: Record<EstadoHito, number> = { Atrasado: 0, "En curso": 0, Pendiente: 0, Completado: 0 };
  for (const h of hitos) c[h.estado]++;
  return c;
}

// ── Metas: lo planeado vs lo completado ─────────────────────────────────

export interface MetaPeriodo {
  /** Actividades (items y subitems) con Limit Date dentro del periodo. */
  planeados: number;
  /** De esas, las que ya debían estar cerradas hoy (Limit Date antes de hoy): la meta a la fecha. */
  meta: number;
  /** De la meta a la fecha, las cerradas (Done). */
  real: number;
  /** real ÷ meta (0–1); null si a la fecha todavía no tocaba cerrar nada. */
  pct: number | null;
}

/** Meta de un periodo (el año, el trimestre, la semana): de TODAS las actividades de sus proyectos —cada item y cada
 *  subitem, sin importar su Type (Hito / Entregable / Actividad), con su propia fecha y status— con Limit Date en
 *  [desde, hasta], cuántas ya debían estar cerradas hoy y cuántas lo están. La Limit Date es la ORIGINAL (no la New Limit
 *  Date), como en «Atrasado»; en los tableros de la app es el fin de su CPM (projProcess). Si todo lo planeado a la fecha
 *  está cerrado, la meta va al 100 %. Corte `< hoy` como calcPlannedProgress: lo que vence hoy todavía no cuenta. Lo
 *  cerrado tarde cuenta como cerrado. `desde` null = sin límite (todo lo planeado hasta `hasta`). Los PML no entran. */
export function metaPeriodo(elementos: ElementoPortafolio[], proj: ProjItem[], desde: Date | null, hasta: Date, hoy: Date): MetaPeriodo {
  const ids = new Set(elementos.filter((e) => e.tipo === "proyecto").map((e) => e.id));
  const ini = desde ? inicioDelDia(desde) : null;
  const fin = finDelDia(hasta);
  const corte = inicioDelDia(hoy);
  let planeados = 0, meta = 0, real = 0;
  const contar = (deadline: Date | null, status: string) => {
    if (!deadline || (ini && deadline < ini) || deadline > fin) return;
    planeados++;
    if (deadline >= corte) return;
    meta++;
    if (status === "Done") real++;
  };
  for (const it of proj) {
    if (!ids.has(it.boardId)) continue;
    contar(it.deadline, it.status);
    for (const sub of it.subitems) contar(sub.deadline, sub.status);
  }
  return { planeados, meta, real, pct: meta ? real / meta : null };
}

/** Meta anual: todo lo planeado hasta el 31-dic del año del tablero, incluido lo que arrancó antes (un proyecto de 2027 que
 *  empezó en diciembre de 2026 ya cuenta lo que debía cerrar entonces). */
export const metaAnual = (elementos: ElementoPortafolio[], proj: ProjItem[], anio: number, hoy: Date) =>
  metaPeriodo(elementos, proj, null, new Date(anio, 11, 31), hoy);

/** Meta del trimestre `q` (1–4) del año del tablero: sus tres meses; Q1 suma además lo de antes del año (el arranque). */
export const metaTrimestre = (elementos: ElementoPortafolio[], proj: ProjItem[], anio: number, q: number, hoy: Date) =>
  metaPeriodo(elementos, proj, q === 1 ? null : new Date(anio, (q - 1) * 3, 1), new Date(anio, q * 3, 0), hoy);

/** Actividades (items y subitems, sin importar su Type) cerradas en los últimos DIAS_COMPLETADOS días: Done con su fecha
 *  de cierre (End Date del item, Actual End del subitem) en ese rango. */
export function completadasSemana(elementos: ElementoPortafolio[], proj: ProjItem[], hoy: Date): number {
  const ids = new Set(elementos.filter((e) => e.tipo === "proyecto").map((e) => e.id));
  const desde = inicioDelDia(masDias(hoy, -DIAS_COMPLETADOS));
  const hasta = finDelDia(hoy);
  const enSemana = (status: string, fin: Date | null) => status === "Done" && fin !== null && fin >= desde && fin <= hasta;
  let n = 0;
  for (const it of proj) {
    if (!ids.has(it.boardId)) continue;
    if (enSemana(it.status, it.endDate)) n++;
    for (const sub of it.subitems) if (enSemana(sub.status, sub.actualEnd)) n++;
  }
  return n;
}

/** Meta de la semana: los últimos DIAS_COMPLETADOS días (lo mismo que mira el resumen de la semana), para que el lunes de la
 *  reunión muestre completa la semana que acaba de pasar. */
export const metaSemana = (elementos: ElementoPortafolio[], proj: ProjItem[], hoy: Date) =>
  metaPeriodo(elementos, proj, masDias(hoy, -DIAS_COMPLETADOS), hoy, hoy);

// ── Resumen de la semana ────────────────────────────────────────────────

export interface AvancePrioridad {
  /** Avance real hoy (0–100): promedio del «Avance real» del Status Card de sus proyectos. */
  pct: number;
  /** El mismo avance hace DIAS_COMPLETADOS días (lo cerrado desde entonces se cuenta como abierto). */
  antes: number;
}

/** Avance real de la prioridad: el promedio del «Avance real» (calcProgress, el del Status Card) de sus proyectos, y cuánto
 *  era hace una semana. Para «antes», lo que se cerró en los últimos 7 días vuelve a contar como abierto (sin fecha de cierre
 *  cuenta como cerrado de antes). Los PML no entran: no tienen avance por actividades. null si no hay proyectos con actividades. */
export function avancePrioridad(elementos: ElementoPortafolio[], proj: ProjItem[], hoy: Date): AvancePrioridad | null {
  const desde = inicioDelDia(masDias(hoy, -DIAS_COMPLETADOS));
  const ids = new Set(elementos.filter((e) => e.tipo === "proyecto").map((e) => e.id));
  const ahora: number[] = [];
  const previo: number[] = [];
  for (const id of ids) {
    const { units, phases, progress } = buildProjectSummary(proj.filter((it) => it.boardId === id));
    if (!progress.total) continue;
    const sinLoDeLaSemana = units.map((u) => (u.status === "Done" && u.actualEnd && u.actualEnd >= desde ? { ...u, status: "Working on it" } : u));
    ahora.push(progress.pct);
    previo.push(calcProgress(sinLoDeLaSemana, phases).pct);
  }
  if (!ahora.length) return null;
  const prom = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) / xs.length);
  return { pct: prom(ahora), antes: prom(previo) };
}

/** Texto breve para Gerencia General: actividades (items y subitems) cerradas en la semana (completadasSemana) y el avance real.
 *  null si no hay nada que contar (sin proyectos con actividades ni actividades cerradas). */
export function resumenSemana(completados: number, avance: AvancePrioridad | null): string | null {
  if (!avance) {
    if (!completados) return null;
    return completados === 1 ? "Esta semana se completó 1 actividad." : `Esta semana se completaron ${completados} actividades.`;
  }
  const subio = avance.pct - avance.antes;
  const cerrados = completados === 1 ? "se completó 1 actividad" : `se completaron ${completados} actividades`;
  if (completados > 0) {
    return subio > 0
      ? `Esta semana ${cerrados} y el avance subió ${subio} pts, a ${avance.pct} %.`
      : `Esta semana ${cerrados}; el avance va en ${avance.pct} %.`;
  }
  return subio > 0
    ? `Esta semana no se cerraron actividades, pero el avance subió ${subio} pts, a ${avance.pct} %.`
    : `Esta semana no se cerraron actividades; el avance se mantiene en ${avance.pct} %.`;
}
