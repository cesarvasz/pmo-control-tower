// src/lib/prioridades.ts
// /prioridades (reunión de los lunes con Gerencia General): lo que se CALCULA de cada prioridad con los datos que la app ya
// carga (useData). Qué proyectos y PML tiene ligados lo decide el servidor (features/tableros/dominio/prioridades.ts); aquí
// se buscan en el portafolio y se resumen. No inventa métricas:
//  · Salud: la misma cuenta que el EVM · PMO del Control Tower filtrado a esos elementos (nota de cada Proyecto/PML promediada por
//    Clase y ponderada con los pesos del EVM; sin Iniciativas, porque esas son por PM). Sin clase no cuenta.
//  · Hitos: los items y subitems de sus proyectos con Type «Hito» y Limit Date en la próxima semana (los 7 días que siguen;
//    hasta el 2026-12-30 eran 4 semanas), los atrasados (regla de la app: Limit Date vencida sin Done) y lo cerrado en los
//    últimos 7 días.
//  · Avance vs Plan: el «Avance vs Plan» del Status Card (avance real / avance planificado y su SPI), promediado entre proyectos.
//  · Metas (año y trimestre): KPIs de negocio de cada prioridad (2026-12-29). Su fuente aún no existe: por ahora son datos
//    FIJOS de METAS_KPI_PROVISIONALES (Aduana, FI BackOffice y Air & Sea 2027); las demás quedan «por definir».
//  · Meta de la semana (2026-12-30, pedido del usuario): solo números, de los últimos 7 días: actividades e hitos cerrados a
//    tiempo, riesgos vencidos y riesgos cerrados a tiempo (cerradosEnTiempoSemana y riesgosSemana).
//  · Resumen de la semana: las actividades (items y subitems) cerradas en esos 7 días y el «Avance real» del Status Card de sus proyectos.
// Módulo PURO. Recibe el `data` SIN lo que está en On Hold (ver aplicarOnHold).

import { classifyDev } from "@/lib/devTimeline";
import { sinLetraDeFase } from "@/lib/dashboard";
import { healthStatusFromIndex, weightedEvm } from "@/lib/health";
import type { BoardHealthData } from "@/lib/proj";
import { buildProjectSummary, calcPlannedProgress, calcProgress } from "@/lib/projSummary";
import { partesEvmPortafolio, type ElementoPortafolio, type TipoPortafolio } from "@/lib/portafolio";
import { mitigacionVencida, type RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";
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

/** Solo para Prioridades C807 (2026-12-29, pedido del usuario): un Proyecto sin EVM todavía (aún no vence ni se entrega nada, así que
 *  no hay SPI/CPI) pero SIN nada atrasado cuenta como 100 %, no como «Sin dato». «Sin nada atrasado» = Scope 100 %, SPI no menor a
 *  100 % Y ningún item ni subitem de ese proyecto atrasado (regla de la app): el EVM solo ve atrasos de items con Limit Date, y un
 *  proyecto con las fechas en los subitems (Road) los tiene vencidos sin que el EVM lo note. En el resto de la app el EVM sigue sin
 *  dato en ese caso. Los PML no se tocan. */
export function sinAtrasosComoCien(elementos: ElementoPortafolio[], salud: Map<string, BoardHealthData>, proj: ProjItem[]): ElementoPortafolio[] {
  // Atrasado = la regla de la app: no Done y vencido CON Limit Date (sin fecha, `estado` dice ATRASADO por defecto: no cuenta) o Stuck.
  const atrasado = (x: { status: string; estado: string; deadline: Date | null }) =>
    x.status !== "Done" && ((x.estado === "ATRASADO" && x.deadline !== null) || x.status.trim().toLowerCase() === "stuck");
  const conAtraso = new Set(proj.filter((it) => atrasado(it) || it.subitems.some(atrasado)).map((it) => it.boardId));
  return elementos.map((e) => {
    if (e.tipo !== "proyecto" || e.healthIndex !== null || conAtraso.has(e.id)) return e;
    const h = salud.get(e.id);
    if (!h || h.scope !== 100 || (h.spi !== null && h.spi < 1)) return e;
    return { ...e, healthIndex: 1, salud: healthStatusFromIndex(1) };
  });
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

/** Días naturales hacia adelante que mira el bloque de hitos: la próxima semana (2026-12-30, pedido del usuario; antes eran
 *  4 semanas = 28 días). */
export const DIAS_HITOS = 7;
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
 *  vencen en los próximos `dias` días (la próxima semana), los atrasados y los cerrados en los últimos 7 días. Atrasados
 *  primero (del más viejo al más nuevo) y luego todo por fecha. Los PML no entran: no tienen Type. */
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

// ── Avance vs Plan (el del Status Card) ─────────────────────────────────

export interface AvanceVsPlan {
  /** Avance real (calcProgress) y planificado a hoy (calcPlannedProgress), en % enteros: promedio de los proyectos ligados. */
  real: number;
  plan: number;
  /** real ÷ plan (con los promedios sin redondear); null si a la fecha no tocaba avanzar nada. Con un proyecto es el SPI de su Status Card. */
  spi: number | null;
}

/** Avance vs Plan de la prioridad: el de cada proyecto ligado (los que tienen actividades) como en su Status Card, promediado.
 *  null si ningún proyecto tiene actividades. Los PML no entran. */
export function avanceVsPlanPrioridad(elementos: ElementoPortafolio[], proj: ProjItem[]): AvanceVsPlan | null {
  const reales: number[] = [];
  const planes: number[] = [];
  for (const e of elementos) {
    if (e.tipo !== "proyecto") continue;
    const { units, phases, progress } = buildProjectSummary(proj.filter((it) => it.boardId === e.id));
    if (!progress.total) continue;
    reales.push(progress.pct);
    planes.push(calcPlannedProgress(units, phases));
  }
  if (!reales.length) return null;
  const prom = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
  const real = prom(reales), plan = prom(planes);
  return { real: Math.round(real), plan: Math.round(plan), spi: plan > 0 ? real / plan : null };
}

// ── Metas: KPIs de la prioridad ─────────────────────────────────────────

export interface MetaKpi {
  /** Qué se mide («% DUCAs sin intervención humana»). */
  indicador: string;
  /** «porcentaje»: la meta y el actual son 0–1 y el % que se muestra es el actual. «cantidad»: son cantidades de `unidad`
   *  (100 DUCAs) y el % que se muestra es el avance, actual ÷ meta. */
  medida: "porcentaje" | "cantidad";
  unidad?: string;
  /** La meta y cómo se escribe («≥ 50 %», «100 DUCAs»). meta null = el KPI ya se conoce pero su meta todavía no (metaTexto
   *  «por definir»): la tarjeta muestra el actual y la barra queda vacía. */
  meta: number | null;
  metaTexto: string;
  /** Valor actual; null = sin dato todavía. */
  actual: number | null;
}

/** El % de la tarjeta: el valor actual si la meta es un porcentaje; el avance (actual ÷ meta) si es una cantidad. */
export function pctDeMeta(m: MetaKpi): number | null {
  if (m.actual === null) return null;
  if (m.medida === "porcentaje") return m.actual;
  return m.meta !== null && m.meta > 0 ? m.actual / m.meta : null;
}

/** Cuánto de la meta se lleva (0–1, tope 1): la barra de la tarjeta. */
export function avanceDeMeta(m: MetaKpi): number {
  return m.actual === null || m.meta === null || m.meta <= 0 ? 0 : Math.min(1, Math.max(0, m.actual / m.meta));
}

export interface MetasKpi {
  anual: MetaKpi | null;
  /** Segunda meta anual (2026-12-29, Air & Sea): ocupa el lugar de la tarjeta «Meta de la semana», que entonces no se muestra. */
  anual2?: MetaKpi | null;
  /** Por trimestre (1–4). */
  trimestres: Partial<Record<number, MetaKpi>>;
}

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** PROVISIONAL (2026-12-29, pedido del usuario): las metas se calcularán como KPIs cuando exista su fuente de datos. Mientras,
 *  datos fijos por prioridad (su «Nombre corto», sin tildes ni mayúsculas) y año. Aduana, FI BackOffice y Air & Sea 2027. */
export const METAS_KPI_PROVISIONALES: Record<string, Record<number, MetasKpi>> = {
  aduana: {
    2027: {
      anual: { indicador: "% DUCAs sin intervención humana", medida: "porcentaje", meta: 0.5, metaTexto: "≥ 50 %", actual: 0 },
      // 2026-12-29 (usuario): la meta del Q1 es una CANTIDAD, 100 DUCAs; el % es cuánto se lleva de esas 100.
      trimestres: {
        1: { indicador: "DUCAs sin intervención humana", medida: "cantidad", unidad: "DUCAs", meta: 100, metaTexto: "100 DUCAs", actual: 0 },
      },
    },
  },
  // 2026-12-29 (usuario): anual «reducción de horas extras», actual 0 %, SIN meta todavía; Q1 40 clientes usando FactFast, actual 0.
  "fi backoffice": {
    2027: {
      anual: { indicador: "% de reducción de horas extras", medida: "porcentaje", meta: null, metaTexto: "por definir", actual: 0 },
      trimestres: {
        1: { indicador: "Clientes utilizando FactFast", medida: "cantidad", unidad: "clientes", meta: 40, metaTexto: "40 clientes", actual: 0 },
      },
    },
  },
  // 2026-12-29 (usuario): DOS metas anuales (sin la de la semana): liberación naviera a tiempo (sin número todavía) y recompra en
  // el 10 % de los Files; Q1 33 % de satisfacción del cliente. Todas con actual 0 %.
  "air & sea": {
    2027: {
      anual: { indicador: "% de liberación naviera a tiempo", medida: "porcentaje", meta: null, metaTexto: "por definir", actual: 0 },
      anual2: { indicador: "% de Files con recompra", medida: "porcentaje", meta: 0.1, metaTexto: "10 %", actual: 0 },
      trimestres: {
        1: { indicador: "% de satisfacción del cliente", medida: "porcentaje", meta: 0.33, metaTexto: "33 %", actual: 0 },
      },
    },
  },
};

/** Las metas KPI de una prioridad (por su nombre corto) en el año del tablero; null = todavía no tiene. */
export function metasKpiDe(corto: string, anio: number): MetasKpi | null {
  return METAS_KPI_PROVISIONALES[sinTildes(corto)]?.[anio] ?? null;
}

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

// ── Meta de la semana ───────────────────────────────────────────────────

/** Actividades e hitos (items y subitems, sin importar su Type) cerrados A TIEMPO en los últimos DIAS_COMPLETADOS días: Done
 *  con su fecha de cierre (End Date del item, Actual End del subitem) en ese rango y a más tardar en su Limit Date. Es la regla
 *  de «entrega a tiempo» de toda la app (calcProjEntrega): una New Limit Date no corre la fecha, y sin Limit Date no se sabe. */
export function cerradosEnTiempoSemana(elementos: ElementoPortafolio[], proj: ProjItem[], hoy: Date): number {
  const ids = new Set(elementos.filter((e) => e.tipo === "proyecto").map((e) => e.id));
  const desde = inicioDelDia(masDias(hoy, -DIAS_COMPLETADOS));
  const hasta = finDelDia(hoy);
  const aTiempo = (x: { entrega: "on-time" | "late" | null }, fin: Date | null) =>
    x.entrega === "on-time" && fin !== null && fin >= desde && fin <= hasta;
  let n = 0;
  for (const it of proj) {
    if (!ids.has(it.boardId)) continue;
    if (aTiempo(it, it.endDate)) n++;
    for (const sub of it.subitems) if (aTiempo(sub, sub.actualEnd)) n++;
  }
  return n;
}

/** AAAA-MM-DD menos `n` días (sin pasar por la zona horaria). */
const isoMenosDias = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
};

export interface RiesgosSemana {
  /** Abiertos con la mitigación vencida HOY (pasó la fecha planificada y no hay fecha real), aunque hayan vencido antes. */
  vencidos: number;
  /** Mitigados o Cerrados con su fecha real en los últimos DIAS_COMPLETADOS días, a más tardar en la fecha planificada. */
  cerradosEnTiempo: number;
}

/** Los riesgos de la meta de la semana. Vencidos = mitigacionVencida (la regla del PMIS). Cerrado a tiempo = Mitigado o Cerrado
 *  con fecha real en la semana y no después de la planificada (sin fecha planificada no hay con qué llegar tarde); sin fecha
 *  real no se sabe cuándo se cerró y no cuenta. Materializado no es un cierre a tiempo: el riesgo pasó. `hoy` en AAAA-MM-DD. */
export function riesgosSemana(riesgos: Pick<RiesgoPrioridad, "estado" | "fechaPlan" | "fechaReal">[], hoy: string): RiesgosSemana {
  const desde = isoMenosDias(hoy, DIAS_COMPLETADOS);
  let vencidos = 0;
  let cerradosEnTiempo = 0;
  for (const r of riesgos) {
    if (mitigacionVencida(r, hoy)) vencidos++;
    else if ((r.estado === "Mitigado" || r.estado === "Cerrado") && r.fechaReal && r.fechaReal >= desde && r.fechaReal <= hoy
      && (!r.fechaPlan || r.fechaReal <= r.fechaPlan)) cerradosEnTiempo++;
  }
  return { vencidos, cerradosEnTiempo };
}

/** La tarjeta «Meta de la semana»: solo números (2026-12-30, pedido del usuario). */
export interface MetaSemana {
  /** Actividades e hitos cerrados a tiempo en la semana (cerradosEnTiempoSemana). */
  cerradosEnTiempo: number;
  /** null mientras cargan los riesgos. */
  riesgos: RiesgosSemana | null;
}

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
