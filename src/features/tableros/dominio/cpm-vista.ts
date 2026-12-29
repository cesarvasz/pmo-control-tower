// Página /cpm (2026-12-29): el Status Card de los proyectos, según quién entra. Módulo PURO (cliente y servidor).
//  · Admin (acción prioridades_ver_todas): todos los proyectos, completos.
//  · Sponsor: los proyectos de SUS prioridades, completos.
//  · CKU (cualquier persona que sea el Responsable de un entregable): solo los proyectos donde tiene entregables, y de
//    ellos únicamente SUS entregables (los items de Lanzamiento donde es el Responsable) con sus actividades.
// Quien es las dos cosas ve completo lo de su prioridad y, en los demás proyectos, solo sus entregables.

/** Un proyecto que el usuario puede ver. `boardId` = el id con que el dashboard conoce el proyecto. */
export interface ProyectoCpm {
  boardId: string;
  codigo: string;
  /** true = el proyecto completo (Sponsor); false = solo los items de `entregables`. */
  completo: boolean;
  /** Ids (del dashboard) de los items que el usuario ve cuando el proyecto no es completo. */
  entregables: string[];
}

export interface AlcanceCpm {
  /** true = todos los proyectos, completos (`proyectos` va vacío). */
  todas: boolean;
  proyectos: ProyectoCpm[];
}

/** Junta lo del Sponsor (proyectos completos) con lo del CKU (entregables sueltos): un proyecto completo gana sobre sus entregables. */
export function armarAlcanceCpm(
  sponsor: { boardId: string; codigo: string }[],
  cku: { boardId: string; codigo: string; entregables: string[] }[],
): ProyectoCpm[] {
  const por = new Map<string, ProyectoCpm>();
  for (const c of cku) {
    const antes = por.get(c.boardId);
    por.set(c.boardId, { boardId: c.boardId, codigo: c.codigo, completo: false, entregables: [...new Set([...(antes?.entregables ?? []), ...c.entregables])] });
  }
  for (const s of sponsor) por.set(s.boardId, { boardId: s.boardId, codigo: s.codigo, completo: true, entregables: [] });
  return [...por.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true }));
}

/** Los items del proyecto que el usuario ve: todos si es completo; si no, solo sus entregables. */
export function itemsVisiblesCpm<T extends { id: string }>(items: T[], p: Pick<ProyectoCpm, "completo" | "entregables">): T[] {
  if (p.completo) return items;
  const ids = new Set(p.entregables);
  return items.filter((it) => ids.has(it.id));
}
