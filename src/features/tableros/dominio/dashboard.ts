// El dashboard COMPLETO leído de Supabase (preparación de la Fase 6). Lógica PURA:
//   · personasAHrItems: el directorio (`personas`) con la forma del board Directorio RH de Monday,
//     para que los procesadores de la app (nombres por correo, roster de desarrollo…) no cambien.
//   · soloLoDeMonday: el filtro de la convivencia (hoy no filtra nada: ningún tablero se sincroniza).

import type { MondayColumnValue, MondayItem } from "@/types";
import type { TableroCompleto } from "./tablero";

// ── Directorio: personas → items del board Directorio RH ─────────────────────

export interface PersonaRh {
  id: string;
  nombre: string;
  email: string | null;
  grupo: string | null;
  rol: string | null;
  tld: string | null;
  hrsMes: number | null;
  activo: boolean;
  mondayItemId: string | null;
}

/** Qué dato de la persona va en cada columna del Directorio RH (por el TÍTULO de la columna). */
const CAMPO_POR_TITULO: Record<string, (p: PersonaRh) => string | null> = {
  email: (p) => p.email,
  role: (p) => p.rol,
  tld: (p) => p.tld,
  "hrs mes": (p) => (p.hrsMes === null ? null : String(p.hrsMes)),
  status: (p) => (p.activo ? "Active" : "Inactive"),
};

/**
 * El directorio con la forma de los items del board Directorio RH (mismos ids de columna, que
 * salen de `columnasRh`: id → título). Lo que el directorio no guarda (p. ej. «RH ID») va vacío.
 */
export function personasAHrItems(personas: PersonaRh[], columnasRh: Record<string, { title: string }>): MondayItem[] {
  const columnas = Object.entries(columnasRh).filter(([id]) => id !== "name");
  return [...personas]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
    .map((p) => ({
      id: p.mondayItemId ?? p.id,
      name: p.nombre,
      email: null,
      group: { title: p.grupo ?? "" },
      column_values: columnas.map(([id, c]): MondayColumnValue => ({
        id, text: CAMPO_POR_TITULO[c.title.trim().toLowerCase()]?.(p) ?? null, column: { title: c.title },
      })),
    }));
}

/** Convivencia con Monday: mientras un tablero se sincroniza con Monday, a las páginas de la app (Control Tower,
 *  Players, Portafolio…) solo llega lo que VIENE de Monday. Lo que se crea aquí mientras tanto (p. ej. una
 *  Iniciativa de prueba) no cuenta en ninguna métrica hasta el corte, cuando el tablero deja de sincronizarse
 *  y pasa a ser la fuente. Un tablero que no se sincroniza se lee completo. */
export function soloLoDeMonday<T extends Pick<TableroCompleto, "tablero" | "elementos">>(t: T): T {
  if (!t.tablero.sincronizaMonday) return t;
  return { ...t, elementos: t.elementos.filter((e) => !!e.mondayItemId) };
}
