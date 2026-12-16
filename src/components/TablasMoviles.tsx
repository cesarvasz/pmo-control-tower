"use client";

import { useEffect } from "react";

/**
 * Tablas en teléfono sin scroll horizontal: en pantallas < 768 px cada fila se muestra como una tarjeta con
 * «encabezado: valor» por celda (estilos en globals.css, bloque «Tablas en teléfono»).
 *
 * Este componente solo ETIQUETA: a cada <td> le pone data-label con el texto del encabezado de su columna
 * (respetando colSpan) y marca la tabla con la clase `tabla-movil`. Así las ~80 tablas de la app se adaptan
 * sin tocar cada pantalla. En escritorio los atributos no cambian nada.
 *
 * Para que una tabla NO se convierta (p. ej. un reporte que se exporta a PDF con su diseño fijo), ponle
 * `data-movil="fija"` a la tabla o a cualquier contenedor suyo.
 */
const CONSULTA_MOVIL = "(max-width: 767px)";

/** Texto de un encabezado con sus partes separadas («EVM» + «peso 15» → «EVM peso 15»): textContent las pega. */
function textoDe(celda: Element): string {
  const aria = celda.getAttribute("aria-label");
  if (aria) return aria.trim();
  const partes: string[] = [];
  const caminante = document.createTreeWalker(celda, NodeFilter.SHOW_TEXT);
  for (let n = caminante.nextNode(); n; n = caminante.nextNode()) {
    const t = (n.textContent ?? "").replace(/\s+/g, " ").trim();
    if (t) partes.push(t);
  }
  return partes.join(" ");
}

/** ¿La celda sirve de título de la tarjeta? No: vacía, un «#» de ranking o un número/guion suelto. */
function sirveDeTitulo(celda: HTMLTableCellElement, encabezado: string): boolean {
  const texto = (celda.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!texto) return false;
  if (encabezado === "#" || /^[#\d\s–—.-]{1,3}$/.test(texto)) return false;
  return true;
}

function encabezados(tabla: HTMLTableElement): string[] {
  const filaHead =
    tabla.tHead?.rows[tabla.tHead.rows.length - 1] ??
    // Sin <thead>: la primera fila cuenta como encabezado si es toda de <th>.
    (tabla.rows[0] && [...tabla.rows[0].cells].every((c) => c.tagName === "TH") ? tabla.rows[0] : undefined);
  if (!filaHead) return [];
  const textos: string[] = [];
  for (const celda of filaHead.cells) {
    const texto = textoDe(celda);
    for (let i = 0; i < Math.max(1, celda.colSpan); i++) textos.push(texto);
  }
  return textos;
}

function etiquetar(tabla: HTMLTableElement) {
  if (tabla.closest('[data-movil="fija"]')) {
    tabla.classList.remove("tabla-movil");
    return;
  }
  const titulos = encabezados(tabla);
  tabla.classList.add("tabla-movil");
  const filaHead = tabla.tHead ? null : titulos.length ? tabla.rows[0] : null;
  if (filaHead) filaHead.classList.add("tabla-movil__encabezado");
  for (const cuerpo of tabla.tBodies.length ? [...tabla.tBodies] : []) {
    for (const fila of cuerpo.rows) {
      if (fila === filaHead) continue;
      let col = 0;
      const celdas = [...fila.cells];
      // Una fila de una sola celda que abarca varias columnas = título de grupo o fila vacía («Sin resultados…»).
      if (celdas.length === 1 && celdas[0].colSpan > 1) fila.classList.add("tabla-movil__grupo");
      // Título de la tarjeta: la primera de las tres primeras celdas con contenido de verdad (no el «#»).
      let colTitulo = 0;
      const elegida = celdas.slice(0, 3).find((c, i) => {
        const ok = sirveDeTitulo(c, titulos[colTitulo] ?? "");
        if (!ok) colTitulo += Math.max(1, celdas[i].colSpan);
        return ok;
      }) ?? celdas[0];
      for (const celda of celdas) {
        const titulo = titulos[col] ?? "";
        if (celda.getAttribute("data-label") !== titulo) celda.setAttribute("data-label", titulo);
        celda.classList.toggle("tabla-movil__titulo", celda === elegida);
        col += Math.max(1, celda.colSpan);
      }
    }
  }
}

export default function TablasMoviles() {
  useEffect(() => {
    const mq = window.matchMedia(CONSULTA_MOVIL);
    let programado = 0;
    let observador: MutationObserver | null = null;

    const recorrer = () => {
      programado = 0;
      document.querySelectorAll<HTMLTableElement>("table").forEach(etiquetar);
    };
    const programar = () => {
      if (!programado) programado = window.setTimeout(recorrer, 120);
    };

    const activar = () => {
      observador?.disconnect();
      observador = null;
      if (!mq.matches) return;
      recorrer();
      observador = new MutationObserver(programar);
      observador.observe(document.body, { childList: true, subtree: true, characterData: true });
    };

    activar();
    mq.addEventListener("change", activar);
    return () => {
      mq.removeEventListener("change", activar);
      observador?.disconnect();
      clearTimeout(programado);
    };
  }, []);

  return null;
}
