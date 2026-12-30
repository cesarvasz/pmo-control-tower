// Reglas del Status en los tableros de PROYECTO (pedido 2026-12-30). Lógica PURA: el servidor las aplica al guardar (datos/operaciones.ts)
// y la pantalla las revisa antes, para avisar sin esperar.
//
//   1. No se pone «Done» (categoría «hecho») a un item o subitem que nunca estuvo en «Working on it». Si alguna vez lo estuvo, sí
//      (Working on it → Stuck → Done, o → Req Approval → Done): el servidor lo mira en su historial.
//   2. Al ponerle «Done», el SIGUIENTE —el item que sigue en su grupo (fase) o el subitem que sigue en su entregable— pasa solo a «Working on it»,
//      si todavía no empezaba (sin Status o en Future Steps). Solo el inmediato y sin cruzar de fase: si ya estaba en curso, Stuck o Done, no se toca.
//
// «Working on it» se reconoce por el TEXTO de la etiqueta, no por su categoría: en los tableros que vinieron de Monday «Future steps» también
// es «en curso». En las plantillas de la app se llama «Working On It» (o «En curso»). Un tablero sin esa etiqueta no lleva estas reglas.

import type { Columna, Elemento, Nivel, Tablero } from "./tablero";
import { porOrden } from "./tablero";
import { tipoColumna } from "./tipos-columna";
import { etiquetaStatus, type ConfigStatus, type EtiquetaStatus } from "./tipos-columna/status";

const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const TEXTOS_WORKING = ["working on it", "en curso"];
const TEXTOS_FUTURE = ["future steps", "futuro steps"];

/** Solo los tableros de proyecto (los demás usan sus propias etapas: Iniciativas, PML). */
export const conReglasDeStatus = (t: Pick<Tablero, "categoria">): boolean => t.categoria === "proyecto";

export const esWorkingOnIt = (et: Pick<EtiquetaStatus, "texto"> | null | undefined): boolean => !!et && TEXTOS_WORKING.includes(clave(et.texto));

/** ¿Todavía no empieza? Sin Status, una etiqueta «sin iniciar» o Future Steps. */
export const sinEmpezar = (et: Pick<EtiquetaStatus, "texto" | "categoria"> | null | undefined): boolean =>
  !et || et.categoria === "sin_iniciar" || TEXTOS_FUTURE.includes(clave(et.texto));

/** La columna Status (rol «status») de un nivel. */
export const columnaStatus = (columnas: Columna[], nivel: Nivel): Columna | undefined =>
  columnas.find((c) => c.nivel === nivel && c.rol === "status" && c.tipo === "status");

const configDe = (c: Pick<Columna, "config">) => tipoColumna("status")!.config.validar(c.config) as ConfigStatus;

/** La etiqueta de un valor de la columna Status (undefined = sin Status o una etiqueta que ya no existe). */
export function etiquetaDe(c: Pick<Columna, "config">, valor: unknown): EtiquetaStatus | undefined {
  return typeof valor === "string" || typeof valor === "number" ? etiquetaStatus(configDe(c), String(valor)) : undefined;
}

/** La etiqueta «Working on it» de la columna (la primera, si hubiera dos). */
export const etiquetaWorkingOnIt = (c: Pick<Columna, "config">): EtiquetaStatus | undefined => configDe(c).etiquetas.find(esWorkingOnIt);

/** ¿Este cambio de la columna Status pone «Done» a algo que no lo estaba? */
export function pasaAHecho(c: Pick<Columna, "rol" | "tipo" | "config">, antes: unknown, despues: unknown): boolean {
  if (c.rol !== "status" || c.tipo !== "status") return false;
  return etiquetaDe(c, despues)?.categoria === "hecho" && etiquetaDe(c, antes)?.categoria !== "hecho";
}

/**
 * ¿Hace falta revisar si estuvo en «Working on it» para dejarle poner este Done? Solo si pasa a Done, la columna tiene la etiqueta
 * «Working on it» y no está en ella ahora (si lo está, se puede sin más).
 */
export function pideHaberTrabajado(t: Pick<Tablero, "categoria">, c: Pick<Columna, "rol" | "tipo" | "config">, antes: unknown, despues: unknown): boolean {
  return conReglasDeStatus(t) && pasaAHecho(c, antes, despues) && !!etiquetaWorkingOnIt(c) && !esWorkingOnIt(etiquetaDe(c, antes));
}

/** ¿Alguno de estos valores (el historial de su Status) fue «Working on it»? */
export const estuvoEnWorkingOnIt = (c: Pick<Columna, "config">, valores: unknown[]): boolean => valores.some((v) => esWorkingOnIt(etiquetaDe(c, v)));

/** El aviso cuando se intenta poner Done sin haber pasado por «Working on it». */
export function mensajeSinWorkingOnIt(c: Pick<Columna, "config">, nombre: string, despues: unknown): string {
  const hecho = etiquetaDe(c, despues)?.texto ?? "Done";
  const working = etiquetaWorkingOnIt(c)?.texto ?? "Working on it";
  return `No se puede poner «${hecho}» a «${nombre}»: primero tiene que pasar por «${working}».`;
}

/** El que sigue a `e` entre sus hermanos (los items de su grupo, o los subitems de su entregable), en el orden de la pantalla. */
export function siguienteHermano<T extends Pick<Elemento, "id" | "parentId" | "grupoId" | "orden">>(elementos: T[], e: T): T | null {
  const hermanos = elementos.filter((x) => (e.parentId ? x.parentId === e.parentId : !x.parentId && x.grupoId === e.grupoId)).sort(porOrden);
  const i = hermanos.findIndex((x) => x.id === e.id);
  return i >= 0 ? hermanos[i + 1] ?? null : null;
}

/**
 * Al ponerle Done a `e`: el elemento que arranca solo (pasa a «Working on it») y con qué valor; null = ninguno (es el último, el que sigue ya
 * empezó, o el tablero no lleva estas reglas). `elementos`: los hermanos de `e` (o todo el tablero), sin los archivados.
 */
export function arranqueDelSiguiente<T extends Pick<Elemento, "id" | "parentId" | "grupoId" | "orden" | "valores">>(
  t: Pick<Tablero, "categoria">, columnas: Columna[], elementos: T[], e: T,
): { elemento: T; columna: Columna; valor: string } | null {
  if (!conReglasDeStatus(t)) return null;
  const c = columnaStatus(columnas, e.parentId ? "sub" : "item");
  const working = c ? etiquetaWorkingOnIt(c) : undefined;
  if (!c || !working) return null;
  const sig = siguienteHermano(elementos, e);
  if (!sig || !sinEmpezar(etiquetaDe(c, sig.valores[c.id]))) return null;
  return { elemento: sig, columna: c, valor: working.id };
}
