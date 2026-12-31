// src/lib/prioridades.ts
// /prioridades (reunión de los lunes con Gerencia General): lo que se CALCULA de cada prioridad con los datos que la app ya
// carga (useData). Qué proyectos y PML tiene ligados lo decide el servidor (features/tableros/dominio/prioridades.ts); aquí
// se buscan en el portafolio y se resumen. No inventa métricas:
//  · Salud: la misma cuenta que el EVM · PMO del Control Tower filtrado a esos elementos (nota de cada Proyecto/PML promediada por
//    Clase y ponderada con los pesos del EVM; sin Iniciativas, porque esas son por PM). Sin clase no cuenta.
//  · Hitos: los items y subitems de sus proyectos con Type «Hito» y Limit Date en la próxima semana (los 7 días que siguen;
//    hasta el 2026-12-30 eran 4 semanas), los atrasados (regla de la app: Limit Date vencida sin Done) y lo cerrado en los
//    últimos 7 días.
//  · Avance vs Plan: el «Avance vs Plan» del Status Card (avance real / avance planificado), promediado entre proyectos. Desde el
//    2026-12-30 la página ya no muestra el SPI (pedido del usuario), solo real / plan; el SPI se sigue calculando para el color.
//  · Metas (año, trimestre y Beneficio $): KPIs de negocio de cada prioridad (2026-12-29). Su fuente aún no existe: por ahora son
//    datos FIJOS de METAS_KPI_PROVISIONALES (Aduana, FI BackOffice y Air & Sea 2027); las demás quedan «por definir».
//  · Resumen de la semana (2026-12-30, pedido del usuario): solo números, de los últimos 7 días: actividades e hitos cerrados a
//    tiempo, riesgos vencidos y riesgos cerrados a tiempo (cerradosEnTiempoSemana y riesgosSemana). Hasta ese día era un texto
//    («Esta semana se completaron N actividades…») y estos números iban en la «Meta de la semana», que ahora es Beneficio $.
// Solo cuentan los PROYECTOS de Clase A (2026-12-30, pedido del usuario): los de Clase B/C, los sin clase y los PML quedan fuera.
// Módulo PURO. Recibe el `data` SIN lo que está en On Hold (ver aplicarOnHold).

import { classifyDev } from "@/lib/devTimeline";
import { sinLetraDeFase } from "@/lib/dashboard";
import { healthStatusFromIndex, weightedEvm } from "@/lib/health";
import type { BoardHealthData } from "@/lib/proj";
import { buildProjectSummary, calcPlannedProgress } from "@/lib/projSummary";
import { partesEvmPortafolio, type ElementoPortafolio, type TipoPortafolio } from "@/lib/portafolio";
import { mitigacionVencida, type RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";
import type { ProjItem } from "@/types";

/** Lo ligado a una prioridad (viene del servidor). */
export interface LigadosPrioridad {
  /** Id de la prioridad (el objetivo del tablero Estrategia); solo hace falta para la excepción de pruebas. */
  id?: string;
  proyectos: string[];
  pml: string[];
}

/** Excepción (2026-12-30, pedido del usuario, «solo para nuestras pruebas»): la prioridad «PMO APP» (Estrategia Test, con PM-2710)
 *  se muestra siempre y en ella cuenta TODO lo ligado, sin importar la Clase. Se reconoce por su id para que un cambio de nombre
 *  no la deje fuera. */
export const PRIORIDADES_DE_PRUEBA: ReadonlySet<string> = new Set(["39a25fd1-6f1f-4a59-87ed-e00e49b80653"]);
const esDePrueba = (p: LigadosPrioridad) => !!p.id && PRIORIDADES_DE_PRUEBA.has(p.id);

/** Lo que cuenta en Prioridades C807 (2026-12-30, pedido del usuario): solo los Proyectos de Clase A. */
export const cuentaEnPrioridad = (e: Pick<ElementoPortafolio, "tipo" | "clase">): boolean => e.tipo === "proyecto" && e.clase === "A";

/** Los Proyectos del portafolio ligados a la prioridad que cuentan (cuentaEnPrioridad: solo Clase A), y los códigos que no
 *  están en los datos (On Hold, o un proyecto que la app aún no mide). Proyectos por su código (PM-011), PML por su id; un ligado
 *  que está pero no es Proyecto Clase A no es faltante: queda fuera a propósito. */
export function elementosDePrioridad(
  p: LigadosPrioridad, elementos: ElementoPortafolio[],
): { elementos: ElementoPortafolio[]; faltantes: { tipo: TipoPortafolio; id: string }[] } {
  const codigos = new Set(p.proyectos.map((c) => c.toUpperCase()));
  const pml = new Set(p.pml);
  const ligados = elementos.filter((e) => (e.tipo === "proyecto" ? codigos.has(e.codigo.toUpperCase()) : pml.has(e.id)));
  const vistos = new Set(ligados.map((e) => (e.tipo === "proyecto" ? e.codigo.toUpperCase() : e.id)));
  return {
    elementos: esDePrueba(p) ? ligados : ligados.filter(cuentaEnPrioridad),
    faltantes: [
      ...p.proyectos.filter((c) => !vistos.has(c.toUpperCase())).map((id) => ({ tipo: "proyecto" as const, id })),
      ...p.pml.filter((id) => !vistos.has(id)).map((id) => ({ tipo: "pml" as const, id })),
    ],
  };
}

/** El número de una prioridad (2026-12-31, pedido del usuario): el código de su proyecto sin «PM-» (PM-2701 → «2701»). Hoy cada
 *  prioridad tiene un solo proyecto que cuenta; con varios, se juntan con « / ». null sin proyectos. Se le pasan los proyectos que
 *  cuentan (elementosDePrioridad), así la de pruebas (PMO APP) también lleva el suyo. */
export function numeroPrioridad(proyectos: Pick<ElementoPortafolio, "tipo" | "codigo">[]): string | null {
  const numeros = [...new Set(proyectos.filter((e) => e.tipo === "proyecto" && e.codigo).map((e) => e.codigo.trim().replace(/^PM-/i, "")))];
  return numeros.length ? numeros.join(" / ") : null;
}

/** Las prioridades de menor a mayor por su número (2026-12-31, pedido del usuario); las que no tienen, al final, en su orden. */
export function ordenarPorNumero<P>(prioridades: P[], numeroDe: (p: P) => string | null): P[] {
  const valor = (p: P) => { const n = parseInt(numeroDe(p) ?? "", 10); return Number.isFinite(n) ? n : Infinity; };
  return prioridades.map((p, i) => ({ p, i, v: valor(p) })).sort((a, b) => a.v - b.v || a.i - b.i).map((x) => x.p);
}

/** «2701 - Simplificar Backoffice»: el texto con el número delante (sin número, tal cual). */
export const conNumero = (texto: string, numero: string | null): string => (numero ? `${numero} - ${texto}` : texto);

/** Las prioridades que se muestran (2026-12-30, pedido del usuario): solo las que tienen al menos un proyecto Clase A ligado. Las
 *  que solo tienen proyectos B/C, sin clasificar, PML o nada no salen ni en /prioridades ni en la vista pública. Excepción: las
 *  de PRIORIDADES_DE_PRUEBA salen siempre. */
export function prioridadesConClaseA<P extends LigadosPrioridad>(prioridades: P[], elementos: ElementoPortafolio[]): P[] {
  return prioridades.filter((p) => esDePrueba(p) || elementosDePrioridad(p, elementos).elementos.length > 0);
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
   *  (100 DUCAs) y el % que se muestra es el avance, actual ÷ meta. «numero» (2026-12-31, NPS cliente de Air & Sea): un valor que
   *  se muestra tal cual, sin %; la barra es actual ÷ meta. «monto» (2026-12-31, Beneficio $ de Air & Sea): un monto en dólares
   *  (en `meta`) que se muestra grande, con el indicador en pequeño debajo (CM1); sin barra. */
  medida: "porcentaje" | "cantidad" | "numero" | "monto";
  unidad?: string;
  /** La meta y cómo se escribe («≥ 50 %», «100 DUCAs»). meta null = el KPI ya se conoce pero su meta todavía no (metaTexto
   *  «por definir»): la tarjeta muestra el actual y la barra queda vacía. */
  meta: number | null;
  metaTexto: string;
  /** Valor actual; null = sin dato todavía. */
  actual: number | null;
}

/** El % de la tarjeta: el valor actual si la meta es un porcentaje; el avance (actual ÷ meta) si es una cantidad o un número. */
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
  /** Segunda meta anual (2026-12-29, Air & Sea): una tarjeta más, junto a la anual. */
  anual2?: MetaKpi | null;
  /** Por trimestre (1–4). */
  trimestres: Partial<Record<number, MetaKpi>>;
  /** Beneficio $ de la prioridad (2026-12-30, pedido del usuario: tarjeta en todas, donde iba la «Meta de la semana»). Dato fijo
   *  como las demás metas; sin él la tarjeta dice «Por definir». Hoy Air & Sea y Aduana (2026-12-31, medida «monto»). */
  beneficio?: MetaKpi | null;
}

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** PROVISIONAL (2026-12-29, pedido del usuario): las metas se calcularán como KPIs cuando exista su fuente de datos. Mientras,
 *  datos fijos por prioridad (su «Nombre corto», sin tildes ni mayúsculas) y año. Aduana, FI BackOffice, Air & Sea, Cuentas
 *  regionales y CEDI Sur 2027. */
export const METAS_KPI_PROVISIONALES: Record<string, Record<number, MetasKpi>> = {
  aduana: {
    2027: {
      // 2026-12-31 (usuario): la meta anual sube de 50 % a 65 %.
      anual: { indicador: "% DUCAs sin intervención humana", medida: "porcentaje", meta: 0.65, metaTexto: "≥ 65 %", actual: 0 },
      // 2026-12-29 (usuario): la meta del Q1 es una CANTIDAD, 100 DUCAs; el % es cuánto se lleva de esas 100.
      trimestres: {
        1: { indicador: "DUCAs sin intervención humana", medida: "cantidad", unidad: "DUCAs", meta: 100, metaTexto: "100 DUCAs", actual: 0 },
      },
      // 2026-12-31 (usuario): Beneficio $ 52,790 (sin indicador debajo).
      beneficio: { indicador: "", medida: "monto", meta: 52790, metaTexto: "$52,790", actual: null },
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
  // 2026-12-29 (usuario): DOS metas anuales (sin la de la semana): liberación naviera a tiempo y recompra en el 10 % de los Files.
  // 2026-12-31 (usuario): liberación naviera con meta 90 %; el Q1 pasa a «NPS cliente», un número (no %), actual 0 y meta 75.
  "air & sea": {
    2027: {
      anual: { indicador: "% de liberación naviera a tiempo", medida: "porcentaje", meta: 0.9, metaTexto: "90 %", actual: 0 },
      anual2: { indicador: "% de Files con recompra", medida: "porcentaje", meta: 0.1, metaTexto: "10 %", actual: 0 },
      trimestres: {
        1: { indicador: "NPS cliente", medida: "numero", meta: 75, metaTexto: "75", actual: 0 },
      },
      // 2026-12-31 (usuario): Beneficio $ 2,178,521.11, «CM1» en pequeño.
      beneficio: { indicador: "CM1", medida: "monto", meta: 2178521.11, metaTexto: "$2,178,521.11", actual: null },
    },
  },
  // 2026-12-31 (usuario, 2704): DOS metas anuales, 30 cuentas regionales e incremento del CM1 del 15 %; Q1 5 citas con clientes
  // regionales. Todas con actual 0. Beneficio $ sin definir. Las cuentas y las citas son NÚMEROS (sin %, sin «0 de 30»).
  "cuentas regionales": {
    2027: {
      anual: { indicador: "Cantidad de cuentas regionales", medida: "numero", meta: 30, metaTexto: "30", actual: 0 },
      anual2: { indicador: "Incremento CM1", medida: "porcentaje", meta: 0.15, metaTexto: "15 %", actual: 0 },
      trimestres: {
        1: { indicador: "Citas con clientes regionales", medida: "numero", meta: 5, metaTexto: "5", actual: 0 },
      },
    },
  },
  // 2026-12-31 (usuario, 2706; nombre corto «CediSur»): migración a Volt, 37 clientes en el año y 3 en el Q1, actual 0. Son
  // NÚMEROS como en Cuentas regionales. Beneficio $ sin definir.
  cedisur: {
    2027: {
      anual: { indicador: "Migración a Volt (clientes)", medida: "numero", meta: 37, metaTexto: "37", actual: 0 },
      trimestres: {
        1: { indicador: "Migración a Volt (clientes)", medida: "numero", meta: 3, metaTexto: "3", actual: 0 },
      },
    },
  },
};

/** Las metas KPI de una prioridad (por su nombre corto) en el año del tablero; null = todavía no tiene. */
export function metasKpiDe(corto: string, anio: number): MetasKpi | null {
  return METAS_KPI_PROVISIONALES[sinTildes(corto)]?.[anio] ?? null;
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

/** Los riesgos de los proyectos que cuentan en la prioridad (por su código; ver elementosDePrioridad). */
export function riesgosDeLigados<R extends Pick<RiesgoPrioridad, "proyecto">>(riesgos: R[], ligados: Pick<ElementoPortafolio, "tipo" | "codigo">[]): R[] {
  const codigos = new Set(ligados.filter((e) => e.tipo === "proyecto").map((e) => e.codigo.toUpperCase()));
  return riesgos.filter((r) => codigos.has(r.proyecto.toUpperCase()));
}

/** La tarjeta «Resumen de la semana»: solo números (2026-12-30, pedido del usuario; ese día fueron primero la «Meta de la semana»). */
export interface ResumenSemana {
  /** Actividades e hitos cerrados a tiempo en la semana (cerradosEnTiempoSemana). */
  cerradosEnTiempo: number;
  /** null mientras cargan los riesgos. */
  riesgos: RiesgosSemana | null;
}

