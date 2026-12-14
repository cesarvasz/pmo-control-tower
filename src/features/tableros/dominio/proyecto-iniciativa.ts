// Proyecto que nace de una Iniciativa aprobada (2026-12-09): el código que le toca y cómo se arma su tablero a partir de la plantilla.
// Lógica PURA; lo que toca la base vive en datos/proyecto-iniciativa.ts.

import { esPlantillaLite } from "@/lib/proj";
import type { DefinicionTablero } from "./definicion";

/** El número de un código «PM-017» (o de un nombre «PM-017 Impala», «PM 17»); null si no trae ninguno. */
export function numeroPM(texto: string | null | undefined): number | null {
  const m = (texto ?? "").trim().match(/^PM[-\s]?0*(\d{1,4})(?!\d)/i);
  return m ? Number(m[1]) : null;
}

/**
 * Serie de los proyectos que nacen de una iniciativa (pedido 2026-12-14): «PM-27» + número de 2 dígitos (PM-2701, PM-2702…).
 * Los códigos anteriores (PM-001…PM-027) quedan como están y no cuentan para esta serie.
 */
export const SERIE_PM = 27;
const BASE_SERIE = SERIE_PM * 100;

/** El siguiente código libre de la serie: el que sigue al mayor PM-27XX ya usado (en tableros, en boards de Monday y en el Project ID de las iniciativas); PM-2701 si no hay ninguno. */
export function siguienteCodigoPM(usados: (string | null | undefined)[]): string {
  const mayor = usados.reduce<number>((m, t) => {
    const n = numeroPM(t);
    return n !== null && n > BASE_SERIE && n < BASE_SERIE + 100 ? Math.max(m, n) : m;
  }, BASE_SERIE);
  return `PM-${mayor + 1}`;
}

/**
 * Valida un código que un Admin escribe a mano en vez del sugerido: «PM-» + 3 o 4 dígitos, que no esté ya en uso (el mismo número no se repite aunque
 * cambie el relleno de ceros). Devuelve el código normalizado en mayúsculas o el motivo.
 */
export function validarCodigoPM(texto: unknown, usados: (string | null | undefined)[]): { ok: true; codigo: string } | { ok: false; error: string } {
  const m = (typeof texto === "string" ? texto : "").trim().match(/^PM[-\s]?(\d{3,4})$/i);
  if (!m) return { ok: false, error: "El código debe verse así: PM-2705 (PM- y 3 o 4 dígitos)" };
  const codigo = `PM-${m[1]}`;
  if (usados.some((u) => numeroPM(u) === Number(m[1]))) return { ok: false, error: `El código ${codigo} ya está en uso` };
  return { ok: true, codigo };
}

/**
 * La definición de la plantilla lista para crear el proyecto. Si el tablero NO es de la 3ª plantilla (VALOR Lite), el PM de un proyecto sale
 * del Responsable de sus elementos, así que a los elementos de la plantilla sin Responsable se les pone el PM de la iniciativa. En un
 * tablero Lite (grupos «V | Valuación»…) el PM sale de la iniciativa, y el Responsable de cada elemento se deja como está.
 */
export function definicionDeProyecto(def: DefinicionTablero, pm: string[]): DefinicionTablero {
  if (!pm.length || esPlantillaLite(def.grupos.map((g) => ({ grupo: g.titulo })))) return def;
  const responsable = def.columnas.find((c) => c.nivel === "item" && c.rol === "responsable" && c.tipo === "persona");
  if (!responsable) return def;
  return {
    ...def,
    elementos: def.elementos.map((e) => {
      if (e.padre || e.responsableRol) return e; // el de un rol lo resuelve definicionConRoles (no se le pone el PM si falta su persona)
      const actual = e.valores[responsable.clave];
      return Array.isArray(actual) && actual.length ? e : { ...e, valores: { ...e.valores, [responsable.clave]: pm } };
    }),
  };
}
