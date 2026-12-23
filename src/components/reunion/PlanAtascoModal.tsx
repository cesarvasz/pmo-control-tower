"use client";

// Plan de Acción de un atasco AUTOMÁTICO (los del Radar de Atascos) en la Reunión Diaria. El resto de la fila sale de los
// datos (Proyecto, Días, Atasco = motivo de Causas de atraso); aquí solo se escribe el plan, que se guarda por proyecto.
// Vacío = se muestra la acción que sugiere la app. Se guarda SOLO, como el formulario de las filas (FilaReunionModal).

import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";
import { MejorarTexto } from "@/components/MejorarTexto";
import { ATASCO_SIN_MOTIVO, normalizarPlanAtasco, type AtascoFila } from "@/lib/reunionDiaria";

/** Pausa al escribir antes de guardar. */
const ESPERA_MS = 700;

const campo = "w-full rounded-lg border px-2.5 py-1.5 text-[0.88rem] outline-none focus:border-[var(--accent)]";
const estiloCampo = { background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" } as const;

type EstadoGuardado = "sin-cambios" | "guardando" | "guardado" | "error";

export default function PlanAtascoModal({ atasco, inicial, onGuardar, onClose }: {
  atasco: AtascoFila;
  /** El plan escrito hasta ahora ("" = no hay: se ve el que sugiere la app). */
  inicial: string;
  onGuardar: (plan: string) => Promise<void>;
  /** Al cerrar, ya con todo guardado. */
  onClose: () => void;
}) {
  const [plan, setPlan] = useState(inicial);
  const [estado, setEstado] = useState<EstadoGuardado>("sin-cambios");
  const [err, setErr] = useState("");
  const [cerrando, setCerrando] = useState(false);

  // Un guardado a la vez (encadenados), para que un texto viejo no pise a uno nuevo.
  const [inicialNormal] = useState(() => normalizarPlanAtasco(inicial));
  const ultimoRef = useRef(inicialNormal);
  /** Lo último guardado (para la vista; ultimoRef es el mismo dato para la cadena de guardado). */
  const [guardado, setGuardado] = useState(inicialNormal);
  const planRef = useRef(plan);
  const cadena = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onGuardarRef = useRef(onGuardar);
  useEffect(() => { planRef.current = plan; onGuardarRef.current = onGuardar; });

  const guardarAhora = useCallback((): Promise<void> => {
    cadena.current = cadena.current.then(async () => {
      const texto = normalizarPlanAtasco(planRef.current);
      if (texto === ultimoRef.current) return;
      setEstado("guardando"); setErr("");
      try {
        await onGuardarRef.current(texto);
        ultimoRef.current = texto;
        setGuardado(texto);
        setEstado("guardado");
      } catch (e) {
        setErr(e instanceof Error ? e.message : "No se pudo guardar");
        setEstado("error");
      }
    });
    return cadena.current;
  }, []);

  useEffect(() => {
    if (normalizarPlanAtasco(plan) === ultimoRef.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void guardarAhora(); }, ESPERA_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [plan, guardarAhora]);

  const cerrar = async () => {
    if (cerrando) return;
    setCerrando(true);
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    await guardarAhora();
    onClose();
  };

  const sugerida = atasco.accionAuto ?? "";
  const hayPendiente = normalizarPlanAtasco(plan) !== guardado;
  const aviso = estado === "guardando" || cerrando ? "Guardando…"
    : estado === "error" ? err
    : hayPendiente ? "Cambios sin guardar…"
    : estado === "guardado" ? (guardado ? "✓ Guardado" : "✓ Guardado · se muestra la acción que sugiere la app")
    : "Los cambios se guardan solos.";

  return (
    <Modal open onClose={() => void cerrar()} width={620} label="Plan de Acción del atasco">
      <div className="flex items-start justify-between border-b px-6 py-4" style={{ borderColor: "var(--border)" }}>
        <div className="min-w-0">
          <div className="text-[1rem] font-bold text-[var(--text-primary)]">Plan de Acción · {atasco.proyecto}</div>
          {atasco.entregable && (
            <div className="mt-0.5 text-[0.78rem] text-[var(--text-muted)]">
              {atasco.entregableId && <b className="text-[var(--text-secondary)]">{atasco.entregableId} · </b>}
              {atasco.entregable}
            </div>
          )}
        </div>
        <button onClick={() => void cerrar()} className="shrink-0 rounded-lg px-2 py-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="Cerrar">✕</button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <div>
          <div className="mb-1 text-[0.75rem] font-semibold text-[var(--text-secondary)]">Atasco</div>
          <div className="rounded-lg px-2.5 py-1.5 text-[0.85rem]" style={{ background: "var(--bg-hover)", color: atasco.atasco === ATASCO_SIN_MOTIVO ? "var(--text-muted)" : "var(--text-primary)" }}
            title="Sale del motivo escrito en Causas de atraso (Status Ejecutivo del proyecto)">
            {atasco.atasco}
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-[0.75rem] font-semibold text-[var(--text-secondary)]">Plan de Acción</span>
          <textarea className={campo} style={estiloCampo} rows={5} value={plan} autoFocus maxLength={2000}
            onChange={(e) => setPlan(e.target.value)} placeholder={sugerida} />
          <MejorarTexto texto={plan} onTexto={setPlan} tipo="plan_accion" className="mt-1" />
          <span className="mt-0.5 block text-[0.7rem] text-[var(--text-muted)]">
            Escribe: Acción · Responsable · Fecha. Vacío = se muestra la que sugiere la app.
            {sugerida && !plan.trim() && (
              <> <button type="button" onClick={() => setPlan(sugerida)} className="font-semibold text-[var(--accent)] underline">Partir de la sugerida</button></>
            )}
          </span>
        </label>
      </div>

      <div className="flex items-center justify-between gap-3 border-t px-6 py-4" style={{ borderColor: "var(--border)" }}>
        <div className="text-[0.8rem]" style={{ color: estado === "error" ? "var(--bad)" : estado === "guardado" && !hayPendiente ? "var(--ok)" : "var(--text-muted)" }}>
          {aviso}
        </div>
        <button onClick={() => void cerrar()} disabled={cerrando}
          className="rounded-lg px-4 py-1.5 text-[0.82rem] font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}>
          {cerrando ? "Guardando…" : "Listo"}
        </button>
      </div>
    </Modal>
  );
}
