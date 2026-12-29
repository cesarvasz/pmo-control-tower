// Icono de una página o grupo del menú (registry.ts → PAGES[].icon). Casi todos son un emoji y se pintan tal cual; los que no
// existen como emoji (o necesitan un color fijo) son un dibujo SVG con nombre, aquí. Lo usan el menú lateral, Roles y Grupos,
// para que se vean igual en los tres.

import type { ReactNode } from "react";

/** Verdes de la marca C807 (los mismos del tablero de Prioridades, components/prioridades/tablero.module.css). Fijos, no del
 *  tema: un icono de marca se ve igual en tema claro y oscuro, como el logo. */
const C807 = { verde: "#0B8A3E", claro: "#3FAE60", medio: "#239A4D", oscuro: "#0D4A1E", aguja: "#A7AEB2", brillo: "#D9DEE0", blanco: "#FFFFFF" };

const ICONOS_SVG: Record<string, ReactNode> = {
  "control-tower": (
    <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" style={{ width: "1em", height: "1em" }} aria-hidden="true">
      {/* antennas */}
      <rect x="8.5"  y="0.5" width="1.5" height="3.5" rx="0.75" />
      <rect x="14"   y="0.5" width="1.5" height="3.5" rx="0.75" />
      {/* cab */}
      <rect x="4.5"  y="4"   width="15"  height="6"   rx="1"    opacity="0.9" />
      {/* windows */}
      <rect x="6.5"  y="5.5" width="2.5" height="2.5" rx="0.4"  fill="white" opacity="0.55" />
      <rect x="10.7" y="5.5" width="2.5" height="2.5" rx="0.4"  fill="white" opacity="0.55" />
      <rect x="14.9" y="5.5" width="2.5" height="2.5" rx="0.4"  fill="white" opacity="0.55" />
      {/* platform ring */}
      <rect x="2.5"  y="10"  width="19"  height="2"   rx="1" />
      {/* shaft */}
      <path d="M10 12h4l-.6 7H10.6z" opacity="0.75" />
      {/* base */}
      <rect x="7.5"  y="19"  width="9"   height="4.5" rx="1" />
    </svg>
  ),
  // Prioridades C807 (2026-12-29): una chincheta, «lo importante va fijado», en verde C807. Se dibuja derecha y se inclina 45°.
  "chincheta-c807": (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style={{ width: "1em", height: "1em" }} aria-hidden="true">
      <g transform="rotate(45 12 12)">
        {/* aguja */}
        <rect x="11.3" y="13.6" width="1.4" height="8" rx="0.7" fill={C807.aguja} />
        <path d="M11.3 21.2 12 23.4 12.7 21.2z" fill={C807.aguja} />
        <rect x="11.55" y="14" width="0.45" height="7" rx="0.22" fill={C807.brillo} opacity="0.8" />
        {/* base ancha */}
        <rect x="5.4" y="10.6" width="13.2" height="3.4" rx="1.6" fill={C807.medio} />
        <rect x="5.4" y="12.6" width="13.2" height="1.4" rx="0.7" fill={C807.oscuro} opacity="0.35" />
        {/* cuello */}
        <path d="M9.1 4.4h5.8l1 6.6H8.1z" fill={C807.verde} />
        <rect x="10" y="5.2" width="1.1" height="5" rx="0.55" fill={C807.blanco} opacity="0.3" />
        {/* tapa */}
        <rect x="7.8" y="1.4" width="8.4" height="3.4" rx="1.5" fill={C807.claro} />
        <rect x="8.6" y="1.9" width="3.2" height="1" rx="0.5" fill={C807.blanco} opacity="0.35" />
      </g>
    </svg>
  ),
};

/** El icono de una página o grupo: su dibujo si tiene nombre aquí; si no, el emoji tal cual. */
export function IconoPagina({ icono }: { icono: string }) {
  return <>{ICONOS_SVG[icono] ?? icono}</>;
}
