// src/lib/prioridades.ts
// /prioridades (reunión de los lunes con Gerencia General): lo que se CALCULA de cada prioridad con los datos que la app ya
// carga (useData). Qué proyectos y PML tiene ligados lo decide el servidor (features/tableros/dominio/prioridades.ts); aquí
// se buscan en el portafolio y se resumen. No inventa métricas:
//  · Salud: la misma cuenta que el EVM · PMO del Control Tower filtrado a esos elementos (nota de cada Proyecto/PML promediada por
//    Clase y ponderada con los pesos del EVM; sin Iniciativas, porque esas son por PM). Sin clase no cuenta.
//  · Hitos: los entregables (items) de sus proyectos y la fase en curso de sus PML con Limit Date en las próximas
//    `dias` semanas, los atrasados (regla de la app: Limit Date vencida sin Done) y lo cerrado en los últimos 7 días.
// Módulo PURO. Recibe el `data` SIN lo que está en On Hold (ver aplicarOnHold).

import { classifyDev } from "@/lib/devTimeline";
import { sinLetraDeFase } from "@/lib/dashboard";
import { weightedEvm } from "@/lib/health";
import { partesEvmPortafolio, type ElementoPortafolio, type TipoPortafolio } from "@/lib/portafolio";
import type { ProjItem, ReqItem } from "@/types";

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
  tipo: TipoPortafolio;
  id: string;
  /** Código del proyecto (PM-011) o id del PML. */
  codigo: string;
  /** Nombre del proyecto o PML. */
  elemento: string;
  nombre: string;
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

/** Los hitos de la prioridad: atrasados primero (del más viejo al más nuevo) y luego todo por fecha. */
export function hitosPrioridad(
  elementos: ElementoPortafolio[], proj: ProjItem[], req: ReqItem[], hoy: Date, dias = DIAS_HITOS,
): HitoPrioridad[] {
  const desde = inicioDelDia(masDias(hoy, -DIAS_COMPLETADOS));
  const hasta = finDelDia(masDias(hoy, dias));
  const hoyFin = finDelDia(hoy);
  const out: HitoPrioridad[] = [];

  const proyectos = new Map(elementos.filter((e) => e.tipo === "proyecto").map((e) => [e.id, e]));
  for (const it of proj) {
    const e = proyectos.get(it.boardId);
    if (!e) continue;
    const base = {
      tipo: "proyecto" as const, id: it.id, codigo: e.codigo, elemento: e.nombre || e.codigo, nombre: it.name,
      fase: sinLetraDeFase(it.grupo), fecha: it.deadline, nuevaFecha: it.newLimitDate ?? null,
      responsable: it.responsible || it.resp || "",
    };
    if (it.status === "Done") {
      if (it.endDate && it.endDate >= desde && it.endDate <= hoyFin) out.push({ ...base, fin: it.endDate, estado: "Completado" });
      continue;
    }
    const estado = estadoAbierto(it.status, it.estado, it.deadline);
    const vigente = base.nuevaFecha ?? it.deadline;
    if (estado === "Atrasado" || (vigente !== null && vigente <= hasta)) out.push({ ...base, fin: null, estado });
  }

  const pmls = new Map(elementos.filter((e) => e.tipo === "pml").map((e) => [e.id, e]));
  for (const r of req) {
    const e = pmls.get(r.id);
    if (!e) continue;
    const estado = estadoAbierto(r.status, r.estado, r.deadline);
    if (estado !== "Atrasado" && (r.deadline === null || r.deadline > hasta)) continue;
    out.push({
      tipo: "pml", id: r.id, codigo: e.codigo, elemento: e.nombre, nombre: `Fase ${r.grupo}`, fase: r.grupo,
      fecha: r.deadline, nuevaFecha: null, fin: null, responsable: r.resp || r.pm || "", estado,
    });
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
