// Filtros de la lista de Gestión de Iniciativas (pedido del usuario 2026-12-07): buscar por nombre o IN-ID y elegir PM,
// Sponsor o CKU por nombre. Puro: la lista resuelve antes cada iniciativa a textos (IniParaFiltro) con los valores de
// sus columnas, y aquí solo se decide si pasa. La búsqueda no distingue mayúsculas ni tildes (ver contieneTexto).

import { contieneTexto } from "./personas";

export interface FiltroIniciativas {
  /** Texto libre: el nombre de la iniciativa o su IN-ID. */
  busca: string;
  /** Nombre de la persona elegida en cada columna ("" = todas). */
  pm: string;
  sponsor: string;
  cku: string;
}

export const FILTRO_INICIATIVAS_VACIO: FiltroIniciativas = { busca: "", pm: "", sponsor: "", cku: "" };

export const hayFiltroIniciativas = (f: FiltroIniciativas): boolean =>
  !!f.busca.trim() || !!f.pm || !!f.sponsor || !!f.cku;

/** Una iniciativa resuelta a textos: su nombre, su IN-ID y los nombres de las personas de cada columna. */
export interface IniParaFiltro {
  nombre: string;
  iniId: string;
  pm: string[];
  sponsor: string[];
  cku: string[];
}

export type ColumnaPersonaIni = "pm" | "sponsor" | "cku";

/** ¿La iniciativa pasa el filtro? Con una persona elegida, basta con que sea UNA de las de esa columna. */
export function pasaFiltroIniciativas(i: IniParaFiltro, f: FiltroIniciativas): boolean {
  if (f.busca.trim() && !contieneTexto(i.nombre, f.busca) && !contieneTexto(i.iniId, f.busca)) return false;
  return (["pm", "sponsor", "cku"] as const).every((k) => !f[k] || i[k].includes(f[k]));
}

/** Los nombres que se ofrecen en el selector de una columna: los que aparecen en las iniciativas, sin repetir, en orden alfabético. */
export function opcionesPersona(lista: IniParaFiltro[], columna: ColumnaPersonaIni): string[] {
  const nombres = new Set<string>();
  for (const i of lista) for (const n of i[columna]) if (n.trim()) nombres.add(n.trim());
  return [...nombres].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));
}

/** Nombres de una celda de persona: un arreglo de ids se traduce con `nombrePorId`; un texto («Ana, Luis») se parte por comas. */
export function nombresDeCelda(valor: unknown, texto: string, nombrePorId: (id: string) => string | undefined): string[] {
  if (Array.isArray(valor)) {
    return valor.map((id) => (typeof id === "string" ? nombrePorId(id) : undefined)).filter((n): n is string => !!n && !!n.trim());
  }
  return texto.split(",").map((s) => s.trim()).filter(Boolean);
}
