"use client";

import { useEffect, useState } from "react";

/**
 * En pantalla táctil no existe el «pasar el mouse»: el texto de `title=` (cientos de indicadores, celdas y
 * botones de la app) nunca se ve. Este componente lo muestra en una burbuja al tocar el elemento.
 * Con mouse no hace nada (ahí manda el tooltip nativo del navegador) y no cancela el toque: el botón o
 * enlace sigue haciendo lo suyo.
 */
export default function TooltipTactil() {
  const [burbuja, setBurbuja] = useState<{ texto: string; x: number; y: number; abajo: boolean } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const ocultar = () => {
      clearTimeout(timer);
      setBurbuja(null);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      const el = (e.target as Element | null)?.closest<HTMLElement>("[title]");
      const texto = el?.getAttribute("title")?.trim();
      if (!el || !texto) return ocultar();
      const r = el.getBoundingClientRect();
      const arriba = r.top > 72; // si no cabe arriba (p. ej. la barra superior), se muestra debajo
      setBurbuja({
        texto,
        x: Math.min(Math.max(r.left + r.width / 2, 12), window.innerWidth - 12),
        y: arriba ? r.top : r.bottom,
        abajo: !arriba,
      });
      clearTimeout(timer);
      timer = setTimeout(ocultar, 3200);
    };

    const onScroll = () => ocultar();

    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, []);

  if (!burbuja) return null;

  return (
    <div
      role="tooltip"
      aria-live="polite"
      className="pointer-events-none fixed z-[9500] max-w-[min(86vw,320px)] rounded-lg border px-3 py-2 text-[0.78rem] leading-snug shadow-2xl"
      style={{
        left: burbuja.x,
        top: burbuja.y,
        transform: burbuja.abajo
          ? "translate(-50%, 8px)"
          : "translate(-50%, calc(-100% - 8px))",
        background: "var(--bg-surface)",
        borderColor: "var(--border)",
        color: "var(--text-primary)",
      }}
    >
      {burbuja.texto}
    </div>
  );
}
