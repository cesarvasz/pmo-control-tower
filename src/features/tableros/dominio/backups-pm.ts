// Backup de PM (2026-12-21). Lógica PURA.
//
// Un PM elige a otro PM como su backup (por PM, no por iniciativa; puede tener más de uno). El backup ve y edita todas las iniciativas
// del PM como si fuera él (lo cubre en vacaciones o ausencias). No cambia quién es el PM ni a quién se le miden: eso lo hace el motor de
// permisos (permisos.ts, «solo lo mío» con cubreA), aquí solo van las reglas de quién elige y a quién.

export interface PmDeLaLista { id: string; nombre: string }

/** ¿Puede cambiar los backups de este PM? Un Admin, los de cualquiera; un PM, solo los suyos. */
export function puedeElegirBackups(u: { esAdmin: boolean; personaId: string | null }, pmPersonaId: string, pms: PmDeLaLista[]): boolean {
  if (!pms.some((p) => p.id === pmPersonaId)) return false;
  return u.esAdmin || u.personaId === pmPersonaId;
}

/** Los backups pedidos, limpios: solo PM de la lista, sin repetir y sin el PM mismo. Lanza si alguno no es PM. */
export function validarBackups(pmPersonaId: string, pedidos: unknown, pms: PmDeLaLista[]): string[] {
  if (!Array.isArray(pedidos)) throw new Error("backups debe ser una lista");
  const validos = new Set(pms.map((p) => p.id));
  const limpios = [...new Set(pedidos.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()))];
  const malos = limpios.filter((x) => !validos.has(x));
  if (malos.length) throw new Error("Solo se puede elegir de backup a otro PM");
  return limpios.filter((x) => x !== pmPersonaId);
}

/** Texto corto para el botón: «Backup: Luis Aguilar» / «Backups: Luis, David» / «Sin backup». */
export function textoBackups(ids: string[], pms: PmDeLaLista[]): string {
  const nombres = ids.map((id) => pms.find((p) => p.id === id)?.nombre).filter((n): n is string => !!n);
  if (!nombres.length) return "Sin backup";
  if (nombres.length === 1) return `Backup: ${nombres[0]}`;
  return `Backups: ${nombres.map((n) => n.split(" ")[0]).join(", ")}`;
}
