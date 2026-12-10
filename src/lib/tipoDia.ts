// Qué tipo de día es una fecha, solo para pintarla (azul = fin de semana, rojo = festivo). Lógica PURA; los festivos vienen de lib/holidays.ts.
// El festivo manda sobre el fin de semana (un Sábado Santo es rojo).

import { HOLIDAY_SET } from "@/lib/holidays";

export type TipoDia = "festivo" | "finde" | null;

/** Tipo de un día `yyyy-mm-dd`; una fecha inválida no es nada. */
export function tipoDeDia(iso: string | null | undefined, asuetos: ReadonlySet<string> = HOLIDAY_SET): TipoDia {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return null;
  if (asuetos.has(m[0])) return "festivo";
  const dia = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay();
  return dia === 0 || dia === 6 ? "finde" : null;
}

/** Tipo de un rango por sus dos extremos: si alguno es festivo, festivo; si no, y alguno es fin de semana, fin de semana. */
export function tipoDeExtremos(desde: string | null | undefined, hasta: string | null | undefined, asuetos: ReadonlySet<string> = HOLIDAY_SET): TipoDia {
  const tipos = [tipoDeDia(desde, asuetos), tipoDeDia(hasta, asuetos)];
  return tipos.includes("festivo") ? "festivo" : tipos.includes("finde") ? "finde" : null;
}
