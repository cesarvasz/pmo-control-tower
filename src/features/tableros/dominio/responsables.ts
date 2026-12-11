// Responsable PRINCIPAL y SECUNDARIOS (2026-12-11). Lógica PURA.
//
// La columna Responsable (rol «responsable», tipo persona con varias personas) guarda una lista ORDENADA: la PRIMERA persona es el principal
// (la única que se ve en la celda) y las demás son secundarias. No hay otro campo: el orden de la lista es la regla.
// El costo cuenta a todas (cada una cobra su costo por hora, ver costo-horas.ts); «solo lo mío» también las incluye.

const limpiar = (ids: unknown): string[] => [...new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && !!x) : [])];

/** El responsable principal (el primero), o null si no hay. */
export const principalDe = (ids: unknown): string | null => limpiar(ids)[0] ?? null;

/** Los secundarios: todos menos el principal. */
export const secundariosDe = (ids: unknown): string[] => limpiar(ids).slice(1);

/** Cambia el principal. El nuevo deja de ser secundario (si lo era) y el anterior sale (se reemplaza, no se baja a secundario). null = sin principal: la lista queda vacía. */
export function conPrincipal(ids: unknown, nuevo: string | null): string[] {
  if (!nuevo) return [];
  return [nuevo, ...secundariosDe(ids).filter((x) => x !== nuevo)];
}

/** Cambia los secundarios (sin repetir al principal). Sin principal no hay secundarios: queda vacío. */
export function conSecundarios(ids: unknown, secundarios: unknown): string[] {
  const p = principalDe(ids);
  return p ? [p, ...limpiar(secundarios).filter((x) => x !== p)] : [];
}

/**
 * Pone a las personas de un ROL como principal (la primera del rol) y conserva los secundarios que ya tenía.
 * Si el rol trae varias personas (p. ej. dos CKU), todas quedan al frente. Sin personas del rol, la lista no cambia.
 */
export function conRol(actual: unknown, delRol: string[]): string[] {
  const rol = limpiar(delRol);
  if (!rol.length) return limpiar(actual);
  return [...rol, ...secundariosDe(actual).filter((x) => !rol.includes(x))];
}

/** ¿Cambió el principal entre dos valores? (elegir a mano otro principal saca al elemento del rol; tocar solo los secundarios no.) */
export const cambioElPrincipal = (antes: unknown, despues: unknown): boolean => principalDe(antes) !== principalDe(despues);
