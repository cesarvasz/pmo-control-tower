// Cumplimiento y Calidad POR ITEM de los proyectos de la app con plantilla nueva (reglas del usuario, 2026-12-11). Lógica PURA.
//
// Unidad: cada item y cada subitem (todos cuentan) de un proyecto marcado con `medicion` (ver types: MedicionInfo). Un proyecto traído de
// Monday no la trae y se sigue midiendo como siempre.
//
//   · Cumplimiento: el item es TARDE si su Done Date es mayor que su Limit Date y no hay New Limit Date; si hay New Limit Date (aprobada
//     por el Sponsor), es tarde solo si el Done Date es mayor que ESA fecha.
//   · Calidad: 0 si el Done Date es mayor que el Limit Date (la New Limit Date ya no se mira); si no, 100.
//   · A quién le cuenta un ATRASO (Cumplimiento tarde o Calidad 0): al ROL responsable del atraso (PM, CKU o Sponsor; lo elige el PM y, con
//     New Limit Date, lo aprueba el Sponsor). Respuestas del usuario: le cuenta al rol elegido; sin New Limit Date el PM elige sin aprobación.
//   · Propuestas mías, confirmadas por el usuario: un atraso SIN rol elegido le cuenta al PM; uno cargado al Sponsor no le cuenta a nadie (el
//     Sponsor no tiene nota propia); tampoco uno cargado a «Desarrollador» (otro desarrollo lo afectó; decisión del usuario 2026-12-17);
//     un item vencido que aún no tiene Done Date no cuenta todavía (sin veredicto no suma ni resta).
//   · Propuesta mía (igual que ya funcionan el PM y el CKU): lo que SALE BIEN (a tiempo / calidad 100) le suma al PM y, si el item es del CKU
//     (su Responsable por rol), también al CKU.

import type { DelayResponsible, MedicionInfo, ProjItem, ProjSubitem, RolMedicion } from "@/types";

export type VeredictoItem = { cumplimiento: "a-tiempo" | "tarde" | null; calidad: 100 | 0 | null };

/** ¿Este item pertenece a un proyecto medido por item? */
export const esMedidoPorItem = (p: Pick<ProjItem, "medicion">): boolean => p.medicion !== undefined;

/** Lo que mide la plantilla de siempre (los proyectos sin medición por item). */
export const sinMedicionPorItem = (projs: ProjItem[]): ProjItem[] => projs.filter((p) => !esMedidoPorItem(p));
/** Los proyectos que se miden por item. */
export const conMedicionPorItem = (projs: ProjItem[]): ProjItem[] => projs.filter(esMedidoPorItem);

/** El veredicto de un item o subitem por sus fechas. Sin cerrar o sin fechas → null/null. */
export function veredictoDeItem(x: { status: string; limite: Date | null; nuevaFecha: Date | null; hecho: Date | null }): VeredictoItem {
  if (x.status !== "Done" || !x.hecho || !x.limite) return { cumplimiento: null, calidad: null };
  const tope = x.nuevaFecha ?? x.limite;
  return {
    cumplimiento: x.hecho.getTime() > tope.getTime() ? "tarde" : "a-tiempo",
    calidad: x.hecho.getTime() > x.limite.getTime() ? 0 : 100,
  };
}

/**
 * El rol que carga con un atraso: el elegido (sin elegir → PM). El Sponsor no tiene nota y «Desarrollador» (otro desarrollo lo afectó; decisión
 * del usuario 2026-12-17) es externo al equipo: ninguno de los dos le cuenta a nadie (null).
 */
export function rolDelAtraso(m: Pick<MedicionInfo, "atraso">): "pm" | "cku" | null {
  const rol: RolMedicion = m.atraso ?? "pm";
  return rol === "sponsor" || rol === "desarrollador" ? null : rol;
}

/** Cómo se muestra el rol del atraso en las listas. */
export const ETIQUETA_ROL_MEDICION: Record<RolMedicion, string> = { pm: "PM", cku: "CKU", sponsor: "Sponsor", desarrollador: "Desarrollador" };

/** El responsable de un atraso en el detalle de Cumplimiento y Calidad (sin elegir, el PM; «Desarrollador» sale como «Desarrollo»). */
export function responsableDeMedicion(m: Pick<MedicionInfo, "atraso">): DelayResponsible {
  const rol: RolMedicion = m.atraso ?? "pm";
  return rol === "cku" ? "CKU" : rol === "sponsor" ? "Sponsor" : rol === "desarrollador" ? "Desarrollo" : "PM";
}

/** A quién se le carga un atraso, para mostrarlo en las listas («Sponsor» y «Desarrollador» no le cuentan a nadie). Sin atraso, null. */
export function etiquetaCargo(m: Pick<MedicionInfo, "atraso">, atrasada: boolean): string | null {
  if (!atrasada) return null;
  const rol: RolMedicion = m.atraso ?? "pm";
  return rol === "pm" || rol === "cku" ? ETIQUETA_ROL_MEDICION[rol] : `${ETIQUETA_ROL_MEDICION[rol]} (no cuenta)`;
}

export interface UnidadMedida {
  id: string;
  nombre: string;
  /** El item (o el item padre de un subitem): de él salen el proyecto, el PM y la Clase. */
  item: ProjItem;
  sub: ProjSubitem | null;
  medicion: MedicionInfo;
  cumplimiento: VeredictoItem["cumplimiento"];
  calidad: VeredictoItem["calidad"];
  limite: Date | null;
  nuevaFecha: Date | null;
  hecho: Date | null;
}

function unidad(item: ProjItem, sub: ProjSubitem | null): UnidadMedida | null {
  const x = sub ?? item;
  const medicion = x.medicion ?? item.medicion;
  if (!medicion) return null;
  const limite = x.deadline;
  const nuevaFecha = x.newLimitDate ?? null;
  const hecho = sub ? sub.actualEnd : item.endDate;
  const v = veredictoDeItem({ status: x.status, limite, nuevaFecha, hecho });
  return { id: x.id, nombre: sub ? `${item.name} › ${sub.name}` : item.name, item, sub, medicion, ...v, limite, nuevaFecha, hecho };
}

/** Todas las unidades (items y subitems) de los proyectos medidos por item, con su veredicto (también las que aún no tienen). */
export function unidadesMedidas(projs: ProjItem[]): UnidadMedida[] {
  const out: UnidadMedida[] = [];
  for (const p of conMedicionPorItem(projs)) {
    const u = unidad(p, null);
    if (u) out.push(u);
    for (const s of p.subitems) {
      const us = unidad(p, s);
      if (us) out.push(us);
    }
  }
  return out;
}

// ── Quién se mide ────────────────────────────────────────────────────────────

/** Un PM (los proyectos que se le pasan ya son los suyos) o un CKU por su nombre. */
export type QuienSeMide = { rol: "pm" } | { rol: "cku"; nombre: string };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const esCkuDe = (m: MedicionInfo, nombre: string) => m.ckus.some((k) => norm(k) === norm(nombre));

/**
 * ¿Cuenta este resultado para quien se mide? `bueno` = a tiempo / calidad 100; si no, es un atraso.
 *   · Un atraso cuenta solo para el rol que carga con él (y, si es CKU, solo para los CKU de ese proyecto).
 *   · Lo bueno cuenta para el PM siempre, y para el CKU cuando el item es suyo.
 */
export function cuentaPara(u: Pick<UnidadMedida, "medicion">, bueno: boolean, quien: QuienSeMide): boolean {
  const m = u.medicion;
  if (bueno) return quien.rol === "pm" || (m.dueno === "cku" && esCkuDe(m, quien.nombre));
  const rol = rolDelAtraso(m);
  if (rol === null || rol !== quien.rol) return false;
  return quien.rol === "pm" || esCkuDe(m, quien.nombre);
}

export interface ConteoMedido { total: number; onTime: number }

/** Cumplimiento por item de un PM o un CKU: lo a tiempo suma al total y a sus a-tiempo; un atraso suma solo al total (si le toca a él). */
export function cumplimientoMedido(projs: ProjItem[], quien: QuienSeMide): ConteoMedido {
  const out = { total: 0, onTime: 0 };
  for (const u of unidadesMedidas(projs)) {
    if (!u.cumplimiento) continue;
    const bueno = u.cumplimiento === "a-tiempo";
    if (!cuentaPara(u, bueno, quien)) continue;
    out.total++;
    if (bueno) out.onTime++;
  }
  return out;
}

/** Cumplimiento por item SIN excusas (la tarjeta principal del Control Tower): cuenta toda unidad con veredicto, sin importar el rol. */
export function cumplimientoMedidoRaw(projs: ProjItem[]): ConteoMedido {
  const out = { total: 0, onTime: 0 };
  for (const u of unidadesMedidas(projs)) {
    if (!u.cumplimiento) continue;
    out.total++;
    if (u.cumplimiento === "a-tiempo") out.onTime++;
  }
  return out;
}

/** Las notas (100/0) de Calidad por item de un PM o un CKU. */
export function notasCalidadMedidas(projs: ProjItem[], quien: QuienSeMide): number[] {
  return unidadesMedidas(projs).flatMap((u) => (u.calidad !== null && cuentaPara(u, u.calidad === 100, quien) ? [u.calidad] : []));
}

/** Las notas de Calidad por item SIN excusas (tarjeta principal del Control Tower). */
export function notasCalidadMedidasRaw(projs: ProjItem[]): number[] {
  return unidadesMedidas(projs).flatMap((u) => (u.calidad !== null ? [u.calidad] : []));
}
