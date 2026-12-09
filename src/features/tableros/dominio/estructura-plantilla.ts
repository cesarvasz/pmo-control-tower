// Editar la ESTRUCTURA de una plantilla (grupos y columnas) sobre su definición. Lógica PURA: cada función devuelve una
// definición nueva (no muta) y la pantalla de «Editar estructura» las encadena sobre un borrador que se guarda de una vez.
// Los elementos de la plantilla se conservan; quitar un grupo quita los suyos y quitar una columna quita sus valores.

import { tipoColumna } from "./tipos-columna";
import { errorColumna, FASES_VALOR, type Columna, type FaseValor, type Nivel } from "./tablero";
import type { ColumnaDef, DefinicionTablero, GrupoDef } from "./definicion";

export interface CambiosColumnaDef { titulo: string; tipo: string; rol: string | null; config: unknown; nivel: Nivel; oculta: boolean }

/** Una clave que no choca con las existentes (≤ 64 caracteres, como exige `validarDefinicion`). */
export function claveNueva(prefijo: string, existentes: string[]): string {
  const usadas = new Set(existentes);
  for (let n = existentes.length + 1; ; n++) {
    const clave = `${prefijo}${n}`;
    if (!usadas.has(clave)) return clave;
  }
}

// ── Grupos ───────────────────────────────────────────────────────────────────

export function agregarGrupo(def: DefinicionTablero, titulo = "Grupo nuevo"): DefinicionTablero {
  const grupo: GrupoDef = { clave: claveNueva("g", def.grupos.map((g) => g.clave)), titulo, color: null, fase: null };
  return { ...def, grupos: [...def.grupos, grupo] };
}

export function editarGrupo(def: DefinicionTablero, clave: string, cambios: Partial<Pick<GrupoDef, "titulo" | "color" | "fase">>): DefinicionTablero {
  return { ...def, grupos: def.grupos.map((g) => (g.clave === clave ? { ...g, ...cambios } : g)) };
}

/** Cuántos elementos (y subelementos) se irían con el grupo. */
export function elementosDeGrupo(def: DefinicionTablero, clave: string): { elementos: number; subelementos: number } {
  const items = new Set(def.elementos.filter((e) => !e.padre && e.grupo === clave).map((e) => e.clave));
  return { elementos: items.size, subelementos: def.elementos.filter((e) => e.padre && items.has(e.padre)).length };
}

/** Quita el grupo y sus elementos. Una plantilla necesita al menos un grupo. */
export function quitarGrupo(def: DefinicionTablero, clave: string): DefinicionTablero {
  if (def.grupos.length <= 1) throw new Error("La plantilla necesita al menos un grupo.");
  return podarDefinicion({ ...def, grupos: def.grupos.filter((g) => g.clave !== clave) });
}

/** Mueve un elemento de la lista una posición (-1 arriba, +1 abajo); en la orilla no hace nada. */
function mover<T>(lista: T[], i: number, direccion: -1 | 1): T[] {
  const j = i + direccion;
  if (i < 0 || j < 0 || j >= lista.length) return lista;
  const copia = [...lista];
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return copia;
}

export function moverGrupo(def: DefinicionTablero, clave: string, direccion: -1 | 1): DefinicionTablero {
  return { ...def, grupos: mover(def.grupos, def.grupos.findIndex((g) => g.clave === clave), direccion) };
}

// ── Columnas ─────────────────────────────────────────────────────────────────

/** Las columnas como las espera el editor de columnas de los tableros (id = clave, orden = su lugar en su nivel). */
export function definicionAColumnas(def: DefinicionTablero): Columna[] {
  const lugar = { item: 0, sub: 0 };
  return def.columnas.map((c) => ({
    id: c.clave, nivel: c.nivel, titulo: c.titulo, tipo: c.tipo, rol: c.rol, config: c.config, orden: lugar[c.nivel]++, ancho: c.ancho, oculta: c.oculta,
    mondayColumnId: c.mondayColumnId ?? null,
  }));
}

export const columnasDeNivel = (def: DefinicionTablero, nivel: Nivel): ColumnaDef[] => def.columnas.filter((c) => c.nivel === nivel);

/** Agrega una columna (clave null) o cambia la existente (el tipo y el nivel de una existente no cambian). */
export function guardarColumnaDef(def: DefinicionTablero, clave: string | null, cambios: CambiosColumnaDef): DefinicionTablero {
  if (clave === null) {
    const nueva: ColumnaDef = {
      clave: claveNueva("c", def.columnas.map((c) => c.clave)), nivel: cambios.nivel, titulo: cambios.titulo, tipo: cambios.tipo,
      rol: cambios.rol, config: cambios.config, oculta: cambios.oculta, ancho: null,
    };
    // Las de item van antes que las de subelementos (así las guarda «Guardar como plantilla»).
    const columnas = nueva.nivel === "item"
      ? [...columnasDeNivel(def, "item"), nueva, ...columnasDeNivel(def, "sub")]
      : [...def.columnas, nueva];
    return { ...def, columnas };
  }
  return {
    ...def,
    columnas: def.columnas.map((c) => (c.clave === clave ? { ...c, titulo: cambios.titulo, rol: cambios.rol, config: cambios.config, oculta: cambios.oculta } : c)),
  };
}

/** Las columnas que usan a esta (una fórmula la cita o un espejo la muestra): no se puede quitar mientras. */
export function columnasQueDependen(def: DefinicionTablero, clave: string): ColumnaDef[] {
  return def.columnas.filter((c) => {
    if (c.clave === clave) return false;
    const cfg = (c.config ?? {}) as Record<string, unknown>;
    if (c.tipo === "formula" && typeof cfg.expresion === "string") return cfg.expresion.includes(`{${clave}`);
    if (c.tipo === "espejo") return cfg.columna === clave;
    return false;
  });
}

/** Quita la columna y sus valores en los elementos. Falla si otra columna depende de ella. */
export function quitarColumnaDef(def: DefinicionTablero, clave: string): DefinicionTablero {
  const dependen = columnasQueDependen(def, clave);
  if (dependen.length) throw new Error(`No se puede quitar: la usa ${dependen.map((c) => `«${c.titulo}»`).join(", ")}.`);
  return podarDefinicion({ ...def, columnas: def.columnas.filter((c) => c.clave !== clave) });
}

/** Mueve la columna dentro de las de su mismo nivel. */
export function moverColumnaDef(def: DefinicionTablero, clave: string, direccion: -1 | 1): DefinicionTablero {
  const col = def.columnas.find((c) => c.clave === clave);
  if (!col) return def;
  const delNivel = columnasDeNivel(def, col.nivel);
  const movidas = mover(delNivel, delNivel.findIndex((c) => c.clave === clave), direccion);
  const otras = columnasDeNivel(def, col.nivel === "item" ? "sub" : "item");
  return { ...def, columnas: col.nivel === "item" ? [...movidas, ...otras] : [...otras, ...movidas] };
}

// ── Coherencia ───────────────────────────────────────────────────────────────

/** Deja la definición coherente: sin elementos de grupos que ya no están, sin subelementos huérfanos y sin valores de columnas que ya no existen. */
export function podarDefinicion(def: DefinicionTablero): DefinicionTablero {
  const grupos = new Set(def.grupos.map((g) => g.clave));
  const nivelDe = new Map(def.columnas.map((c) => [c.clave, c.nivel]));
  const items = def.elementos.filter((e) => !e.padre && e.grupo !== null && grupos.has(e.grupo));
  const claveItems = new Set(items.map((e) => e.clave));
  const subs = def.elementos.filter((e) => e.padre && claveItems.has(e.padre));
  const limpiar = (e: (typeof def.elementos)[number]) => {
    const nivel = e.padre ? "sub" : "item";
    return { ...e, valores: Object.fromEntries(Object.entries(e.valores).filter(([k]) => nivelDe.get(k) === nivel)) };
  };
  // Los items siempre van antes que sus subelementos.
  return { ...def, elementos: [...items.map(limpiar), ...subs.map(limpiar)] };
}

/** El primer problema de una estructura (rol repetido, tipo desconocido, grupo sin título…), o null si está bien. */
export function errorEstructura(def: DefinicionTablero): string | null {
  if (!def.grupos.length) return "La plantilla necesita al menos un grupo.";
  if (def.grupos.some((g) => !g.titulo.trim())) return "Todos los grupos necesitan un título.";
  if (def.grupos.some((g) => g.fase !== null && !(FASES_VALOR as readonly string[]).includes(g.fase as FaseValor))) return "Fase de grupo desconocida.";
  const columnas = definicionAColumnas(def);
  for (const c of columnas) {
    if (!c.titulo.trim()) return "Todas las columnas necesitan un título.";
    if (!tipoColumna(c.tipo)) return `La columna «${c.titulo}» tiene un tipo desconocido.`;
    const e = errorColumna({ tipo: c.tipo, rol: c.rol, nivel: c.nivel, id: c.id, config: c.config }, columnas);
    if (e) return `Columna «${c.titulo}»: ${e}`;
  }
  return null;
}
