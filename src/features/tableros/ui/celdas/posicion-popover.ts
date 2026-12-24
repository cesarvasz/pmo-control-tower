// Dónde va un panel flotante junto a una celda (calendario, listas…), lógica PURA. Siempre queda ENTERO dentro de la ventana: abajo de la
// celda si cabe; si no, arriba; si tampoco, pegado al borde de abajo de la ventana (aunque tape la celda). Si es más alto que la ventana,
// se limita a ella y tiene scroll propio. Pedido 2026-12-24: el calendario del CPM se abría fuera de la pantalla y no se podía pulsar
// «Listo» (hacer scroll afuera lo cierra).

/** Distancia mínima a los bordes de la ventana. */
export const MARGEN_POPOVER = 8;
/** Separación entre la celda y el panel. */
const SEPARACION = 4;

export interface Ancla { top: number; bottom: number; left: number }

export function posicionPopover(ancla: Ancla, alto: number, ancho: number, ventana: { ancho: number; alto: number }): { top: number; left: number; maxHeight: number } {
  const maxHeight = Math.max(0, ventana.alto - 2 * MARGEN_POPOVER);
  const h = Math.min(alto, maxHeight);
  const abajo = ancla.bottom + SEPARACION;
  const arriba = ancla.top - SEPARACION - h;
  const top = abajo + h <= ventana.alto - MARGEN_POPOVER ? abajo
    : arriba >= MARGEN_POPOVER ? arriba
    : Math.max(MARGEN_POPOVER, ventana.alto - MARGEN_POPOVER - h);
  const left = Math.max(MARGEN_POPOVER, Math.min(ancla.left, ventana.ancho - ancho - MARGEN_POPOVER));
  return { top, left, maxHeight };
}
