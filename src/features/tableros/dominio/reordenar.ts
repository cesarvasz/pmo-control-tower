// Reordenar elementos arrastrando (pedido 2026-12-28; reemplaza a las flechas ↑↓). Reglas puras que usan la pantalla (dónde cae la fila)
// y el servidor (op `elemento.colocar`: en qué posición queda entre sus hermanos).

/** La lista con `id` movido a `posicion` (0 = primero; fuera de rango = al extremo). Si `id` no está, la misma lista. */
export function moverA<T extends { id: string }>(lista: readonly T[], id: string, posicion: number): T[] {
  const i = lista.findIndex((x) => x.id === id);
  if (i < 0) return [...lista];
  const resto = lista.filter((_, k) => k !== i);
  const p = Math.max(0, Math.min(resto.length, Math.trunc(Number.isFinite(posicion) ? posicion : 0)));
  return [...resto.slice(0, p), lista[i], ...resto.slice(p)];
}

/** Cambios de `orden` para dejar la lista numerada 0, 1, 2… (solo los que cambian). */
export function renumerar<T extends { id: string; orden: number }>(lista: readonly T[]): { id: string; orden: number }[] {
  return lista.flatMap((x, n) => (x.orden === n ? [] : [{ id: x.id, orden: n }]));
}

/**
 * Mientras se arrastra: en qué posición quedaría la fila si se suelta con el puntero en `y`. `filas` son las filas de la lista en pantalla
 * (su `top` y `bottom`, en el orden actual), `desde` es la que se arrastra. Cuenta cuántas de las OTRAS filas tienen su mitad por encima del
 * puntero: así la fila cae antes o después de la que tiene debajo según pase de su mitad, como en las listas que se arrastran de siempre.
 */
export function posicionAlSoltar(filas: readonly { top: number; bottom: number }[], y: number, desde: number): number {
  let p = 0;
  filas.forEach((f, k) => { if (k !== desde && y > (f.top + f.bottom) / 2) p++; });
  return p;
}

/**
 * Dónde se dibuja la línea que marca dónde caerá: el borde de arriba de la fila que quedará debajo, o el de abajo de la última.
 * `posicion` es la que da posicionAlSoltar (entre las OTRAS filas, sin contar la que se arrastra). null si no se mueve (cae en su lugar).
 */
export function lineaAlSoltar(filas: readonly { top: number; bottom: number }[], desde: number, posicion: number): number | null {
  if (posicion === desde) return null;
  const otras = filas.filter((_, k) => k !== desde);
  if (!otras.length) return null;
  return posicion >= otras.length ? otras[otras.length - 1].bottom : otras[posicion].top;
}

/** Mientras se arrastra cerca del borde de la ventana, cuánto desplazarla en este cuadro (negativo = hacia arriba). Más rápido cuanto más cerca. */
export function desplazamientoAutomatico(y: number, alto: number, margen = 60, maximo = 18): number {
  if (y < margen) return -Math.ceil(maximo * Math.min(1, (margen - y) / margen));
  if (y > alto - margen) return Math.ceil(maximo * Math.min(1, (y - (alto - margen)) / margen));
  return 0;
}
