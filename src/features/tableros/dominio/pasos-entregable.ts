// Los PASOS de un entregable de desarrollo (2026-12-09). Lógica PURA.
//
// En un tablero creado desde una plantilla, al elegir el Tipo «Entregable» en un item (columna con rol tipo_elemento) sale un popup:
// si es de desarrollo, se le agregan estos pasos como subelementos (2026-12-11: antes era un botón «+ Entregable»).
// La lista vive en la PLANTILLA (`definicion.pasosEntregable`) y se edita en Plantillas → Estructura; si la plantilla no la trae, rige la base.
// Cada entregable ya creado puede reordenar sus pasos y agregar los suyos con los controles normales de subelementos.

export const PASOS_ENTREGABLE_BASE: readonly string[] = [
  "Requerimiento terminado",
  "Análisis técnico (Fecha entrega Dev)",
  "Desarrollo por iteraciones +QA (1)",
  "UAT xCKU",
  "Transición a Mesa de Ayuda",
  "Salida en vivo",
];

export const MAX_PASOS = 30;
export const MAX_NOMBRE_PASO = 255;

/** Limpia una lista de pasos: texto recortado, sin vacíos ni repetidos (sin importar mayúsculas), tope de MAX_PASOS. Lo que no es lista → null. */
export function limpiarPasos(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const x of v) {
    if (typeof x !== "string") continue;
    const t = x.replace(/\s+/g, " ").trim().slice(0, MAX_NOMBRE_PASO);
    const k = t.toLowerCase();
    if (!t || vistos.has(k)) continue;
    vistos.add(k);
    lista.push(t);
    if (lista.length >= MAX_PASOS) break;
  }
  return lista;
}

/** Los pasos que rigen: los de la plantilla si los tiene (aunque sea una lista vacía = «sin pasos») o la base. */
export function pasosDe(def: { pasosEntregable?: string[] } | null | undefined): string[] {
  return def?.pasosEntregable ? [...def.pasosEntregable] : [...PASOS_ENTREGABLE_BASE];
}

/** Mueve el paso `i` una posición (-1 arriba, 1 abajo); si no se puede, la lista queda igual. */
export function moverPaso(pasos: string[], i: number, direccion: -1 | 1): string[] {
  const j = i + direccion;
  if (i < 0 || i >= pasos.length || j < 0 || j >= pasos.length) return pasos;
  const n = [...pasos];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
}

/** Error de una lista de pasos para mostrar al editar, o null si está bien (el servidor la limpia igual). */
export function errorPasos(pasos: string[]): string | null {
  if (pasos.some((p) => !p.trim())) return "Un paso no puede quedar vacío.";
  const k = pasos.map((p) => p.trim().toLowerCase());
  if (new Set(k).size !== k.length) return "Hay pasos repetidos.";
  if (pasos.length > MAX_PASOS) return `Máximo ${MAX_PASOS} pasos.`;
  return null;
}

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** ¿El valor que se acaba de elegir en esta columna es el Tipo «Entregable»? Solo la columna con rol tipo_elemento (lista o status); sin importar mayúsculas ni tildes. */
export function eligioEntregable(columna: { rol: string | null; tipo: string; config: unknown }, valor: unknown): boolean {
  if (columna.rol !== "tipo_elemento" || (columna.tipo !== "dropdown" && columna.tipo !== "status")) return false;
  const cfg = (columna.config ?? {}) as { opciones?: { id: unknown; texto: unknown }[]; etiquetas?: { id: unknown; texto: unknown }[] };
  const lista = columna.tipo === "dropdown" ? cfg.opciones : cfg.etiquetas;
  const ids = (Array.isArray(valor) ? valor : [valor]).map(String);
  return (lista ?? []).some((o) => ids.includes(String(o.id)) && typeof o.texto === "string" && sinTildes(o.texto) === "entregable");
}
