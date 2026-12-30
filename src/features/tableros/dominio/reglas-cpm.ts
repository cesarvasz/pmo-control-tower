// Reglas del CPM de un elemento (pedido 2026-12-30). Lógica PURA: el servidor las aplica al guardar (datos/operaciones.ts · escribirValor)
// y la pantalla las revisa antes (para no dejar elegir lo que se va a rechazar) y pinta en rojo lo que hoy no las cumple.
//
//   1. El CPM de un SUBELEMENTO queda DENTRO del de su elemento (el entregable); el elemento necesita su CPM antes que sus subelementos.
//   2. El CPM de un ELEMENTO con subelementos los CUBRE a todos: no se achica dejando alguno afuera, ni se vacía mientras ellos tengan CPM.
//   3. Un HITO dura UN día: su CPM es de una sola fecha, y no se marca Hito algo cuyo CPM dura más (primero se deja en un día).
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

const dentro = (r: Rango, marco: Rango) => r.desde >= marco.desde && r.hasta <= marco.hasta;
const igual = (a: Rango | null, b: Rango | null) => (a?.desde ?? null) === (b?.desde ?? null) && (a?.hasta ?? null) === (b?.hasta ?? null);

/** Lo que limita el CPM de un elemento: el editor del CPM (la celda) lo usa para no dejar elegir fechas que se rechazarían. */
export interface MarcoCpm {
  /** Subelemento: el CPM de su elemento (sus fechas deben quedar dentro). */
  dentroDe: Rango | null;
  /** Subelemento cuyo elemento todavía no tiene CPM: su nombre (primero se le pone a él). */
  faltaPadre: string | null;
  /** Elemento con subelementos: del primer inicio al último fin de ellos (su CPM debe cubrirlo). */
  cubrir: Rango | null;
  /** Es un Hito: su CPM es de un solo día. */
  unDia: boolean;
}

export function marcoCpm(columnas: Columna[], e: ElementoCpm, p: Parientes): MarcoCpm {
  const esSub = !!e.parentId;
  const planPadre = esSub && p.padre ? planDe(columnas, p.padre) : null;
  // Solo cuenta si los dos niveles tienen columna de CPM (si no, no hay con qué comparar).
  const conPadre = esSub && !!p.padre && !!columnaPlan(columnas, "item");
  const conSubs = !esSub && !!columnaPlan(columnas, "sub");
  return {
    dentroDe: conPadre ? planPadre : null,
    faltaPadre: conPadre && !planPadre ? p.padre!.nombre : null,
    cubrir: conSubs ? rangoQueCubre((p.subs ?? []).map((s) => planDe(columnas, s))) : null,
    unDia: esHito(columnas, e),
  };
}

/**
 * Por qué un CPM nuevo no cabe en su marco; null = cabe. `nombre`: el del elemento al que se le cambia (sin él, el aviso habla de «este CPM»:
 * así lo muestra el calendario de la celda, que ya está junto al elemento).
 */
export function fueraDelMarco(nuevo: Rango | null, m: MarcoCpm, nombre?: string): string | null {
  const suCpm = nombre ? `El CPM de «${nombre}»` : "Este CPM";
  if (!nuevo) {
    if (!m.cubrir) return null;
    return `${nombre ? `«${nombre}» no puede` : "No puede"} quedar sin CPM: sus subelementos tienen CPM (${textoRango(m.cubrir)}).`;
  }
  if (m.unDia && nuevo.desde !== nuevo.hasta) return `${nombre ? `«${nombre}» es` : "Es"} un Hito: su CPM es de un solo día.`;
  if (m.faltaPadre) return `Ponle primero el CPM a «${m.faltaPadre}»: el de sus subelementos debe quedar dentro.`;
  if (m.dentroDe && !dentro(nuevo, m.dentroDe)) {
    return `${suCpm} (${textoRango(nuevo)}) se sale del de su entregable (${textoRango(m.dentroDe)}). Elige fechas dentro, o amplía primero el CPM del entregable.`;
  }
  if (m.cubrir && !dentro(m.cubrir, nuevo)) return `${suCpm} debe cubrir el de sus subelementos: al menos ${textoRango(m.cubrir)}.`;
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
    const plan = planDe(columnas, e);
    if (plan && plan.desde !== plan.hasta) {
      return `«${e.nombre}» tiene un CPM de varios días (${textoRango(plan)}): déjalo en un solo día antes de marcarlo Hito.`;
    }
  }
  return null;
}

/**
 * Lo que HOY está mal en el CPM de un elemento (se pinta en rojo en su celda); null = nada. Un elemento cuyo CPM no cubre a sus subelementos
 * dice cuántos se salen, para que se vea aun con los subelementos cerrados.
 */
export function avisoCpm(columnas: Columna[], e: ElementoCpm, p: Parientes): string | null {
  const plan = planDe(columnas, e);
  const m = marcoCpm(columnas, e, p);
  if (plan && m.unDia && plan.desde !== plan.hasta) return `Es un Hito y su CPM dura varios días (${textoRango(plan)}): debe ser de un solo día.`;
  if (e.parentId) {
    if (!plan) return null;
    if (m.faltaPadre) return `Su entregable «${m.faltaPadre}» no tiene CPM: ponle el CPM al entregable.`;
    if (m.dentroDe && !dentro(plan, m.dentroDe)) return `Se sale del CPM de su entregable (${textoRango(m.dentroDe)}).`;
    return null;
  }
  if (!m.cubrir) return null;
  if (!plan) return `No tiene CPM y sus subelementos sí (${textoRango(m.cubrir)}): ponle el CPM.`;
  const fuera = (p.subs ?? []).filter((s) => { const ps = planDe(columnas, s); return !!ps && !dentro(ps, plan); }).length;
  return fuera ? `${fuera} ${fuera === 1 ? "subelemento se sale" : "subelementos se salen"} de este CPM: debe cubrir ${textoRango(m.cubrir)}.` : null;
}
