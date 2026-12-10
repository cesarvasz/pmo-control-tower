// Costo por hora por ROL del directorio. Lógica PURA: validar el costo que se escribe y armar
// la lista de roles (los que tienen personas + los que ya tienen costo) para la tablita.

export interface CostoRol {
  rol: string;
  costoHora: number;
}

export interface FilaCostoRol {
  rol: string;
  /** Personas activas del directorio con ese rol. */
  personas: number;
  /** null = sin costo asignado. */
  costoHora: number | null;
}

export const MAX_COSTO_HORA = 100000;
export const MAX_ROL = 120;

/** El rol como clave: sin espacios sobrantes ni vacío. */
export function claveRol(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/\s+/g, " ");
  return t && t.length <= MAX_ROL ? t : null;
}

/**
 * Valida el costo por hora que escribió el usuario. Vacío / null = quitar el costo (`{ costoHora: null }`).
 * Acepta número o texto con coma o punto decimal; se guarda con 2 decimales.
 */
export function validarCostoHora(v: unknown): { costoHora: number | null } | { error: string } {
  if (v === null || v === undefined || (typeof v === "string" && !v.trim())) return { costoHora: null };
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.trim().replace(",", ".")) : NaN;
  if (!Number.isFinite(n)) return { error: "El costo por hora debe ser un número" };
  if (n < 0) return { error: "El costo por hora no puede ser negativo" };
  if (n > MAX_COSTO_HORA) return { error: `El costo por hora no puede pasar de ${MAX_COSTO_HORA}` };
  return { costoHora: Math.round(n * 100) / 100 };
}

/**
 * Una fila por rol: los de las personas (activas o no) y los que ya tienen costo aunque ya nadie los use.
 * La clave es el texto exacto del rol (dos escrituras distintas del mismo rol salen como dos filas).
 */
export function filasCostosRol(personas: { rol: string | null; activo: boolean }[], costos: CostoRol[]): FilaCostoRol[] {
  const filas = new Map<string, FilaCostoRol>();
  for (const p of personas) {
    const rol = claveRol(p.rol);
    if (!rol) continue;
    const f = filas.get(rol) ?? { rol, personas: 0, costoHora: null };
    if (p.activo) f.personas += 1;
    filas.set(rol, f);
  }
  for (const c of costos) {
    const f = filas.get(c.rol) ?? { rol: c.rol, personas: 0, costoHora: null };
    f.costoHora = c.costoHora;
    filas.set(c.rol, f);
  }
  return [...filas.values()].sort((a, b) => a.rol.localeCompare(b.rol, "es"));
}
