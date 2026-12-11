// Proyecto que nace de una Iniciativa aprobada (2026-12-09): el código que le toca y cómo se arma su tablero a partir de la plantilla.
// Lógica PURA; lo que toca la base vive en datos/proyecto-iniciativa.ts.

import { esPlantillaLite } from "@/lib/proj";
import type { DefinicionTablero } from "./definicion";

/** El número de un código «PM-017» (o de un nombre «PM-017 Impala», «PM 17»); null si no trae ninguno. */
export function numeroPM(texto: string | null | undefined): number | null {
  const m = (texto ?? "").trim().match(/^PM[-\s]?0*(\d{1,4})(?!\d)/i);
  return m ? Number(m[1]) : null;
}

/** El siguiente código libre: «PM-» + 3 dígitos, después del mayor que ya existe (en tableros, en boards de Monday y en el Project ID de las iniciativas). */
export function siguienteCodigoPM(usados: (string | null | undefined)[]): string {
  const mayor = usados.reduce<number>((m, t) => Math.max(m, numeroPM(t) ?? 0), 0);
  return `PM-${String(mayor + 1).padStart(3, "0")}`;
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
