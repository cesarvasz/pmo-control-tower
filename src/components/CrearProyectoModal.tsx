"use client";

// Popup de «Aprobadas» al asignar la Clase a una iniciativa que todavía no tiene proyecto: confirma que se CREA su proyecto (no se deshace).
// Muestra el CÓDIGO que le tocará al proyecto (serie PM-2701, PM-2702…; pedido 2026-12-14). Un Admin puede usar ese o escribir otro que no se haya usado.
// Ya no pide fecha de inicio (2026-12-21): las fechas CPM se editan a mano en el tablero.

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { authedFetch } from "@/lib/api";

interface InfoCodigo {
  siguienteCodigo: string; puedeElegirCodigo: boolean;
  validacion?: { ok: true; codigo: string } | { ok: false; error: string };
}

export default function CrearProyectoModal({ titulo, plantilla, clase, onConfirmar, onCerrar }: {
  titulo: string; plantilla: string; clase: string; onConfirmar(codigo?: string): void; onCerrar(): void;
}) {
  const [info, setInfo] = useState<InfoCodigo | null>(null);
  const [falloInfo, setFalloInfo] = useState("");
  const [otro, setOtro] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [errorCodigo, setErrorCodigo] = useState("");
  const [revisando, setRevisando] = useState(false);

  // El código que le tocaría hoy (se pide al abrir, no antes: otro proyecto pudo tomar el que se veía).
  useEffect(() => {
    let vivo = true;
    authedFetch("/api/iniciativas/clase?codigo=1")
      .then(async (r) => {
        const j = (await r.json().catch(() => ({}))) as Partial<InfoCodigo> & { error?: string };
        if (!r.ok || !j.siguienteCodigo) throw new Error(j.error || `HTTP ${r.status}`);
        if (vivo) setInfo({ siguienteCodigo: j.siguienteCodigo, puedeElegirCodigo: j.puedeElegirCodigo === true });
      })
      .catch((e) => { if (vivo) setFalloInfo(e instanceof Error ? e.message : "error"); });
    return () => { vivo = false; };
  }, []);

  async function confirmar() {
    if (!otro || !codigo.trim()) { onConfirmar(); return; }
    setRevisando(true); setErrorCodigo("");
    try {
      const r = await authedFetch(`/api/iniciativas/clase?codigo=${encodeURIComponent(codigo.trim())}`);
      const j = (await r.json().catch(() => ({}))) as Partial<InfoCodigo> & { error?: string };
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      if (!j.validacion?.ok) { setErrorCodigo(j.validacion?.error ?? "No se pudo revisar el código"); return; }
      onConfirmar(j.validacion.codigo);
    } catch (e) {
      setErrorCodigo(e instanceof Error ? e.message : "No se pudo revisar el código");
    } finally {
      setRevisando(false);
    }
  }

  const etiqueta = "mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide";
  return (
    <Modal open onClose={onCerrar} width={480} label="Crear el proyecto">
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-[1rem] font-bold">Crear el proyecto</h2>
        <p className="mt-1 text-[0.8rem]" style={{ color: "var(--text-muted)" }}>{titulo}</p>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[0.84rem]">
        <p>
          La plantilla «{plantilla}» le asigna la <strong>Clase {clase}</strong> y se crea su tablero de proyecto (fuera de Monday).
          Las fechas CPM de cada elemento se capturan después en el tablero.
        </p>
        <div>
          <span className={etiqueta} style={{ color: "var(--text-muted)" }}>Código del proyecto</span>
          {falloInfo ? (
            <p className="text-[0.78rem]" style={{ color: "var(--bad)" }}>No se pudo calcular el código: {falloInfo}</p>
          ) : !info ? (
            <p className="text-[0.8rem]" style={{ color: "var(--text-muted)" }}>Calculando…</p>
          ) : (
            <>
              <p>
                <strong className="text-[1rem]" style={{ color: otro ? "var(--text-muted)" : "var(--accent)" }}>{info.siguienteCodigo}</strong>{" "}
                <span className="text-[0.78rem]" style={{ color: "var(--text-muted)" }}>{otro ? "(sugerido)" : "(se toma automáticamente)"}</span>
              </p>
              {info.puedeElegirCodigo && (
                <div className="mt-1.5 space-y-1.5">
                  <label className="flex items-center gap-1.5 text-[0.8rem]">
                    <input type="checkbox" checked={otro} onChange={(e) => { setOtro(e.target.checked); setErrorCodigo(""); }} />
                    Usar otro código (que no se haya usado)
                  </label>
                  {otro && (
                    <input
                      value={codigo} onChange={(e) => { setCodigo(e.target.value); setErrorCodigo(""); }} placeholder="PM-2705" maxLength={10}
                      className="rounded-lg border px-3 py-1.5 text-[0.85rem]" style={{ borderColor: errorCodigo ? "var(--bad)" : "var(--border)", background: "var(--bg-base)" }}
                    />
                  )}
                  {errorCodigo && <p className="text-[0.78rem]" style={{ color: "var(--bad)" }}>{errorCodigo}</p>}
                </div>
              )}
            </>
          )}
        </div>
        <p className="text-[0.76rem]" style={{ color: "var(--text-muted)" }}>Crear el proyecto no se deshace.</p>
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <button type="button" onClick={onCerrar} className="rounded-lg border px-3 py-1.5 text-[0.82rem] font-semibold" style={{ borderColor: "var(--border)" }}>Cancelar</button>
        <button
          type="button" disabled={revisando || (!info && !falloInfo) || (otro && !codigo.trim())} onClick={() => void confirmar()}
          className="rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}
        >{revisando ? "Revisando…" : "Crear proyecto"}</button>
      </div>
    </Modal>
  );
}
