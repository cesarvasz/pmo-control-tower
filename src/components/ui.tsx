"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Pasado este tiempo cargando, el Loader avisa que sigue trabajando (para que no parezca colgado). */
const LOADER_LENTO_MS = 8_000;

// ── Loader / Error ─────────────────────────────────────────────────────
// Logo PMO con la "O" convertida en rueda de carga giratoria + qué está haciendo («Cargando datos…»).
// Se muestra la variante de letras verdes en temas claros (light/c807/rose)
// y la de letras blancas en temas oscuros (dark/ironman) vía CSS (globals.css).
export function Loader({ texto = "Cargando datos…" }: { texto?: string }) {
  const [lento, setLento] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLento(true), LOADER_LENTO_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div
      className="flex min-h-[80vh] flex-col items-center justify-center gap-2"
      role="status"
      aria-live="polite"
    >
      <img className="loader-pmo loader-pmo--light" src="/loader-pmo-verde.svg" alt="" />
      <img className="loader-pmo loader-pmo--dark" src="/loader-pmo-blanco.svg" alt="" />
      <span className="text-[0.85rem] text-[var(--text-muted)]">{texto}</span>
      {lento && (
        <span className="reveal text-[0.78rem] text-[var(--text-muted)] opacity-80">
          Está tardando un poco más de lo normal; sigue trabajando…
        </span>
      )}
    </div>
  );
}

export function ErrorBox({ msg }: { msg: string }) {
  return (
    <div
      className="my-5 rounded-lg border px-6 py-5"
      style={{ background: "var(--pill-atrasado-bg)", borderColor: "var(--pill-atrasado-br)", color: "var(--pill-atrasado-fg)" }}
    >
      <strong>Error al conectar</strong>
      <br />
      {msg}
    </div>
  );
}

export function EmptyRow({ msg = "Sin resultados para los filtros seleccionados." }: { msg?: string }) {
  return <div className="px-10 py-10 text-center text-[var(--text-muted)]">{msg}</div>;
}

// ── Stat Card (métrica clickable) ──────────────────────────────────────
interface StatCardProps {
  value: ReactNode;
  label: string;
  color?: string;
  borderColor?: string;
  active?: boolean;
  onClick?: () => void;
  valueSize?: string;
  /** "top" pone la etiqueta arriba del valor; por defecto ("bottom") va abajo,
   *  como siempre. */
  labelPosition?: "top" | "bottom";
  /** Centra el contenido (valor + etiqueta) vertical y horizontalmente dentro
   *  de la tarjeta — para filas donde el grid estira todas las tarjetas a la
   *  altura de la más alta (ej. una fecha larga) y se quiere que el contenido
   *  de las demás quede parejo, no pegado arriba. */
  centered?: boolean;
}

export function StatCard({
  value,
  label,
  color,
  borderColor,
  active,
  onClick,
  valueSize = "2.2rem",
  labelPosition = "bottom",
  centered = false,
}: StatCardProps) {
  const valueEl = (
    // .stat-valor: en teléfono el número se reduce (globals.css) para que la tarjeta no sea enorme.
    <div className="stat-valor" style={{ ["--stat-size" as string]: valueSize, fontWeight: 700, lineHeight: 1, color: color ?? "var(--card-value-total)" }}>
      {value}
    </div>
  );
  const labelEl = (
    <div className={`text-[0.68rem] uppercase tracking-wide text-[var(--text-secondary)] md:text-[0.75rem] ${labelPosition === "top" ? "mb-1.5" : "mt-1.5"}`}>
      {label}
    </div>
  );
  return (
    <div
      onClick={onClick}
      className={`rounded-xl border p-3 text-center transition-transform md:p-[18px] ${centered ? "flex flex-col items-center justify-center" : ""} ${
        onClick ? "cursor-pointer hover:-translate-y-0.5" : ""
      }`}
      style={{
        background: "var(--bg-surface)",
        borderColor: borderColor ?? "var(--border)",
        boxShadow: active ? `0 0 0 2px ${color ?? "var(--accent)"}` : undefined,
      }}
    >
      {labelPosition === "top" ? <>{labelEl}{valueEl}</> : <>{valueEl}{labelEl}</>}
    </div>
  );
}

// Tarjeta con desglose: un total grande + dos sub-conteos (en tiempo/atrasados)
// debajo, para que sea evidente que ambos suman el total de la tarjeta.
export function SplitStatCard({ value, label, enTiempo, atrasado }: { value: number; label: string; enTiempo: number; atrasado: number }) {
  return (
    <div className="rounded-xl border p-3 text-center md:p-[18px]" style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
      <div className="stat-valor" style={{ ["--stat-size" as string]: "2.2rem", fontWeight: 700, lineHeight: 1, color: "var(--card-value-total)" }}>{value}</div>
      <div className="mt-1.5 text-[0.75rem] uppercase tracking-wide text-[var(--text-secondary)]">{label}</div>
      <div className="mt-2.5 flex items-center justify-center gap-3 border-t pt-2.5 text-[0.75rem] font-semibold" style={{ borderColor: "var(--border-subtle)" }}>
        <span style={{ color: "var(--ok)" }}>✓ {enTiempo} en tiempo</span>
        <span style={{ color: "var(--bad)" }}>✕ {atrasado} atrasado{atrasado === 1 ? "" : "s"}</span>
      </div>
    </div>
  );
}

// ── Estado pill ────────────────────────────────────────────────────────
const ESTADO_PILL: Record<string, [string, string]> = {
  ATRASADO: ["pill-atrasado", "✕ Off Track"],
  "PARA HOY": ["pill-parahoy", "⚠ At Risk"],
  "EN TIEMPO": ["pill-entiempo", "✓ On Track"],
  APROBADA: ["pill-aprobada", "✓ Aprobada"],
  "EN PROCESO": ["pill-skip", "— Pendiente"],
  EN_ESPERA: ["pill-skip", "En Espera"],
  SKIP: ["pill-skip", "— N/A"],
};

export function EstadoPill({ estado, small }: { estado: string; small?: boolean }) {
  const [cls, lbl] = ESTADO_PILL[estado] ?? ["pill-skip", estado];
  return (
    <span className={`pill ${cls}`} style={small ? { fontSize: ".68rem" } : undefined}>
      {lbl}
    </span>
  );
}

// ── Pill genérico por "tono" ───────────────────────────────────────────
// Lenguaje de estado unificado en toda la app: ✓ ok · ⚠ warn · ✕ bad · — neutral.
// Reutiliza las clases .pill-* (temáticas) para respetar los 5 temas.
export type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
const TONE_CLASS: Record<Tone, string> = {
  ok: "pill-entiempo",
  warn: "pill-parahoy",
  bad: "pill-atrasado",
  info: "pill-aprobada",
  neutral: "pill-skip",
};
export const TONE_ICON: Record<Tone, string> = { ok: "✓", warn: "⚠", bad: "✕", info: "•", neutral: "—" };

export function Pill({ tone, children, small, title }: { tone: Tone; children: ReactNode; small?: boolean; title?: string }) {
  return (
    <span className={`pill ${TONE_CLASS[tone]}`} title={title} style={small ? { fontSize: ".68rem" } : undefined}>
      {children}
    </span>
  );
}

// ── Section header ─────────────────────────────────────────────────────
export function SectionHeader({ title, badge, children }: { title: string; badge?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2.5">
      <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
      {badge !== undefined && (
        <span className="rounded-full bg-[var(--bg-hover)] px-2 py-0.5 text-[0.72rem] text-[var(--text-secondary)]">
          {badge}
        </span>
      )}
      {children}
    </div>
  );
}

// ── Filter reset ───────────────────────────────────────────────────────
export function FilterReset({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="self-end whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm text-[var(--text-muted)] transition-colors hover:border-[#ef4444] hover:text-[#ef4444]"
      style={{ borderColor: "var(--border)" }}
    >
      ✕ Limpiar
    </button>
  );
}
