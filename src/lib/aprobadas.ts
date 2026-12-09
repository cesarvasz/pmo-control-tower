// Iniciativas APROBADAS para la pestaña «Aprobadas» de Calidad & Cumplimiento (2026-12-09): al aprobar una iniciativa ya no se pregunta la
// Clase; queda con el Status «Aprobada» y un Admin le asigna aquí la Clase A, B o C (el Status pasa a PM "A"/"B"/"C"). Módulo PURO.

import type { IniItem } from "@/types";

export interface FilaAprobada {
  /** Ini ID (IN-161): lo que el servidor usa para encontrar la iniciativa. */
  id: string;
  nombre: string;
  pm: string;
  cku: string;
  sponsor: string;
  beneficio: string;
  /** null = todavía sin Clase (Status «Aprobada»). */
  clase: "A" | "B" | "C" | null;
}

/** El número de un Ini ID («IN-161» → 161); -1 si no tiene. */
const numero = (id: string): number => {
  const m = /(\d+)\s*$/.exec(id);
  return m ? Number(m[1]) : -1;
};

/** Las iniciativas aprobadas: primero las que faltan por clasificar y, dentro de cada grupo, la más reciente (Ini ID mayor) arriba. */
export function filasAprobadas(ini: IniItem[]): FilaAprobada[] {
  return ini
    .filter((i) => i.estado === "APROBADA")
    .map((i): FilaAprobada => ({
      id: i.id, nombre: i.name, pm: i.pm, cku: i.cku ?? "", sponsor: i.sponsor ?? "", beneficio: i.benefit, clase: i.clase ?? null,
    }))
    .sort((a, b) => (a.clase === null ? 0 : 1) - (b.clase === null ? 0 : 1) || numero(b.id) - numero(a.id));
}

export type FiltroAprobadas = "sin-clase" | "todas" | "A" | "B" | "C";

export const pasaFiltroAprobadas = (f: Pick<FilaAprobada, "clase">, filtro: FiltroAprobadas): boolean =>
  filtro === "todas" || (filtro === "sin-clase" ? f.clase === null : f.clase === filtro);
