"use client";

// Popup de «Aprobadas» para Rechazar o Regresar una iniciativa que un Admin no aprueba (pedido 2026-12-14). El motivo es opcional y queda en el historial
// de la iniciativa. «Regresar» la deja en «Regresada» (el PM puede volver a aprobarla); «Rechazar» la deja en «No aprobada» (cerrada, fuera de las métricas).

import { useState } from "react";
import Modal from "@/components/Modal";
import { MAX_MOTIVO_REVISION, type DecisionRevision } from "@/features/tableros/dominio/acciones-iniciativa";

const TEXTOS: Record<DecisionRevision, { titulo: string; explicacion: string; boton: string; enviando: string; color: string }> = {
  regresar: {
    titulo: "Regresar la iniciativa al PM",
    explicacion: "Queda en «Regresada»: le aparece al PM en Gestión de Iniciativas con la opción de volver a aprobarla. Al aprobarla otra vez regresa a esta lista.",
    boton: "Regresar al PM", enviando: "Regresando…", color: "var(--warn)",
  },
  rechazar: {
    titulo: "Rechazar la iniciativa",
    explicacion: "Queda como «No aprobada»: se cierra y no cuenta en ninguna métrica. El PM ya no puede volver a aprobarla.",
    boton: "Rechazar", enviando: "Rechazando…", color: "var(--bad)",
  },
};

export default function RevisionIniciativaModal({ decision, titulo, onConfirmar, onCerrar }: {
  decision: DecisionRevision; titulo: string;
  /** Rechaza con el mensaje si no se pudo guardar (el popup lo muestra y se queda abierto). */
  onConfirmar(motivo: string): Promise<void>; onCerrar(): void;
}) {
  const t = TEXTOS[decision];
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function confirmar() {
    if (enviando) return;
    setEnviando(true); setError("");
    try { await onConfirmar(motivo.trim()); } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar"); setEnviando(false); }
  }

  return (
    <Modal open onClose={enviando ? () => {} : onCerrar} width={480} label={t.titulo}>
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-[1rem] font-bold">{t.titulo}</h2>
        <p className="mt-1 text-[0.8rem]" style={{ color: "var(--text-muted)" }}>{titulo}</p>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[0.84rem]">
        <p>{t.explicacion}</p>
        <label className="block">
          <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Motivo (opcional)</span>
          <textarea
            value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={MAX_MOTIVO_REVISION} rows={3} disabled={enviando} autoFocus
            placeholder={decision === "regresar" ? "Qué le falta o qué hay que corregir…" : "Por qué no se aprueba…"}
            className="w-full rounded-lg border px-3 py-1.5 text-[0.85rem]" style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}
          />
          <span className="text-[0.72rem]" style={{ color: "var(--text-muted)" }}>Queda en el historial de la iniciativa{decision === "regresar" ? " y el PM lo ve en su timeline" : ""}.</span>
        </label>
        {error && <p className="text-[0.78rem]" style={{ color: "var(--bad)" }}>{error}</p>}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <button type="button" onClick={onCerrar} disabled={enviando} className="rounded-lg border px-3 py-1.5 text-[0.82rem] font-semibold" style={{ borderColor: "var(--border)" }}>Cancelar</button>
        <button
          type="button" disabled={enviando} onClick={() => void confirmar()}
          className="rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold text-white disabled:opacity-50" style={{ background: t.color }}
        >{enviando ? t.enviando : t.boton}</button>
      </div>
    </Modal>
  );
}
