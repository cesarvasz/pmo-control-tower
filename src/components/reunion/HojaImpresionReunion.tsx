"use client";

// Copia de impresión de la Reunión Diaria: una hoja A4 VERTICAL de tamaño fijo, montada fuera de pantalla y sin los
// controles de edición. Es la ÚNICA que se imprime (globals.css, .reunion-print-sheet); la hoja de la pantalla lleva
// print:hidden. Mismo método que el Status Card (.status-print-sheet). El contenido se ajusta solo a una página
// (lib/reunionImpresion.ts).

import { useEffect, useLayoutEffect, useRef } from "react";
import type { InformeReunion } from "@/lib/reunionDiaria";
import { ajustarAUnaPagina } from "@/lib/reunionImpresion";
import InformeReunionHoja, { type ReunionPrevia } from "./InformeReunionHoja";

export default function HojaImpresionReunion({ informe, pie, previo }: { informe: InformeReunion; pie?: string; previo?: ReunionPrevia | null }) {
  const contenido = useRef<HTMLDivElement>(null);
  const ajustar = () => { if (contenido.current) ajustarAUnaPagina(contenido.current); };

  useLayoutEffect(ajustar, [informe, pie, previo]);
  // Las tipografías pueden llegar después del primer dibujo y cambiar los saltos de línea.
  useEffect(() => {
    let vivo = true;
    void document.fonts?.ready.then(() => { if (vivo) ajustar(); });
    return () => { vivo = false; };
  }, [informe, pie]);

  return (
    <div className="reunion-print-sheet" aria-hidden>
      <div className="reunion-print-pagina">
        <div ref={contenido} className="reunion-print-contenido">
          <InformeReunionHoja informe={informe} pie={pie} previo={previo} />
        </div>
      </div>
    </div>
  );
}
