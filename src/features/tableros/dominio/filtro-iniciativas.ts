// Filtros de la lista de Gestión de Iniciativas (pedidos del usuario 2026-12-07): por etapa (al entrar, solo Nuevas
// Iniciativas y Plan Futuro), buscar por nombre o IN-ID y elegir PM, Sponsor o CKU por nombre. Puro: la lista resuelve
// antes cada iniciativa a textos (IniParaFiltro) con los valores de sus columnas, y aquí solo se decide si pasa. La
// búsqueda no distingue mayúsculas ni tildes (ver contieneTexto).

import { esStatusAprobada } from "@/lib/ini";
import { contieneTexto } from "./personas";

// ── Grupos de la lista (por etapa del Status) ────────────────────────────────
// «Nueva Iniciativa» junta New, Meeting 1 y Meeting 2; «Aprobadas», todas las aprobadas (PM "A"/"B"/"C" y las que aún no tienen Clase); «Plan Futuro» tiene clave
// propia (para el filtro por defecto); las demás etapas son un grupo cada una, con su texto como clave; sin status = GRUPO_SIN_STATUS.

export const GRUPO_NUEVA = "nueva-iniciativa";
export const GRUPO_APROBADAS = "aprobadas";
export const GRUPO_PLAN_FUTURO = "plan-futuro";
export const GRUPO_SIN_STATUS = "sin-status";
/** Las que un Admin regresó al PM: tienen clave propia para que el PM las vea al entrar (están en los grupos por defecto). */
export const GRUPO_REGRESADA = "regresada";
const PRIMERAS = ["new", "meeting 1", "meeting 2"];
const clave = (s: string) => s.trim().toLowerCase();

/** El grupo de la lista al que va una iniciativa, según el texto de su etapa (Status). */
export function grupoDeEtapa(etapa: string): string {
  if (!etapa.trim()) return GRUPO_SIN_STATUS;
  if (PRIMERAS.includes(clave(etapa))) return GRUPO_NUEVA;
  if (esStatusAprobada(etapa)) return GRUPO_APROBADAS;
  if (clave(etapa) === "plan futuro") return GRUPO_PLAN_FUTURO;
  if (clave(etapa) === GRUPO_REGRESADA) return GRUPO_REGRESADA;
  return etapa;
}

/** Grupos que se ven al entrar (pedido del usuario 2026-12-07): las Nuevas Iniciativas y las de Plan Futuro; desde 2026-12-14 también las
 *  Regresadas (el PM tiene que verlas para volver a aprobarlas). Las demás quedan ocultas hasta que se marquen en el filtro «Etapa». */
export const GRUPOS_POR_DEFECTO = [GRUPO_NUEVA, GRUPO_REGRESADA, GRUPO_PLAN_FUTURO];

// ── Filtro ───────────────────────────────────────────────────────────────────

export interface FiltroIniciativas {
  /** Texto libre: el nombre de la iniciativa o su IN-ID. */
  busca: string;
  /** Nombre de la persona elegida en cada columna ("" = todas). */
  pm: string;
  sponsor: string;
  cku: string;
  /** Grupos (etapas) que se muestran; vacío = todos. */
  etapas: string[];
}

/** Sin ningún filtro: todas las iniciativas. */
export const FILTRO_INICIATIVAS_VACIO: FiltroIniciativas = { busca: "", pm: "", sponsor: "", cku: "", etapas: [] };
/** Con el que abre la lista: solo Nuevas Iniciativas y Plan Futuro. */
export const FILTRO_INICIATIVAS_POR_DEFECTO: FiltroIniciativas = { ...FILTRO_INICIATIVAS_VACIO, etapas: GRUPOS_POR_DEFECTO };

/** ¿Hay algún filtro puesto (incluido el de etapas por defecto)? */
export const hayFiltroIniciativas = (f: FiltroIniciativas): boolean =>
  !!f.busca.trim() || !!f.pm || !!f.sponsor || !!f.cku || f.etapas.length > 0;

/** ¿El filtro es distinto del de entrada? (para mostrar «Quitar filtros», que vuelve al de entrada). */
export function difiereDelPorDefecto(f: FiltroIniciativas): boolean {
  const d = FILTRO_INICIATIVAS_POR_DEFECTO;
  const mismasEtapas = f.etapas.length === d.etapas.length && d.etapas.every((g) => f.etapas.includes(g));
  return !!f.busca.trim() || !!f.pm || !!f.sponsor || !!f.cku || !mismasEtapas;
}

/** Una iniciativa resuelta a textos: su nombre, su IN-ID, su grupo (etapa) y los nombres de las personas de cada columna. */
export interface IniParaFiltro {
  nombre: string;
  iniId: string;
  /** Ver grupoDeEtapa. */
  grupo: string;
  pm: string[];
  sponsor: string[];
  cku: string[];
}

export type ColumnaPersonaIni = "pm" | "sponsor" | "cku";

/** ¿La iniciativa pasa el filtro? Con una persona elegida, basta con que sea UNA de las de esa columna. */
export function pasaFiltroIniciativas(i: IniParaFiltro, f: FiltroIniciativas): boolean {
  if (f.etapas.length && !f.etapas.includes(i.grupo)) return false;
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
