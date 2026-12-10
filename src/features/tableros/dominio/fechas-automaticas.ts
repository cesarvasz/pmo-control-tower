// Fechas reales solas: en un tablero que calcula el costo por CPM (columna «Costo por CPM»), al cambiar el Status de un elemento
//  · a una etiqueta «en curso» (Working on it) se llena su Inicio real (rol inicio_real) con la fecha de hoy, si estaba vacío;
//  · a una etiqueta «hecho» (Done) se llena su Fecha Done (rol fin_real), si estaba vacía.
// Se pueden cambiar a mano después. Lógica PURA: dice QUÉ columna llenar; guardar es cosa de la pantalla (con sus permisos).

import { etiquetaStatus, type ConfigStatus } from "./tipos-columna/status";
import { tipoColumna } from "./tipos-columna";
import type { Columna, Elemento } from "./tablero";

/** Categoría de la etiqueta de Status → rol de la columna de fecha que se llena sola. */
const FECHA_POR_CATEGORIA: Record<string, string> = { en_curso: "inicio_real", hecho: "fin_real" };

export function columnaFechaAutomatica(columnas: Columna[], e: Pick<Elemento, "parentId" | "valores">, cambiada: Columna, valorNuevo: unknown): Columna | null {
  if (cambiada.rol !== "status" || typeof valorNuevo !== "string") return null;
  if (!columnas.some((c) => c.tipo === "costo_cpm")) return null;
  const etiqueta = etiquetaStatus(tipoColumna("status")!.config.validar(cambiada.config) as ConfigStatus, valorNuevo);
  const rol = etiqueta ? FECHA_POR_CATEGORIA[etiqueta.categoria] : undefined;
  if (!rol) return null;
  const nivel = e.parentId ? "sub" : "item";
  const fecha = columnas.find((c) => c.nivel === nivel && c.rol === rol && c.tipo === "fecha");
  if (!fecha) return null;
  const actual = e.valores[fecha.id];
  return actual === undefined || actual === null || actual === "" ? fecha : null;
}
