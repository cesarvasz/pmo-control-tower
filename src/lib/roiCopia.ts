// src/lib/roiCopia.ts
// Cuándo /roi se actualiza sola. Cada Apps Script de ROI rehace su copia cada 30 min, así que lo que llega de la fuente tiene
// a lo más ~30 min (`generado`). El servidor sirve al instante su última copia aunque tenga horas (lib/roiConCache): si la que
// llegó a la página es más vieja que esto, la página pide lo último a la fuente una vez, sin quitar lo que ya se ve.

// Sin importar cacheServidor: ese módulo es solo del servidor y este lo usa la página.

export const COPIA_VIEJA_MS = 45 * 60_000;

export function copiaVieja(generado: string | undefined, ahora: number): boolean {
  const t = generado ? Date.parse(generado) : NaN;
  return Number.isFinite(t) && ahora - t > COPIA_VIEJA_MS;
}
