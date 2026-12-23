// src/lib/enlacesTableros.ts
// Enlaces a Tableros desde otras pantallas (Control Tower, la campanita). Antes iban a /portafolio → «Iniciativas» / «PML», página
// quitada el 2026-12-23. Puro.

/** La pestaña Iniciativas de /tableros con ese PM ya elegido en el filtro. */
export function enlaceIniciativasDePm(pm: string): string {
  return `/tableros?pestana=iniciativas&pm=${encodeURIComponent(pm)}`;
}

/** El tablero del PML abierto (lo resuelve la lista de /tableros cuando llega). */
export const ENLACE_PML = "/tableros?pml=1";
