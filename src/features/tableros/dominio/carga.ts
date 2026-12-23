// CARGA de los responsables (pedido del usuario 2026-12-23). Lógica PURA; la usan el tablero (alerta y aviso al asignar),
// la celda Persona y la pestaña «Disponibilidad» de /tableros.
//   · Una TAREA es un item o subitem de un tablero de PROYECTO que tiene Responsable (la columna con rol «responsable»),
//     CPM (rol «plan») y sigue abierto: su Status no es de la categoría hecho / en pausa / fuera de medición y no tiene Fecha Done.
//   · Su periodo es el CPM; si se reprogramó (New Limit Date después del fin del CPM), llega hasta esa fecha. Si ya pasó su fin y
//     sigue abierta, se cuenta hasta HOY (la persona la sigue trabajando; igual que el costo por CPM, dominio/costo-cronograma.ts).
//   · Un item con subelementos que tienen Responsable y CPM no cuenta: su trabajo son esos subelementos (no se cuenta dos veces).
//   · Solo se CUENTAN tareas (decisión del usuario 2026-12-23): sin horas ni % de capacidad. Dos tareas de la misma persona cuyos
//     periodos se cruzan (aunque sea un día) son un RIESGO POR SOBRECARGA. El aviso advierte, no impide asignar.
//   · Disponible = ninguna tarea en el periodo. Vacaciones y ausencias: después, de una fuente externa.

import { columnaConRol, type Columna, type Elemento } from "./tablero";
import { statusDe } from "./barra-timeline";
import { timeline, type Rango } from "./tipos-columna/timeline";
import { fechaValida } from "./tipos-columna/tipo";
import { fecha } from "./tipos-columna/fecha";
import { ROL_ID_ELEMENTO } from "./id-elemento";

/** Categorías de Status con las que un elemento ya no es carga de nadie (dominio/estados.ts). */
export const CATEGORIAS_SIN_CARGA: ReadonlySet<string> = new Set(["hecho", "pausa", "fuera"]);

/** La categoría de tablero que se revisa: solo los proyectos tienen CPM. */
export const CATEGORIA_CON_CARGA = "proyecto";

export interface Asignacion {
  elementoId: string;
  tableroId: string;
  /** Nombre del tablero; null = quien pregunta no puede ver ese tablero o ese elemento (solo se cuenta). */
  tablero: string | null;
  /** Nombre del elemento (null = no lo puede ver). */
  nombre: string | null;
  /** Su «ID» del tablero (PM-003-027); null si no tiene o no lo puede ver. */
  codigo: string | null;
  /** Personas del directorio: el Responsable principal y sus secundarios. */
  personas: string[];
  /** Periodo planeado (AAAA-MM-DD): el CPM, alargado hasta la New Limit Date si la hay. */
  desde: string;
  hasta: string;
}

export interface TableroParaCarga {
  tablero: { id: string; nombre: string };
  columnas: Columna[];
  elementos: Elemento[];
}

const nivelDe = (e: Pick<Elemento, "parentId">) => (e.parentId ? "sub" : "item");

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Las personas de la columna Responsable del elemento (ids del directorio). */
export function personasDe(columnas: Columna[], e: Pick<Elemento, "parentId" | "valores">): string[] {
  const c = columnaConRol(columnas, nivelDe(e), "responsable");
  const v = c ? e.valores[c.id] : null;
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x))] : [];
}

/** ¿Sigue abierto? Sin Status también cuenta como abierto. */
export function estaAbierto(columnas: Columna[], e: Pick<Elemento, "parentId" | "valores">): boolean {
  const st = statusDe(columnas, e);
  if (st && CATEGORIAS_SIN_CARGA.has(st.categoria)) return false;
  const fin = columnaConRol(columnas, nivelDe(e), "fin_real");
  return !(fin && texto(e.valores[fin.id]));
}

/** El periodo del elemento: su CPM, hasta la New Limit Date si es posterior. null = no tiene CPM. */
export function periodoDe(columnas: Columna[], e: Pick<Elemento, "parentId" | "valores">): Rango | null {
  const nivel = nivelDe(e);
  const cPlan = columnaConRol(columnas, nivel, "plan");
  const plan = cPlan ? timeline.valor.validar(e.valores[cPlan.id], {}) : null;
  if (!plan) return null;
  const cNueva = columnaConRol(columnas, nivel, "nueva_fecha_limite");
  const nueva = cNueva ? fechaValida(e.valores[cNueva.id]) : null;
  return nueva && nueva > plan.hasta ? { desde: plan.desde, hasta: nueva } : plan;
}

/** ¿Este item tiene subelementos que ya llevan Responsable y CPM? Entonces su carga la llevan ellos. */
function cargaEnSubs(columnas: Columna[], subs: Elemento[] | undefined): boolean {
  return !!subs?.some((s) => personasDe(columnas, s).length > 0 && periodoDe(columnas, s) !== null);
}

/** Las tareas (Asignacion) de un tablero. Los tableros que no son de proyecto no tienen. */
export function asignacionesDeTablero(t: TableroParaCarga & { tablero: { categoria?: string } }): Asignacion[] {
  if (t.tablero.categoria !== undefined && t.tablero.categoria !== CATEGORIA_CON_CARGA) return [];
  const subsDe = new Map<string, Elemento[]>();
  for (const e of t.elementos) if (e.parentId) subsDe.set(e.parentId, [...(subsDe.get(e.parentId) ?? []), e]);
  const out: Asignacion[] = [];
  for (const e of t.elementos) {
    const personas = personasDe(t.columnas, e);
    if (!personas.length || !estaAbierto(t.columnas, e)) continue;
    const periodo = periodoDe(t.columnas, e);
    if (!periodo) continue;
    if (!e.parentId && cargaEnSubs(t.columnas, subsDe.get(e.id))) continue;
    const cId = columnaConRol(t.columnas, nivelDe(e), ROL_ID_ELEMENTO);
    out.push({
      elementoId: e.id, tableroId: t.tablero.id, tablero: t.tablero.nombre, nombre: e.nombre,
      codigo: cId ? texto(e.valores[cId.id]) : null, personas, desde: periodo.desde, hasta: periodo.hasta,
    });
  }
  return out;
}

/** ¿Tiene Responsable, sigue abierto y le falta el CPM? (alerta: no se le puede revisar la carga). Un item cuyo trabajo
 *  está en sus subelementos no avisa. */
export function faltaPeriodo(columnas: Columna[], e: Elemento, subs: Elemento[] | undefined): boolean {
  if (!personasDe(columnas, e).length || !estaAbierto(columnas, e) || periodoDe(columnas, e)) return false;
  return !(!e.parentId && subs?.length);
}

/** Hasta dónde ocupa a la persona: si ya pasó su fin y sigue abierta, hasta hoy. */
export const finEfectivo = (a: Pick<Asignacion, "hasta">, hoy: string): string => (a.hasta < hoy ? hoy : a.hasta);

/** ¿La tarea sigue abierta después del fin de su periodo? */
export const estaVencida = (a: Pick<Asignacion, "hasta">, hoy: string): boolean => a.hasta < hoy;

/** ¿Dos periodos se cruzan (aunque sea un día; ambos extremos cuentan)? */
export const seTraslapan = (a: Rango, b: Rango): boolean => a.desde <= b.hasta && b.desde <= a.hasta;

/** Las tareas de una persona que caen en un periodo (sin `excluir`, el elemento que se está revisando), la que empieza antes primero. */
export function tareasEnPeriodo(asignaciones: Asignacion[], personaId: string, periodo: Rango, hoy: string, excluir?: string): Asignacion[] {
  return asignaciones
    .filter((a) => a.elementoId !== excluir && a.personas.includes(personaId) && seTraslapan({ desde: a.desde, hasta: finEfectivo(a, hoy) }, periodo))
    .sort((x, y) => x.desde.localeCompare(y.desde) || x.hasta.localeCompare(y.hasta));
}

/** Cuántas tareas tiene cada persona en un periodo: personaId → número (las que no tienen ninguna no salen). */
export function conteoPorPersona(asignaciones: Asignacion[], periodo: Rango, hoy: string, excluir?: string): Map<string, number> {
  const n = new Map<string, number>();
  for (const a of asignaciones) {
    if (a.elementoId === excluir || !seTraslapan({ desde: a.desde, hasta: finEfectivo(a, hoy) }, periodo)) continue;
    for (const p of a.personas) n.set(p, (n.get(p) ?? 0) + 1);
  }
  return n;
}

export interface Traslape { personaId: string; tareas: Asignacion[] }

/** Para un elemento (con `personas` y `periodo`): las personas que tienen OTRAS tareas en ese mismo periodo. Vacío = sin riesgo. */
export function traslapesDe(asignaciones: Asignacion[], elementoId: string, personas: string[], periodo: Rango, hoy: string): Traslape[] {
  const p = { desde: periodo.desde, hasta: finEfectivo(periodo, hoy) };
  return personas
    .map((personaId) => ({ personaId, tareas: tareasEnPeriodo(asignaciones, personaId, p, hoy, elementoId) }))
    .filter((t) => t.tareas.length > 0);
}

/** Las tareas de lo que está en pantalla salen de ahí (ya con los cambios recién hechos); las demás, del servidor. `enPantalla`: los
 *  elementos del tablero abierto que el usuario ve (con «solo lo mío» no son todos: los otros siguen contando, como los manda el servidor). */
export function combinarCarga(servidor: Asignacion[], tableroId: string, locales: Asignacion[], enPantalla: ReadonlySet<string>): Asignacion[] {
  return [...servidor.filter((a) => a.tableroId !== tableroId || !enPantalla.has(a.elementoId)), ...locales];
}

/** «PM-022-014 · Ambiente de QA (PM-022 Legacy)»; sin permiso para verla: «Tarea en otro tablero». */
export function textoTarea(a: Pick<Asignacion, "nombre" | "codigo" | "tablero">, conTablero = true): string {
  if (!a.nombre) return "Tarea en otro tablero";
  return `${a.codigo ? `${a.codigo} · ` : ""}${a.nombre}${conTablero && a.tablero ? ` (${a.tablero})` : ""}`;
}

export const textoFecha = (iso: string) => fecha.valor.texto(iso, {});
export const textoPeriodo = (r: Rango) => `${textoFecha(r.desde)} → ${textoFecha(r.hasta)}`;

/** «1 tarea» / «3 tareas». */
export const nTareas = (n: number) => `${n} ${n === 1 ? "tarea" : "tareas"}`;

// ── Semanas (pestaña Disponibilidad) ─────────────────────────────────────────

const DIA = 86_400_000;
const isoDe = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** El lunes de la semana de una fecha AAAA-MM-DD. */
export function lunesDe(iso: string): string {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  const dow = new Date(ms).getUTCDay(); // 0 = domingo
  return isoDe(ms - ((dow + 6) % 7) * DIA);
}

/** Suma días corridos a una fecha AAAA-MM-DD. */
export const masDias = (iso: string, dias: number) => isoDe(Date.parse(`${iso}T00:00:00Z`) + dias * DIA);

/** `n` semanas laborales (lunes → viernes) a partir de la semana de `desde`. */
export function semanasLaborales(desde: string, n: number): Rango[] {
  const lunes = lunesDe(desde);
  return Array.from({ length: n }, (_, i) => ({ desde: masDias(lunes, i * 7), hasta: masDias(lunes, i * 7 + 4) }));
}
