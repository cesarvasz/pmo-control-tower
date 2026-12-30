// src/lib/responsablesCku.ts
// El responsable de cada fila del CPM (el Status Card), con lo que es de un CKU resaltado (2026-12-30, pedido del usuario: una
// columna «Responsible» junto al Status, «para que se sepa cuáles son para el CKU»). Es CKU quien tiene «CKU» en su Role del
// Directorio RH (puede tener varios: «CKU, DEV»). El texto de la columna Responsible trae los nombres separados por coma.
// Módulo PURO.

import type { DirectorioEntry } from "@/types";

export interface ResponsableFila {
  nombre: string;
  /** Es CKU según el Directorio RH. */
  cku: boolean;
}

/** El nombre sin tildes, mayúsculas ni espacios de más: así se compara el texto del tablero con el del Directorio. */
export const claveDeNombre = (nombre: string) =>
  nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** ¿El Role del Directorio RH incluye CKU? */
export const rolDirectorioEsCku = (rol: string | undefined) =>
  (rol ?? "").split(",").some((r) => r.trim().toUpperCase() === "CKU");

/** Las claves de nombre (claveDeNombre) de quienes son CKU en el Directorio RH. */
export function nombresCku(directorio: Pick<DirectorioEntry, "name" | "rol">[]): Set<string> {
  return new Set(directorio.filter((d) => rolDirectorioEsCku(d.rol)).map((d) => claveDeNombre(d.name)));
}

/** Los responsables de una fila a partir del texto de su columna Responsible («Ana López, Luis Pérez»), en orden y sin repetir;
 *  `ckus` (de nombresCku) marca cuáles son CKU. Sin texto, ninguno. */
export function responsablesDe(texto: string | null | undefined, ckus?: ReadonlySet<string>): ResponsableFila[] {
  const vistos = new Set<string>();
  const out: ResponsableFila[] = [];
  for (const parte of (texto ?? "").split(",")) {
    const nombre = parte.replace(/\s+/g, " ").trim();
    const clave = claveDeNombre(nombre);
    if (!clave || clave === "¿?" || vistos.has(clave)) continue;
    vistos.add(clave);
    out.push({ nombre, cku: !!ckus?.has(clave) });
  }
  return out;
}
