// Backup de PM POR PROYECTO O POR INICIATIVA (2026-12-23; antes, del 2026-12-21, era general: por PM). Lógica PURA.
//
// Cada tablero de proyecto y cada iniciativa tiene su botón «Backup»: el PM de eso (o un Admin) elige a otro PM, y ese backup ve y edita
// ESE proyecto o ESA iniciativa como si fuera el PM (lo cubre en vacaciones o ausencias). Uno por cada uno. No cambia quién es el PM ni a
// quién se le miden: eso lo hace el motor de permisos (permisos.ts, con backupTableros / backupElementos); aquí van las reglas de quién
// elige y a quién.

export interface PmDeLaLista { id: string; nombre: string }

/** Lo que tiene backup: un tablero de proyecto o una iniciativa (item del tablero de Iniciativas). */
export type ObjetivoBackup = { tipo: "tablero"; id: string } | { tipo: "elemento"; id: string };

/** Los backups guardados: tablero → persona y iniciativa → persona. */
export interface MapaBackups { tableros: Record<string, string>; elementos: Record<string, string> }

/** Quien asigna, como lo ve el motor de permisos. */
export interface QuienAsigna { esAdmin: boolean; personaId: string | null; pmDe?: string[] }

/** ¿Puede cambiar el backup de este proyecto? Un Admin, el de cualquiera; un PM, el de los proyectos donde es el PM (no el backup). */
export function puedeAsignarBackupTablero(u: QuienAsigna, tableroId: string): boolean {
  return u.esAdmin || !!u.pmDe?.includes(tableroId);
}

/** ¿Puede cambiar el backup de esta iniciativa? Un Admin; un PM, el de las suyas (es su responsable). */
export function puedeAsignarBackupIniciativa(u: QuienAsigna, responsables: string[]): boolean {
  return u.esAdmin || (!!u.personaId && responsables.includes(u.personaId));
}

/** El backup pedido, limpio: un PM de la lista que no sea el PM mismo (`excluir`), o null para quitarlo. Lanza si no vale. */
export function validarBackup(pedido: unknown, pms: PmDeLaLista[], excluir: string[] = []): string | null {
  if (pedido === null || pedido === undefined || pedido === "") return null;
  if (typeof pedido !== "string") throw new Error("El backup debe ser una persona");
  const id = pedido.trim();
  if (!pms.some((p) => p.id === id)) throw new Error("Solo se puede elegir de backup a otro PM");
  if (excluir.includes(id)) throw new Error("El PM no puede ser su propio backup");
  return id;
}

/** El backup de un proyecto o una iniciativa (persona), o null. */
export function backupDe(mapa: MapaBackups | null | undefined, o: ObjetivoBackup): string | null {
  if (!mapa) return null;
  return (o.tipo === "tablero" ? mapa.tableros[o.id] : mapa.elementos[o.id]) ?? null;
}

/** Nombre del PM en la lista ("" si ya no es PM). */
export function nombrePm(id: string | null, pms: PmDeLaLista[]): string {
  return id ? pms.find((p) => p.id === id)?.nombre ?? "" : "";
}

/** Las dos primeras palabras del nombre, para los botones y marcas chicas («Luis Aguilar Pérez» → «Luis Aguilar»). */
export function nombreCorto(nombre: string): string {
  return nombre.trim().split(/\s+/).slice(0, 2).join(" ");
}
