// Los PASOS de un entregable de desarrollo (2026-12-09). Lógica PURA.
//
// En un tablero creado desde una plantilla, al elegir el Tipo «Entregable» en un item (columna con rol tipo_elemento) sale un popup:
// si es de desarrollo, se le agregan estos pasos como subelementos (2026-12-11: antes era un botón «+ Entregable»).
// La lista vive en la PLANTILLA (`definicion.pasosEntregable`) y se edita en Plantillas → Estructura; si la plantilla no la trae, rige la base.
// Cada entregable ya creado puede reordenar sus pasos y agregar los suyos con los controles normales de subelementos.

import { esRolProyecto, type RolProyecto } from "./roles-proyecto";

/** Fase VALOR de un paso (columna «Fase» de los subelementos): L = Launch, O = Operación, R = Resultado. */
export type FasePaso = "L" | "O" | "R";
export const FASES_PASO: readonly FasePaso[] = ["L", "O", "R"];
const esFasePaso = (v: unknown): v is FasePaso => typeof v === "string" && (FASES_PASO as readonly string[]).includes(v);

/** ¿Es la columna «Fase» de los subelementos? Una Lista sin rol llamada «Fase»: la llenan los pasos al crearse y «Actualizar a la plantilla». */
export const esColumnaFase = (c: { nivel: string; tipo: string; rol: string | null; titulo: string }): boolean =>
  c.nivel === "sub" && c.tipo === "dropdown" && !c.rol && c.titulo.trim().toLowerCase() === "fase";

/**
 * Un paso: el nombre del subelemento y, si lo tiene, la fase con la que nace (se llena en la columna «Fase», si el tablero la tiene) y su responsable:
 * un ROL del proyecto (`rol`: «pm» | «cku»; el paso queda marcado como responsable por rol, ver roles-proyecto.ts) o una persona fija (`persona`: su nombre en el Directorio,
 * que se busca sin importar tildes ni mayúsculas; si ya no existe, el paso nace sin responsable). Si trae las dos, manda el rol.
 */
export interface PasoEntregable { nombre: string; fase?: FasePaso; rol?: RolProyecto; persona?: string }

// 2026-12-11: la lista de desarrollo trae TODO lo del entregable: los pasos de Launch y las actividades estándar de Operación y Resultado.
// 2026-12-28 (pedido del usuario): entra «Envío a desarrollo» después de «Requerimiento terminado» y sale «Transición a Mesa de Ayuda»
// (las plantillas A/B/C ya no la traían).
export const PASOS_ENTREGABLE_BASE: readonly PasoEntregable[] = [
  { nombre: "Requerimiento terminado", fase: "L" },
  { nombre: "Envío a desarrollo", fase: "L" },
  { nombre: "Análisis técnico (Fecha entrega Dev)", fase: "L" },
  { nombre: "Desarrollo por iteraciones +QA (1)", fase: "L" },
  { nombre: "UAT xCKU", fase: "L" },
  { nombre: "Salida en vivo", fase: "L" },
  { nombre: "Capacitación a Mesa de Ayuda / RtB (Plan de Capacitación)", fase: "O", rol: "pm" },
  { nombre: "HyperCare / Estabilización", fase: "O" },
  { nombre: "Traslado del soporte a Mesa de Ayuda / RtB", fase: "O", rol: "pm" },
  { nombre: "Lecciones aprendidas con el equipo", fase: "O", rol: "pm" },
  { nombre: "Cierre del entregable", fase: "R", rol: "pm" },
];

/**
 * Los dos items del grupo «Cierre» que miden el beneficio de CADA entregable de desarrollo (2026-12-11). Antes eran pasos del entregable
 * («Beneficio confirmado mes 1» y «Reporte de beneficio a GG / Sponsor»); ahora son items de la fase Cierre y, al crear un entregable de desarrollo,
 * cada uno recibe un subelemento con el NOMBRE del entregable. Se buscan por nombre (sin importar tildes ni mayúsculas) entre los items del tablero;
 * si el tablero no los tiene (otras plantillas) no se crea nada. El subelemento nace con la fase R y el responsable indicado aquí (rol o persona).
 */
export const ITEMS_CIERRE_ENTREGABLE: readonly PasoEntregable[] = [
  { nombre: "Beneficio confirmado mes 1 (real vs BC)", fase: "R", persona: "César Vásquez" },
  { nombre: "Reporte de beneficio a GG / Sponsor", fase: "R", rol: "pm" },
];

/** Los pasos de un entregable que NO es de desarrollo («Otro»): lista aparte, también editable por plantilla (`definicion.pasosEntregableOtro`). */
export const PASOS_OTRO_BASE: readonly PasoEntregable[] = [{ nombre: "Lecciones aprendidas con el equipo", fase: "O", rol: "pm" }];

/**
 * Paquete «Innovación» (2026-12-28, pedido del usuario): nació como los 3 pasos del prototipo AL INICIO + los de desarrollo, pero es una lista
 * INDEPENDIENTE: editar la de desarrollo no la toca. Vive en la plantilla (`definicion.pasosEntregableInnovacion`); sin la clave rige esta base.
 */
export const PASOS_PROTOTIPO: readonly PasoEntregable[] = [
  { nombre: "Presentación Prototipo", fase: "L" },
  { nombre: "Fixes al Prototipo", fase: "L" },
  { nombre: "Visto bueno del prototipo", fase: "L" },
];
export const PASOS_INNOVACION_BASE: readonly PasoEntregable[] = [...PASOS_PROTOTIPO, ...PASOS_ENTREGABLE_BASE];

/** El paquete de pasos que se elige al marcar un item como «Entregable». Desarrollo e Innovación miden el beneficio en Cierre; «Otro», no. */
export type PaqueteEntregable = "desarrollo" | "innovacion" | "otro";
export const PAQUETES_ENTREGABLE: readonly { clave: PaqueteEntregable; etiqueta: string }[] = [
  { clave: "desarrollo", etiqueta: "De desarrollo" },
  { clave: "innovacion", etiqueta: "Innovación" },
  { clave: "otro", etiqueta: "Otro" },
];
const esPaquete = (v: unknown): v is PaqueteEntregable => PAQUETES_ENTREGABLE.some((p) => p.clave === v);
/** El paquete pedido a la op: `paquete` si viene (null si no es uno válido); si no, el formato de antes (`desarrollo: false` = «Otro»; sin nada = desarrollo). */
export function paqueteDe(d: { paquete?: unknown; desarrollo?: unknown }): PaqueteEntregable | null {
  if (d.paquete !== undefined) return esPaquete(d.paquete) ? d.paquete : null;
  return d.desarrollo === false ? "otro" : "desarrollo";
}
/** ¿Este paquete agrega los subelementos de beneficio en los items de Cierre (`ITEMS_CIERRE_ENTREGABLE`)? */
export const midePorCierre = (p: PaqueteEntregable): boolean => p !== "otro";

export const MAX_PASOS = 30;
export const MAX_NOMBRE_PASO = 255;
const MAX_NOMBRE_PERSONA = 120;

/**
 * Limpia una lista de pasos: texto recortado, sin vacíos ni repetidos (sin importar mayúsculas), tope de MAX_PASOS.
 * Acepta el texto solo (listas de antes, sin fase) o `{ nombre, fase }`. Lo que no es lista → null.
 */
export function limpiarPasos(v: unknown): PasoEntregable[] | null {
  if (!Array.isArray(v)) return null;
  const vistos = new Set<string>();
  const lista: PasoEntregable[] = [];
  for (const x of v) {
    const crudo = typeof x === "string" ? x : x && typeof x === "object" ? (x as { nombre?: unknown }).nombre : null;
    if (typeof crudo !== "string") continue;
    const t = crudo.replace(/\s+/g, " ").trim().slice(0, MAX_NOMBRE_PASO);
    const k = t.toLowerCase();
    if (!t || vistos.has(k)) continue;
    vistos.add(k);
    const o = (typeof x === "object" && x ? x : {}) as { fase?: unknown; rol?: unknown; persona?: unknown };
    const persona = typeof o.persona === "string" ? o.persona.replace(/\s+/g, " ").trim().slice(0, MAX_NOMBRE_PERSONA) : "";
    lista.push({
      nombre: t, ...(esFasePaso(o.fase) ? { fase: o.fase } : {}), ...(esRolProyecto(o.rol) ? { rol: o.rol } : {}), ...(persona ? { persona } : {}),
    });
    if (lista.length >= MAX_PASOS) break;
  }
  return lista;
}

const copiar = (l: readonly PasoEntregable[]): PasoEntregable[] => l.map((p) => ({ ...p }));

/** Los pasos que rigen: los de la plantilla si los tiene (aunque sea una lista vacía = «sin pasos») o la base. */
export function pasosDe(def: { pasosEntregable?: PasoEntregable[] } | null | undefined): PasoEntregable[] {
  return copiar(def?.pasosEntregable ?? PASOS_ENTREGABLE_BASE);
}

/** Los pasos del entregable «Otro» (no de desarrollo): los de la plantilla si los tiene (vacía = «sin pasos») o la base. */
export function pasosOtroDe(def: { pasosEntregableOtro?: PasoEntregable[] } | null | undefined): PasoEntregable[] {
  return copiar(def?.pasosEntregableOtro ?? PASOS_OTRO_BASE);
}

/** Los pasos del entregable de Innovación: los de la plantilla si los tiene (vacía = «sin pasos») o la base. Independiente de la lista de desarrollo. */
export function pasosInnovacionDe(def: { pasosEntregableInnovacion?: PasoEntregable[] } | null | undefined): PasoEntregable[] {
  return copiar(def?.pasosEntregableInnovacion ?? PASOS_INNOVACION_BASE);
}

/** Los pasos de un paquete, según la plantilla (o la base). */
export function pasosDelPaquete(
  def: { pasosEntregable?: PasoEntregable[]; pasosEntregableOtro?: PasoEntregable[]; pasosEntregableInnovacion?: PasoEntregable[] } | null | undefined,
  paquete: PaqueteEntregable,
): PasoEntregable[] {
  return paquete === "otro" ? pasosOtroDe(def) : paquete === "innovacion" ? pasosInnovacionDe(def) : pasosDe(def);
}

/** Mueve el paso `i` una posición (-1 arriba, 1 abajo); si no se puede, la lista queda igual. */
export function moverPaso<T>(pasos: T[], i: number, direccion: -1 | 1): T[] {
  const j = i + direccion;
  if (i < 0 || i >= pasos.length || j < 0 || j >= pasos.length) return pasos;
  const n = [...pasos];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
}

/** Error de una lista de pasos para mostrar al editar, o null si está bien (el servidor la limpia igual). */
export function errorPasos(lista: PasoEntregable[]): string | null {
  const pasos = lista.map((p) => p.nombre);
  if (pasos.some((p) => !p.trim())) return "Un paso no puede quedar vacío.";
  const k = pasos.map((p) => p.trim().toLowerCase());
  if (new Set(k).size !== k.length) return "Hay pasos repetidos.";
  if (pasos.length > MAX_PASOS) return `Máximo ${MAX_PASOS} pasos.`;
  return null;
}

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

type ColumnaTipo = { rol: string | null; tipo: string; config: unknown };
type Opcion = { id: unknown; texto: unknown };
const esOpcionEntregable = (o: Opcion) => typeof o.texto === "string" && sinTildes(o.texto) === "entregable";
/** Las opciones (lista) o etiquetas (status) de la columna Tipo; null si la columna no es el Tipo. */
function opcionesTipo(columna: ColumnaTipo): { clave: "opciones" | "etiquetas"; lista: Opcion[] } | null {
  if (columna.rol !== "tipo_elemento" || (columna.tipo !== "dropdown" && columna.tipo !== "status")) return null;
  const clave = columna.tipo === "dropdown" ? "opciones" : "etiquetas";
  const lista = ((columna.config ?? {}) as Record<string, unknown>)[clave];
  return { clave, lista: Array.isArray(lista) ? (lista as Opcion[]) : [] };
}
const idsDe = (valor: unknown) => (Array.isArray(valor) ? valor : [valor]).map(String);

/** ¿El valor que se acaba de elegir en esta columna es el Tipo «Entregable»? Solo la columna con rol tipo_elemento (lista o status); sin importar mayúsculas ni tildes. */
export function eligioEntregable(columna: ColumnaTipo, valor: unknown): boolean {
  const o = opcionesTipo(columna);
  const ids = idsDe(valor);
  return !!o && o.lista.some((x) => ids.includes(String(x.id)) && esOpcionEntregable(x));
}

/**
 * El Tipo «Entregable» solo va en la fase LAUNCH (L, la 3) — pedido 2026-12-10; en las demás fases solo Actividad e Hito.
 * Un grupo sin fase no se restringe (tableros que no son VALOR). Un subelemento usa la fase del grupo de su elemento.
 */
export const admiteEntregable = (fase: string | null | undefined): boolean => !fase || fase === "L";

export const MENSAJE_ENTREGABLE_FUERA_DE_LAUNCH = "«Entregable» solo se usa en la fase Launch (3). En las demás fases elige Actividad o Hito.";

/**
 * La columna Tipo tal como se ofrece en un elemento: fuera de Launch, sin la opción «Entregable» (salvo que el elemento ya la tenga, para que
 * se siga viendo y se pueda cambiar). Cualquier otra columna, o dentro de Launch, sale igual.
 */
export function columnaTipoSegunFase<C extends ColumnaTipo>(columna: C, fase: string | null | undefined, valor: unknown): C {
  const o = opcionesTipo(columna);
  if (!o || admiteEntregable(fase)) return columna;
  const ids = idsDe(valor);
  const filtrada = o.lista.filter((x) => !esOpcionEntregable(x) || ids.includes(String(x.id)));
  if (filtrada.length === o.lista.length) return columna;
  return { ...columna, config: { ...((columna.config ?? {}) as Record<string, unknown>), [o.clave]: filtrada } };
}
