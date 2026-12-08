// Impresión de la Reunión Diaria: A4 VERTICAL en UNA sola hoja, con el mismo método del Status Card.
//
// No se imprime la pantalla: la página monta una copia estática de tamaño fijo (210×297 mm) fuera de pantalla
// (components/reunion/HojaImpresionReunion.tsx, clase .reunion-print-sheet) y, al imprimir, globals.css deja SOLO esa
// copia visible. Como la copia siempre mide lo mismo (no depende de la ventana ni del zoom del navegador), el ajuste a
// una página se calcula aquí una vez por informe: el contenido se reduce con un factor uniforme y su ancho se
// compensa para seguir llenando los 194 mm útiles. Si ya cabe, el factor es 1.

/** A4 vertical con 8 mm de margen interno: 210 − 16 = 194 mm de ancho útil. */
export const ANCHO_UTIL_MM = 194;
/** Y 297 − 16 = 281 mm de alto útil (96 px por pulgada = 3.7795 px/mm). */
export const ALTO_UTIL_PX = Math.floor(281 * 96 / 25.4);
/** Margen de seguridad para que el último renglón no caiga a una segunda hoja por redondeos. */
const HOLGURA_PX = 12;
/** Por debajo de esto la letra ya no se lee: se prefiere pasar a una segunda hoja. */
export const ESCALA_MINIMA = 0.45;

/** Factor (≤ 1) que hace caber un contenido de `altoPx` en una página; 1 si ya cabe. */
export function escalaUnaPagina(altoPx: number, utilPx = ALTO_UTIL_PX - HOLGURA_PX, minima = ESCALA_MINIMA): number {
  if (!(altoPx > utilPx) || !(utilPx > 0)) return 1;
  return Math.max(minima, Math.floor((utilPx / altoPx) * 1000) / 1000);
}

/**
 * Ajusta el contenido de la hoja de impresión (`el`, de 194 mm de ancho) para que quepa en una página. Se calcula con el
 * alto a 194 mm y se aplica con scale + ancho compensado (194 mm ÷ factor): así llena el ancho de la hoja y, al quedar
 * más ancho, su alto real es menor o igual al medido — nunca se pasa. Devuelve el factor aplicado.
 */
export function ajustarAUnaPagina(el: HTMLElement, utilPx = ALTO_UTIL_PX - HOLGURA_PX): number {
  const ancho = `${ANCHO_UTIL_MM}mm`;
  const poner = (s: number) => {
    el.style.width = s === 1 ? ancho : `calc(${ancho} / ${s})`;
    el.style.transform = s === 1 ? "" : `scale(${s})`;
  };
  poner(1);
  let s = escalaUnaPagina(el.offsetHeight, utilPx);
  poner(s);
  // Seguro: si por reacomodo de las tablas aún se pasara, se afina un poco más.
  for (let i = 0; i < 20 && s > ESCALA_MINIMA && el.offsetHeight * s > utilPx; i++) {
    s = Math.max(ESCALA_MINIMA, Math.floor(s * 0.97 * 1000) / 1000);
    poner(s);
  }
  return s;
}
