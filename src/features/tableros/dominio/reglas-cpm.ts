// Reglas del CPM de un elemento (pedido 2026-12-30). Lógica PURA: el servidor las aplica al guardar (datos/operaciones.ts · escribirValor)
// y la pantalla las revisa antes (para no dejar elegir lo que se va a rechazar) y pinta en rojo lo que hoy no las cumple.
//
//   1. El CPM de un ELEMENTO con subelementos SE CALCULA (2026-12-30, segundo pedido del usuario): del primer inicio al último fin de los
//      CPM de sus subelementos (cpmCalculado). No se edita a mano: el servidor lo vuelve a escribir cada vez que cambia el de un subelemento
//      o se agrega o archiva uno (datos/cpm-calculado.ts). Si ninguno de sus subelementos tiene CPM todavía (un entregable recién creado con
//      sus pasos vacíos), el elemento conserva el suyo y se edita a mano (propuesta mía: si no, crear los pasos le borraría el CPM).
//      El CPM de un subelemento va libre: ya no tiene que quedar dentro del de su entregable (esa era la regla de la mañana del 2026-12-30;
//      con el CPM calculado el entregable siempre lo cubre).
//   2. Un HITO dura UN día: su CPM es de una sola fecha, y no se marca Hito algo cuyo CPM dura más (primero se deja en un día).
//
// Lo que ya estaba mal antes de estas reglas no se cambia solo: se marca en rojo en su celda del CPM (avisoCpm) hasta que alguien lo corrija.

import type { Columna, Elemento, Nivel } from "./tablero";
import { timeline, type Rango } from "./tipos-columna/timeline";
import { fecha } from "./tipos-columna/fecha";

type ElementoCpm = Pick<Elemento, "id" | "parentId" | "nombre" | "valores">;

/** El padre (si es un subelemento) y los subelementos (si es un elemento) de quien se revisa. */
export interface Parientes {
  padre?: ElementoCpm | null;
  subs?: ElementoCpm[];
}

const nivelDe = (e: Pick<Elemento, "parentId">): Nivel => (e.parentId ? "sub" : "item");
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const f = (iso: string) => fecha.valor.texto(iso, {});
export const textoRango = (r: Rango) => (r.desde === r.hasta ? f(r.desde) : `${f(r.desde)} → ${f(r.hasta)}`);

/** La columna del CPM (rol «plan») de un nivel. */
export const columnaPlan = (columnas: Columna[], nivel: Nivel): Columna | undefined =>
  columnas.find((c) => c.nivel === nivel && c.rol === "plan" && c.tipo === "timeline");

/** El CPM de un elemento (de la columna de su nivel), o null si no tiene. */
export function planDe(columnas: Columna[], e: Pick<Elemento, "parentId" | "valores">): Rango | null {
  const c = columnaPlan(columnas, nivelDe(e));
  return c ? timeline.valor.validar(e.valores[c.id], {}) : null;
}

/** La columna Tipo (rol «tipo_elemento», lista o status) de un nivel. */
const columnaTipo = (columnas: Columna[], nivel: Nivel): Columna | undefined =>
  columnas.find((c) => c.nivel === nivel && c.rol === "tipo_elemento" && (c.tipo === "dropdown" || c.tipo === "status"));

/** ¿Este valor de la columna Tipo es «Hito»? (sin importar mayúsculas ni tildes; la lista guarda ["1"], el status "1"). */
export function valorEsHito(c: Pick<Columna, "rol" | "tipo" | "config">, valor: unknown): boolean {
  if (c.rol !== "tipo_elemento" || (c.tipo !== "dropdown" && c.tipo !== "status")) return false;
  const lista = ((c.config ?? {}) as Record<string, unknown>)[c.tipo === "dropdown" ? "opciones" : "etiquetas"];
  const ids = (Array.isArray(valor) ? valor : [valor]).filter((x) => x !== null && x !== undefined).map(String);
  return Array.isArray(lista) && lista.some((o) => {
    const x = o as { id?: unknown; texto?: unknown };
    return ids.includes(String(x.id)) && typeof x.texto === "string" && sinTildes(x.texto) === "hito";
  });
}

/** ¿El elemento es un Hito? */
export function esHito(columnas: Columna[], e: Pick<Elemento, "parentId" | "valores">): boolean {
  const c = columnaTipo(columnas, nivelDe(e));
  return !!c && valorEsHito(c, e.valores[c.id]);
}

/** Del primer inicio al último fin de unos CPM; null si no hay ninguno. */
export function rangoQueCubre(planes: (Rango | null)[]): Rango | null {
  const con = planes.filter((p): p is Rango => !!p);
  if (!con.length) return null;
  return {
    desde: con.reduce((m, p) => (p.desde < m ? p.desde : m), con[0].desde),
    hasta: con.reduce((m, p) => (p.hasta > m ? p.hasta : m), con[0].hasta),
  };
}

const igual = (a: Rango | null, b: Rango | null) => (a?.desde ?? null) === (b?.desde ?? null) && (a?.hasta ?? null) === (b?.hasta ?? null);

/**
 * El CPM CALCULADO de un ELEMENTO con subelementos (regla 1): del primer inicio al último fin de los CPM de sus subelementos.
 * undefined = no se calcula y el elemento se edita a mano: es un subelemento, algún nivel no tiene columna de CPM, no tiene
 * subelementos o ninguno tiene CPM todavía.
 */
export function cpmCalculado(columnas: Columna[], e: Pick<Elemento, "parentId">, subs: Pick<Elemento, "parentId" | "valores">[] | undefined): Rango | undefined {
  if (e.parentId || !subs?.length || !columnaPlan(columnas, "item") || !columnaPlan(columnas, "sub")) return undefined;
  return rangoQueCubre(subs.map((s) => planDe(columnas, s))) ?? undefined;
}

/** Lo que limita el CPM de un elemento: el editor del CPM (la celda) lo usa para no dejar elegir lo que se rechazaría. */
export interface MarcoCpm {
  /** Es un Hito: su CPM es de un solo día. */
  unDia: boolean;
  /** Elemento con subelementos con CPM: el suyo se calcula de ellos (no se edita). */
  calculado: Rango | null;
}

export function marcoCpm(columnas: Columna[], e: ElementoCpm, p: Parientes): MarcoCpm {
  return { unDia: esHito(columnas, e), calculado: cpmCalculado(columnas, e, p.subs) ?? null };
}

/**
 * Por qué un CPM nuevo no se puede guardar; null = sí se puede. `nombre`: el del elemento al que se le cambia (sin él, el aviso habla de «este
 * CPM»: así lo muestra el calendario de la celda, que ya está junto al elemento).
 */
export function fueraDelMarco(nuevo: Rango | null, m: MarcoCpm, nombre?: string): string | null {
  const suCpm = nombre ? `El CPM de «${nombre}»` : "Este CPM";
  if (m.calculado) return `${suCpm} se calcula de sus subelementos (${textoRango(m.calculado)}): cambia el CPM de ellos.`;
  if (nuevo && m.unDia && nuevo.desde !== nuevo.hasta) return `${nombre ? `«${nombre}» es` : "Es"} un Hito: su CPM es de un solo día.`;
  return null;
}

/**
 * ¿Se puede guardar este valor en esta celda? null = sí; si no, el porqué (para el aviso). Solo mira las columnas del CPM y del Tipo.
 * Un valor igual al que ya tiene no se rechaza (no cambia nada).
 */
export function errorCpm(columnas: Columna[], e: ElementoCpm, c: Columna, valor: unknown, p: Parientes): string | null {
  if (c.rol === "plan" && c.tipo === "timeline") {
    const nuevo = timeline.valor.validar(valor, {});
    if (igual(nuevo, planDe(columnas, e))) return null;
    return fueraDelMarco(nuevo, marcoCpm(columnas, e, p), e.nombre);
  }
  if (c.rol === "tipo_elemento" && valorEsHito(c, valor) && !valorEsHito(c, e.valores[c.id])) {
    const plan = cpmCalculado(columnas, e, p.subs) ?? planDe(columnas, e);
    if (plan && plan.desde !== plan.hasta) {
      return `«${e.nombre}» tiene un CPM de varios días (${textoRango(plan)}): déjalo en un solo día antes de marcarlo Hito.`;
    }
  }
  return null;
}

/** Lo que HOY está mal en el CPM de un elemento (se pinta en rojo en su celda); null = nada. Hoy solo el Hito de varios días. */
export function avisoCpm(columnas: Columna[], e: ElementoCpm, p: Parientes): string | null {
  const plan = cpmCalculado(columnas, e, p.subs) ?? planDe(columnas, e);
  if (plan && esHito(columnas, e) && plan.desde !== plan.hasta) return `Es un Hito y su CPM dura varios días (${textoRango(plan)}): debe ser de un solo día.`;
  return null;
}

/** Un CPM calculado que hay que volver a escribir: el de un elemento con subelementos que no es el que guarda. */
export interface CambioCpmCalculado { elementoId: string; columnaId: string; antes: Rango | null; valor: Rango }

/**
 * Los CPM calculados (regla 1) que hoy no coinciden con lo guardado: los elementos (no archivados) con subelementos con CPM cuyo CPM
 * guardado no va del primer inicio al último fin de ellos. `soloPadres`: solo esos elementos (si no, todos los del tablero).
 */
export function cambiosCpmCalculado(
  columnas: Columna[], elementos: Pick<Elemento, "id" | "parentId" | "valores">[], soloPadres?: ReadonlySet<string>,
): CambioCpmCalculado[] {
  const col = columnaPlan(columnas, "item");
  if (!col) return [];
  const subsDe = new Map<string, Pick<Elemento, "id" | "parentId" | "valores">[]>();
  for (const x of elementos) if (x.parentId) subsDe.set(x.parentId, [...(subsDe.get(x.parentId) ?? []), x]);
  const out: CambioCpmCalculado[] = [];
  for (const e of elementos) {
    if (e.parentId || (soloPadres && !soloPadres.has(e.id))) continue;
    const calculado = cpmCalculado(columnas, e, subsDe.get(e.id));
    const antes = planDe(columnas, e);
    if (calculado && !igual(calculado, antes)) out.push({ elementoId: e.id, columnaId: col.id, antes, valor: calculado });
  }
  return out;
}
