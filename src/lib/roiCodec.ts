// src/lib/roiCodec.ts
// Decodificador de la hoja ROI 003 (puro, sin I/O): lo usan el servidor (lib/roi.ts, para las métricas) y el navegador
// (/roi). La hoja viaja CODIFICADA hasta el navegador (~5 MB en vez de los ~26 MB de filas) y se expande allá con esta
// misma función, así que las filas son idénticas de los dos lados.

import type { RoiRow, RoiPayload } from "@/types";

const p2 = (n: number) => String(n).padStart(2, "0");

/**
 * Segundos → "yyyy-MM-ddTHH:mm:ss".
 *
 * El script empaqueta los componentes LOCALES de la hoja dentro de un Date.UTC,
 * así que se desempaquetan con getUTC* para recuperar la misma hora de pared.
 * El número nunca fue un instante real: es hora de pared codificada, y por eso
 * el resultado no depende de la zona horaria del servidor que lo decodifique.
 */
export function fechaDesdeSegundos(epoca: number, seg: number | null): string {
  if (seg == null) return "";
  const d = new Date(epoca + seg * 1000);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}` +
    `T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}

/**
 * Columnas de fecha que el Apps Script de 003 aún no declara en su COLS_FECHA:
 * viajan como columna «libre», y una celda con fecha llega como SEGUNDOS desde la
 * época (el script convierte todo Date con aSegundos). Aquí se decodifican igual
 * que las demás fechas; si la celda era texto ("2025-08-27 10:39:06") pasa tal
 * cual y parseFecha la entiende. Si algún día se agregan a COLS_FECHA del script,
 * llegan por `fechas` y esto deja de aplicar solo.
 */
const FECHAS_LIBRES = ["Solicitud"];

/** Reconstruye las filas de la hoja a partir del payload codificado. */
export function decodificar(p: RoiPayload): RoiRow[] {
  const { epoca, libres = [], textos = [], fechas = [], dicc = {}, filas = [] } = p;
  const nLibres = libres.length, nTextos = textos.length;

  return filas.map((f) => {
    const row: Record<string, string> = {};
    libres.forEach((c, i) => {
      const v = f[i];
      row[c] = FECHAS_LIBRES.includes(c) && typeof v === "number" ? fechaDesdeSegundos(epoca, v) : String(v ?? "");
    });
    textos.forEach((c, i) => {
      const k = f[nLibres + i];
      row[c] = (typeof k === "number" ? dicc[c]?.[k] : undefined) ?? "";
    });
    fechas.forEach((c, i) => {
      const v = f[nLibres + nTextos + i];
      row[c] = fechaDesdeSegundos(epoca, typeof v === "number" ? v : null);
    });
    return row as unknown as RoiRow;
  });
}
