// Costo calculado de un elemento = horas ingresadas a mano × costo por hora del rol de su Responsable (Directorio → «Costo Hora»).
// Lógica PURA; la usa calcularTablero para la columna «Costo por horas».

/**
 * @param horas   las horas del elemento (columna con rol «Esfuerzo real»); null = sin horas.
 * @param tarifas el costo por hora de cada Responsable (null / undefined = su rol no tiene costo o no tiene rol).
 * Con varios Responsables se promedian sus costos por hora. Si alguno no tiene costo, el resultado queda vacío
 * (no se inventa un costo): el Directorio es donde se completa. Sin Responsable, también vacío.
 */
export function costoPorHoras(horas: unknown, tarifas: (number | null | undefined)[]): number | null {
  if (typeof horas !== "number" || !Number.isFinite(horas) || horas < 0) return null;
  if (!tarifas.length || tarifas.some((t) => typeof t !== "number" || !Number.isFinite(t))) return null;
  const promedio = (tarifas as number[]).reduce((a, b) => a + b, 0) / tarifas.length;
  return Math.round(horas * promedio * 100) / 100;
}
