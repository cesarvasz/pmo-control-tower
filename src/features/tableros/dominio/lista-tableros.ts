// La lista de la pestaña Tableros: orden numérico, buscador por nombre o código y de qué depende cada tablero. Lógica PURA.

import { contieneTexto } from "./personas";

type TableroDeLista = { nombre: string; codigo: string | null; sincronizaMonday?: boolean };

/** El número del tablero: el primero que aparece en su código («PM-010» → 10) o, sin código, en su nombre («PM-022 Legacy» → 22). */
export function numeroDeTablero(t: Pick<TableroDeLista, "nombre" | "codigo">): number | null {
  const m = /\d+/.exec(t.codigo?.trim() || t.nombre);
  return m ? Number(m[0]) : null;
}

/** En orden numérico (PM-001, PM-002 … PM-2707); los que no tienen número, al final por nombre. No cambia la lista original. */
export function ordenarTableros<T extends Pick<TableroDeLista, "nombre" | "codigo">>(lista: T[]): T[] {
  return [...lista].sort((a, b) => {
    const na = numeroDeTablero(a), nb = numeroDeTablero(b);
    if (na !== nb) return na === null ? 1 : nb === null ? -1 : na - nb;
    return a.nombre.localeCompare(b.nombre, "es", { numeric: true });
  });
}

/** Los que tienen `busca` en su nombre o su código (sin importar mayúsculas, tildes ni guiones: «pm 10» encuentra «PM-010»). */
export function buscarTableros<T extends Pick<TableroDeLista, "nombre" | "codigo">>(lista: T[], busca: string): T[] {
  const q = busca.trim();
  if (!q) return lista;
  // Sin espacios, guiones ni ceros a la izquierda de un número: «PM-010» y «pm 10» quedan «pm10» («2707» no cambia).
  const compacto = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(?<!\d)0+(?=\d)/g, "");
  const qc = compacto(q);
  return lista.filter((t) => contieneTexto(`${t.codigo ?? ""} ${t.nombre}`, q) || (!!qc && compacto(`${t.codigo ?? ""}${t.nombre}`).includes(qc)));
}

/** ¿Todavía depende de Monday? Sí mientras se sincroniza con su board de Monday; si no (nació en la app o ya se cortó), depende solo de la app. */
export const dependeDeMonday = (t: Pick<TableroDeLista, "sincronizaMonday">): boolean => !!t.sincronizaMonday;

// ── Filtros de la lista ──────────────────────────────────────────────────────

/** De qué depende: todos, solo los que aún se sincronizan con Monday (línea roja) o solo los 100 % de la app (línea verde). */
export type FiltroDependencia = "todos" | "monday" | "app";

export function filtrarPorDependencia<T extends Pick<TableroDeLista, "sincronizaMonday">>(lista: T[], filtro: FiltroDependencia): T[] {
  if (filtro === "todos") return lista;
  return lista.filter((t) => dependeDeMonday(t) === (filtro === "monday"));
}

type TableroConBoard = { id: string; mondayBoardId?: string | null };

/** Lo que el dashboard sabe de cada board de proyecto (ProjBoard): PM, CKU, Sponsor y Estrategia (estos tres, de su iniciativa). */
export type RolesDeBoard = { pm: string; cku?: string; sponsor?: string; estrategia?: string };

/** Los nombres de una celda de personas («A, B» → [A, B]), sin vacíos ni repetidos. */
const nombres = (s: string | undefined): string[] => [...new Set((s ?? "").split(",").map((p) => p.trim()).filter(Boolean))];

/** PM, CKU(s), Sponsor y Estrategia de un tablero de proyecto según el dashboard (`porBoard`: id de board → sus roles, lo mismo que muestra Control
 *  Tower). El board de un proyecto traído de Monday es su id de Monday; el de uno nacido en la app, su propio id. Un tablero que no es
 *  de un proyecto (PML, libre) no tiene ninguno. */
export function rolesDeTablero(t: TableroConBoard, porBoard: ReadonlyMap<string, RolesDeBoard>): { pms: string[]; ckus: string[]; sponsors: string[]; estrategia: string } {
  const r = porBoard.get(t.mondayBoardId ?? t.id) ?? porBoard.get(t.id);
  return { pms: nombres(r?.pm), ckus: nombres(r?.cku), sponsors: nombres(r?.sponsor), estrategia: r?.estrategia?.trim() ?? "" };
}

/** Los PM de un tablero de proyecto (varios PM se separan). */
export const pmsDeTablero = (t: TableroConBoard, porBoard: ReadonlyMap<string, RolesDeBoard>): string[] => rolesDeTablero(t, porBoard).pms;

/** Los PM que aparecen en la lista, en orden alfabético (para el filtro). */
export function pmsDeLaLista(lista: TableroConBoard[], porBoard: ReadonlyMap<string, RolesDeBoard>): string[] {
  return [...new Set(lista.flatMap((t) => pmsDeTablero(t, porBoard)))].sort((a, b) => a.localeCompare(b, "es"));
}

/** Solo los tableros de ese PM (vacío = todos; un tablero sin PM, como PML o uno libre, solo sale con «todos»). */
export function filtrarPorPm<T extends TableroConBoard>(lista: T[], pm: string, porBoard: ReadonlyMap<string, RolesDeBoard>): T[] {
  if (!pm) return lista;
  return lista.filter((t) => pmsDeTablero(t, porBoard).includes(pm));
}

// ── Archivados de la lista (2026-12-21) ──────────────────────────────────────

/** ¿Lo archivó un Admin de la lista? (sigue en el dashboard y las métricas; solo no se lista). */
export const estaArchivado = (t: { ocultoAt?: string | null }): boolean => !!t.ocultoAt;

/** La lista normal deja fuera los archivados; con `verArchivados`, solo los archivados (para revisarlos o desarchivarlos). */
export function filtrarPorArchivo<T extends { ocultoAt?: string | null }>(lista: T[], verArchivados: boolean): T[] {
  return lista.filter((t) => estaArchivado(t) === verArchivados);
}
