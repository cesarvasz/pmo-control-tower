"use client";

// Arrastrar filas para reordenar (pedido 2026-12-28; reemplaza a las flechas ↑↓, que eran tediosas). Diseño pensado para que sea obvio:
// - Se agarra por el ASA «⠿» a la izquierda de la fila (cursor de mano). Solo el asa arrastra: la fila sigue funcionando como siempre
//   (editar celdas, seleccionar texto) y en el teléfono la página se desplaza normal salvo cuando el dedo está en el asa.
// - Mientras se arrastra: la fila se atenúa, una LÍNEA de color marca dónde caerá y una etiqueta con su nombre sigue al puntero.
//   Cerca del borde de la ventana, la página se desplaza sola. Esc cancela. Un click sin mover no hace nada (umbral de 4 px).
// - Al soltar se ve el nuevo orden al instante (la pantalla lo cambia antes de que el servidor responda).
// - Teclado: con el asa enfocada, ↑ / ↓ mueven la fila un lugar.
// Usa eventos de puntero (mouse, dedo y lápiz) en vez del drag & drop de HTML, que no funciona con el dedo (la app del teléfono).
// Las reglas (dónde cae, la línea, el desplazamiento) están en dominio/reordenar.ts.

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { desplazamientoAutomatico, lineaAlSoltar, posicionAlSoltar } from "../../dominio/reordenar";

/** Lo que se está arrastrando, para pintar la fila atenuada, la línea y la etiqueta. */
export interface Arrastre {
  lista: string;
  id: string;
  nombre: string;
  x: number;
  y: number;
  linea: { top: number; left: number; width: number } | null;
}

interface Inicio { lista: string; id: string; nombre: string; desde: number; x0: number; y0: number; activo: boolean; posicion: number; x: number; y: number }

const UMBRAL = 4;
const filasDe = (lista: string) => Array.from(document.querySelectorAll<HTMLElement>(`[data-arrastre-lista="${CSS.escape(lista)}"]`));

/**
 * `onColocar(lista, id, posicion)`: se soltó (o se movió con el teclado) la fila `id` de `lista` en `posicion` (0 = primera).
 * Cada fila que se puede arrastrar lleva `filaProps(lista, id)`; su asa, `asaProps(...)`.
 */
export function useArrastrarFilas(onColocar: (lista: string, id: string, posicion: number) => void) {
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const inicio = useRef<Inicio | null>(null);
  const cuadro = useRef<number | null>(null);
  const colocar = useRef(onColocar);
  useEffect(() => { colocar.current = onColocar; });

  /** Recalcula dónde caería con el puntero donde está (también tras desplazar la página). */
  const actualizar = useCallback(() => {
    const a = inicio.current;
    if (!a?.activo) return;
    const filas = filasDe(a.lista);
    const cajas = filas.map((f) => f.getBoundingClientRect());
    a.posicion = posicionAlSoltar(cajas, a.y, a.desde);
    const top = lineaAlSoltar(cajas, a.desde, a.posicion);
    const ref = cajas[a.desde] ?? cajas[0];
    setArrastre({ lista: a.lista, id: a.id, nombre: a.nombre, x: a.x, y: a.y, linea: top === null || !ref ? null : { top, left: ref.left, width: ref.width } });
  }, []);

  const terminar = useCallback((soltar: boolean) => {
    const a = inicio.current;
    inicio.current = null;
    if (cuadro.current !== null) cancelAnimationFrame(cuadro.current);
    cuadro.current = null;
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    setArrastre(null);
    if (soltar && a?.activo && a.posicion !== a.desde) colocar.current(a.lista, a.id, a.posicion);
  }, []);

  // Esc cancela; si la ventana pierde el foco, también.
  useEffect(() => {
    if (!arrastre) return;
    const tecla = (ev: globalThis.KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); terminar(false); } };
    const fuera = () => terminar(false);
    window.addEventListener("keydown", tecla);
    window.addEventListener("blur", fuera);
    return () => { window.removeEventListener("keydown", tecla); window.removeEventListener("blur", fuera); };
  }, [arrastre, terminar]);

  // Desplazamiento automático cerca del borde: un cuadro por fotograma mientras dure el arrastre (el puntero puede quedarse quieto).
  const desplazar = useRef<() => void>(() => {});
  useEffect(() => {
    desplazar.current = () => {
      const a = inicio.current;
      if (!a?.activo) return;
      const dy = desplazamientoAutomatico(a.y, window.innerHeight);
      if (dy) { window.scrollBy(0, dy); actualizar(); }
      cuadro.current = requestAnimationFrame(() => desplazar.current());
    };
  }, [actualizar]);

  useEffect(() => () => terminar(false), [terminar]);

  const asaProps = (lista: string, id: string, nombre: string, indice: number, total: number) => ({
    "data-asa-id": id,
    "aria-label": `Mover ${nombre}. Arrastra, o usa las flechas arriba y abajo del teclado.`,
    title: "Arrastra para cambiar el orden",
    style: { cursor: arrastre?.id === id ? "grabbing" : "grab", touchAction: "none" as const },
    onPointerDown(ev: PointerEvent<HTMLElement>) {
      if (ev.button !== 0 || inicio.current) return;
      ev.preventDefault();
      ev.currentTarget.setPointerCapture(ev.pointerId);
      inicio.current = { lista, id, nombre, desde: indice, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, activo: false, posicion: indice };
    },
    onPointerMove(ev: PointerEvent<HTMLElement>) {
      const a = inicio.current;
      if (!a || a.id !== id) return;
      a.x = ev.clientX; a.y = ev.clientY;
      if (!a.activo) {
        if (Math.abs(ev.clientY - a.y0) < UMBRAL && Math.abs(ev.clientX - a.x0) < UMBRAL) return;
        a.activo = true;
        document.body.style.userSelect = "none";
        document.body.style.cursor = "grabbing";
        cuadro.current = requestAnimationFrame(() => desplazar.current());
      }
      actualizar();
    },
    onPointerUp(ev: PointerEvent<HTMLElement>) {
      if (ev.currentTarget.hasPointerCapture(ev.pointerId)) ev.currentTarget.releasePointerCapture(ev.pointerId);
      terminar(true);
    },
    onPointerCancel() { terminar(false); },
    onKeyDown(ev: KeyboardEvent<HTMLElement>) {
      const destino = ev.key === "ArrowUp" ? indice - 1 : ev.key === "ArrowDown" ? indice + 1 : null;
      if (destino === null) return;
      ev.preventDefault();
      if (destino < 0 || destino >= total) return;
      colocar.current(lista, id, destino);
      // Al moverse, la fila cambia de lugar en la página y el asa pierde el foco: se le devuelve para seguir moviéndola.
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-asa-id="${CSS.escape(id)}"]`)?.focus());
    },
  });

  /** Lo que lleva la fila (`<tr>`) que se puede arrastrar: con qué lista va y, mientras se arrastra, atenuada. */
  const filaProps = (lista: string, id: string) => ({
    "data-arrastre-lista": lista,
    ...(arrastre?.id === id ? { "data-arrastrando": "" } : {}),
  });

  /** La línea donde caerá y la etiqueta que sigue al puntero (van encima de todo). */
  const capa = arrastre ? (
    <>
      {arrastre.linea && (
        <div
          aria-hidden className="pointer-events-none fixed z-[70]"
          style={{ top: arrastre.linea.top - 1.5, left: arrastre.linea.left, width: arrastre.linea.width, height: 3, background: "var(--accent)", borderRadius: 2 }}
        >
          <span className="absolute -left-1 -top-[3px] h-[9px] w-[9px] rounded-full" style={{ background: "var(--accent)" }} />
        </div>
      )}
      <div
        aria-hidden className="pointer-events-none fixed z-[71] max-w-[280px] truncate rounded-md px-2.5 py-1 text-[0.78rem] font-semibold shadow-lg"
        style={{ top: arrastre.y + 10, left: arrastre.x + 14, background: "var(--bg-surface)", color: "var(--text-primary)", border: "1px solid var(--accent)" }}
      >
        ⠿ {arrastre.nombre}
      </div>
    </>
  ) : null;

  return { arrastre, asaProps, filaProps, capa };
}
