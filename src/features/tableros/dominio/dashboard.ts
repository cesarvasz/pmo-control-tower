// El dashboard COMPLETO leído de Supabase (preparación de la Fase 6). Lógica PURA:
//   · personasAHrItems: el directorio (`personas`) con la forma del board Directorio RH de Monday,
//     para que los procesadores de la app (nombres por correo, roster de desarrollo…) no cambien.

import type { MondayColumnValue, MondayItem } from "@/types";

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

/** Las columnas del board Directorio RH de Monday (id → título), en su orden. Los procesadores leen por estos ids (p. ej.
 *  RH_EMAIL_COL y RH_ROLE_COL en lib/dashboardData). Fijas desde 2026-12-22 (antes se leían de la copia de Monday). */
export const COLUMNAS_RH: Record<string, { title: string }> = {
  status: { title: "Status" }, email_mkz5qg4v: { title: "Email" }, numeric_mkze8mf7: { title: "Hrs Mes" },
  dropdown_mkz53tjj: { title: "Role" }, dropdown_mkzhm49h: { title: "TLD" }, pulse_id_mkz5p0r6: { title: "RH ID" },
};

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
export function personasAHrItems(personas: PersonaRh[], columnasRh: Record<string, { title: string }> = COLUMNAS_RH): MondayItem[] {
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
