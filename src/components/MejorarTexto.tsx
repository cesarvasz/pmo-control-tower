"use client";

// «✨ Mejorar texto» (2026-12-23): botón (solo el ícono ✨; el texto va en el tooltip) junto a un textarea que pide a Gemini (/api/mejorar-texto) una versión corregida
// y más clara de lo escrito y la pone en su lugar. No guarda nada por su cuenta: el texto queda en la caja como si se
// hubiera escrito, y «Deshacer» regresa al original mientras no se toque el resultado.

import { useState } from "react";
import { authedFetch } from "@/lib/api";
import { MAX_TEXTO_MEJORAR, type TipoTexto } from "@/lib/mejorarTexto";

export function MejorarTexto({ texto, onTexto, tipo, disabled = false, onAplicado, className = "" }: {
  texto: string;
  onTexto(t: string): void;
  tipo: TipoTexto;
  disabled?: boolean;
  /** Después de poner el texto mejorado o de deshacer (p. ej. para guardarlo donde se guarda al salir de la caja). */
  onAplicado?(t: string): void;
  className?: string;
}) {
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deshacer, setDeshacer] = useState<{ original: string; mejorado: string } | null>(null);
  const [sinCambios, setSinCambios] = useState(false);

  const vacio = !texto.trim();
  const puedeDeshacer = deshacer !== null && deshacer.mejorado === texto;

  async function mejorar() {
    if (vacio || trabajando) return;
    setTrabajando(true);
    setError(null);
    setSinCambios(false);
    try {
      const r = await authedFetch("/api/mejorar-texto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto, tipo }),
        actividad: "carga",
      });
      const j = (await r.json().catch(() => ({}))) as { texto?: string; error?: string };
      if (!r.ok || typeof j.texto !== "string") throw new Error(j.error || `Error ${r.status}`);
      if (j.texto.trim() === texto.trim()) { setSinCambios(true); return; }
      setDeshacer({ original: texto, mejorado: j.texto });
      onTexto(j.texto);
      onAplicado?.(j.texto);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo mejorar el texto");
    } finally {
      setTrabajando(false);
    }
  }

  function volver() {
    if (!deshacer) return;
    onTexto(deshacer.original);
    onAplicado?.(deshacer.original);
    setDeshacer(null);
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-2 text-[0.72rem] ${className}`}>
      <button
        type="button"
        onClick={mejorar}
        disabled={disabled || vacio || trabajando || texto.length > MAX_TEXTO_MEJORAR}
        title="Mejorar texto"
        aria-label="Mejorar texto"
        aria-busy={trabajando}
        className={`rounded-md border px-1.5 py-0.5 text-[0.85rem] leading-none transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50 ${trabajando ? "animate-pulse" : ""}`}
        style={{ borderColor: "var(--border)" }}
      >
        ✨
      </button>
      {puedeDeshacer && (
        <button type="button" onClick={volver} className="font-semibold text-[var(--text-secondary)] underline hover:text-[var(--text-primary)]">
          ↶ Deshacer
        </button>
      )}
      {sinCambios && <span className="text-[var(--text-muted)]">El texto ya estaba bien</span>}
      {error && <span className="text-[var(--bad)]">{error}</span>}
    </span>
  );
}
