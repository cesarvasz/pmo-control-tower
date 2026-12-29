"use client";

// Piezas de la pestaña Riesgos (2026-12-29): la criticidad y el estado como píldoras, y la «i» que explica un campo (la usan la
// tabla y la ventana de un riesgo).

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Pill, type Tone } from "@/components/ui";
import {
  criticidad, nivelCriticidad, NIVELES_IMPACTO, NIVELES_PROBABILIDAD, type EstadoRiesgo, type NivelCriticidad, type Riesgo,
} from "../../dominio/riesgos";

/** El color de cada nivel de criticidad (los de estado del tema). */
export const COLOR_CRITICIDAD: Record<NivelCriticidad, string> = { Alta: "var(--bad)", Media: "var(--warn)", Baja: "var(--ok)" };
/** Texto sobre el color lleno de un nivel: el mismo tono muy oscuro, que contrasta con rojo, ámbar y verde en todos los temas
 *  (el blanco no se lee sobre el ámbar ni el verde). */
export const tintaCriticidad = (n: NivelCriticidad) => `color-mix(in srgb, ${COLOR_CRITICIDAD[n]} 22%, black)`;

export function CriticidadPill({ r }: { r: Pick<Riesgo, "probabilidad" | "impacto"> }) {
  const valor = criticidad(r);
  const nivel = nivelCriticidad(valor);
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[0.68rem] font-bold"
      style={{ background: COLOR_CRITICIDAD[nivel], color: tintaCriticidad(nivel) }}
      title={`Probabilidad ${NIVELES_PROBABILIDAD[r.probabilidad]} (${r.probabilidad}) × Impacto ${NIVELES_IMPACTO[r.impacto]} (${r.impacto})`}>
      {valor} · {nivel}
    </span>
  );
}

const TONO_ESTADO: Record<EstadoRiesgo, Tone> = {
  Identificado: "info", "En mitigación": "warn", Mitigado: "ok", Materializado: "bad", Cerrado: "neutral",
};

export function EstadoRiesgoPill({ estado }: { estado: EstadoRiesgo }) {
  return <Pill tone={TONO_ESTADO[estado]} small>{estado}</Pill>;
}

/** Botoncito «i» que muestra una ayuda al pasar el mouse, al enfocarlo o al tocarlo (en el teléfono). */
export function InfoTip({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const [fijo, setFijo] = useState(false);
  const id = useId();
  const caja = useRef<HTMLSpanElement>(null);
  const visible = abierto || fijo;

  useEffect(() => {
    if (!fijo) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setFijo(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setFijo(false); };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", tecla); };
  }, [fijo]);

  return (
    <span ref={caja} className="relative inline-flex" onMouseEnter={() => setAbierto(true)} onMouseLeave={() => setAbierto(false)}>
      <button
        type="button" aria-label={etiqueta} aria-describedby={visible ? id : undefined} aria-expanded={visible}
        onClick={() => setFijo((v) => !v)} onFocus={() => setAbierto(true)} onBlur={() => setAbierto(false)}
        className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full border text-[0.68rem] font-bold leading-none"
        style={{ borderColor: "var(--accent)", color: "var(--accent)", background: "var(--bg-surface)" }}
      >
        i
      </button>
      {visible && (
        <span id={id} role="tooltip"
          className="absolute left-0 top-6 z-50 w-[320px] max-w-[80vw] rounded-lg border px-3 py-2 text-left text-[0.76rem] font-normal normal-case leading-snug tracking-normal shadow-lg"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-secondary)" }}>
          {children}
        </span>
      )}
    </span>
  );
}
