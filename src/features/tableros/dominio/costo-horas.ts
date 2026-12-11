// Costo calculado de un elemento = horas × costo por hora del rol de CADA persona asignada (Directorio → «Costo Hora»): el principal y los secundarios suman.
// Lógica PURA; la usa calcularTablero para la columna «Costo por horas».

/**
 * @param horas   las horas del elemento (columna con rol «Esfuerzo real»); null = sin horas.
 * @param tarifas el costo por hora de cada Responsable (null / undefined = su rol no tiene costo o no tiene rol).
 * Con varios Responsables (principal + secundarios, 2026-12-11) cada uno cobra las mismas horas: se SUMAN sus costos por hora (antes se promediaban). Si alguno no tiene costo, el resultado queda vacío
 * (no se inventa un costo): el Directorio es donde se completa. Sin Responsable, también vacío.
 */
export function costoPorHoras(horas: unknown, tarifas: (number | null | undefined)[]): number | null {
  if (typeof horas !== "number" || !Number.isFinite(horas) || horas < 0) return null;
  if (!tarifas.length || tarifas.some((t) => typeof t !== "number" || !Number.isFinite(t))) return null;
  const porHora = (tarifas as number[]).reduce((a, b) => a + b, 0);
  return Math.round(horas * porHora * 100) / 100;
}
