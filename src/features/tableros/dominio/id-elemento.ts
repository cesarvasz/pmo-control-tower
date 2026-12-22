// «ID» de los elementos de un tablero de proyecto (pedido 2026-12-03): cada entregable, actividad e hito
// tiene un número propio del tablero, con el código del proyecto delante y 3 dígitos («PM-003-027»). Es el
// ID que se ve en /tableros y que la Reunión Diaria muestra junto al entregable atascado (no es el id de Monday).
//
// Es una columna «ID automático» (autonumero) con el rol `id_elemento`, una por nivel (items y subelementos)
// y con UN SOLO contador para los dos niveles: un hito y un entregable nunca comparten número. La app la
// crea y la llena sola (la sincronización con Monday no la toca porque no viene de Monday):
//   · lo que ya existe se numera en el orden del tablero (fase → entregable → sus hitos);
//   · lo nuevo (de Monday o creado en la app) recibe el siguiente número; un número nunca se reutiliza.
// Lógica PURA; la escritura está en datos/ids-elemento.ts.

import { formatoAutonumero, type ConfigAutonumero } from "./tipos-columna/autonumero";
import type { Nivel } from "./tablero";

export const ROL_ID_ELEMENTO = "id_elemento";
export const TITULO_ID_ELEMENTO = "ID";
export const DIGITOS_ID_ELEMENTO = 3;

/** Prefijo del ID en un tablero de proyecto: su código + guion («PM-003-»). Sin código en la columna, lo
 *  toma del inicio del nombre («PM-022 Legacy…»). null = el tablero no tiene código (no se numera). */
export function prefijoIdProyecto(codigo: string | null, nombre: string): string | null {
  const c = (codigo ?? "").trim() || nombre.match(/^\s*(PM-\d{2,4})\b/i)?.[1]?.toUpperCase() || "";
  return c ? `${c}-` : null;
}

export interface ColumnaParaId { id: string; nivel: Nivel; tipo: string; rol: string | null; config: unknown; orden: number; archivada: boolean }
export interface GrupoParaId { id: string; orden: number }
export interface ElementoParaId { id: string; grupoId: string | null; parentId: string | null; orden: number; valores: Record<string, unknown>; archivado: boolean }

export interface ColumnaIdNueva { id: string; nivel: Nivel; titulo: string; tipo: "autonumero"; rol: string; config: ConfigAutonumero; orden: number }

export interface PlanIds {
  /** Columnas «ID» que faltan (item y/o sub). */
  columnasNuevas: ColumnaIdNueva[];
  /** elemento → { columna, valor } para los que aún no tienen ID. */
  valores: Map<string, { columnaId: string; valor: string }>;
}

/** Qué falta para que todo elemento vivo del tablero tenga su ID. Los archivados no se numeran (si vuelven,
 *  reciben el siguiente número). `nuevoId` da el id de una columna nueva. */
export function planIdsElementos(o: {
  prefijo: string;
  columnas: ColumnaParaId[];
  grupos: GrupoParaId[];
  elementos: ElementoParaId[];
  nuevoId: () => string;
}): PlanIds {
  const config: ConfigAutonumero = { prefijo: o.prefijo, digitos: DIGITOS_ID_ELEMENTO };
  const columnasNuevas: ColumnaIdNueva[] = [];
  const colDe = {} as Record<Nivel, string>;
  for (const nivel of ["item", "sub"] as const) {
    const existente = o.columnas.find((c) => c.nivel === nivel && c.rol === ROL_ID_ELEMENTO && !c.archivada);
    if (existente) { colDe[nivel] = existente.id; continue; }
    // Primera columna del nivel (a la izquierda de las demás).
    const minOrden = Math.min(0, ...o.columnas.filter((c) => c.nivel === nivel).map((c) => c.orden));
    const nueva: ColumnaIdNueva = { id: o.nuevoId(), nivel, titulo: TITULO_ID_ELEMENTO, tipo: "autonumero", rol: ROL_ID_ELEMENTO, config, orden: minOrden - 1 };
    columnasNuevas.push(nueva);
    colDe[nivel] = nueva.id;
  }

  // Un solo contador: el mayor número ya usado en cualquiera de las dos columnas (también en archivados).
  const cols = new Set([colDe.item, colDe.sub]);
  let max = 0;
  for (const e of o.elementos) {
    for (const c of cols) {
      const v = e.valores[c];
      const n = typeof v === "string" ? Number(v.match(/(\d+)\s*$/)?.[1] ?? NaN) : NaN;
      if (Number.isFinite(n) && n > max) max = n;
    }
  }

  // Orden del tablero: grupo → entregable → sus hitos.
  const ordenGrupo = new Map(o.grupos.map((g) => [g.id, g.orden]));
  const vivos = o.elementos.filter((e) => !e.archivado);
  const porOrden = (a: ElementoParaId, b: ElementoParaId) => a.orden - b.orden || a.id.localeCompare(b.id);
  const items = vivos.filter((e) => !e.parentId)
    .sort((a, b) => (ordenGrupo.get(a.grupoId ?? "") ?? Infinity) - (ordenGrupo.get(b.grupoId ?? "") ?? Infinity) || porOrden(a, b));
  const subsDe = new Map<string, ElementoParaId[]>();
  for (const s of vivos.filter((e) => e.parentId)) subsDe.set(s.parentId!, [...(subsDe.get(s.parentId!) ?? []), s]);
  const enOrden: ElementoParaId[] = [];
  for (const it of items) enOrden.push(it, ...(subsDe.get(it.id) ?? []).sort(porOrden));
  // Subelementos cuyo padre no está vivo: al final (no deberían existir).
  const yaVistos = new Set(enOrden.map((e) => e.id));
  enOrden.push(...vivos.filter((e) => !yaVistos.has(e.id)).sort(porOrden));

  const valores = new Map<string, { columnaId: string; valor: string }>();
  for (const e of enOrden) {
    const columnaId = e.parentId ? colDe.sub : colDe.item;
    const actual = e.valores[columnaId];
    if (typeof actual === "string" && actual.trim()) continue;
    valores.set(e.id, { columnaId, valor: formatoAutonumero(config, ++max) });
  }
  return { columnasNuevas, valores };
}

/** ¿Falta algo? */
export const planIdsVacio = (p: PlanIds): boolean => p.columnasNuevas.length === 0 && p.valores.size === 0;
