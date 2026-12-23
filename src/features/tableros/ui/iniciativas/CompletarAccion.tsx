"use client";

// «✓ Completar» una acción del timeline (la Meeting 1 o la Meeting 2): muestra la fecha y hora que se van a anotar, pide elegir la
// SIGUIENTE acción y confirma. Aprobarla ya NO pide la Clase (2026-12-09): solo se confirma que se quiere aprobar; la Clase la asigna
// un Admin después en Calidad y Cumplimiento → Aprobadas. Es un panel dentro del pop-up (no otra ventana encima).
// Sin el Tipo de iniciativa no se puede aprobar (2026-12-23): se avisa y el botón queda apagado (el servidor también lo rechaza).

import { useState } from "react";
import { Boton, Nota } from "../comun";
import { controlPanel, estiloControlPanel, etiquetaPanel, foco, PanelAccion } from "./estilo";
import {
  fechaValida, recordatorioPlanFuturo, siguientesDe,
  OPCION_COMPLETAR, type AccionCompletable, type OpcionCompletar,
} from "../../dominio/acciones-iniciativa";
import { ESPERA_INTERVALO_DIAS, ESPERA_MAX_CORREOS } from "@/lib/ini";

/** «16 nov 2026 · 15:42» en hora de Guatemala. */
export const fmtMomento = (d: Date) =>
  `${d.toLocaleDateString("es-GT", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Guatemala" })} · ${d.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Guatemala" })}`;

export const fmtDia = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString("es-GT", { day: "numeric", month: "short", year: "numeric" });
export const diaGT = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Guatemala" });

const chip = `cursor-pointer rounded-md border px-3 py-1.5 text-[0.8rem] font-semibold transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-60 ${foco}`;

export default function CompletarAccion({ accion, faltaParaAprobar = [], onConfirmar, onCancelar }: {
  /** La acción que se completa: de ella depende qué siguientes acciones se ofrecen (tras la Meeting 2 ya no está la Meeting 2). */
  accion: AccionCompletable;
  /** Lo que le falta para poder aprobarla (el Tipo de iniciativa); vacío = se puede. */
  faltaParaAprobar?: string[];
  /** Rechaza con el mensaje si no se pudo guardar. */
  onConfirmar(d: { siguiente: OpcionCompletar; fecha?: string }): Promise<void>;
  onCancelar(): void;
}) {
  const [ahora] = useState(() => new Date());
  // Una iniciativa regresada solo se puede volver a aprobar: esa opción ya viene elegida.
  const [siguiente, setSiguiente] = useState<OpcionCompletar | null>(accion === "Regresada" ? "Aprobada" : null);
  const [fecha, setFecha] = useState("");
  // Plan Futuro: la fecha en que se retoma tiene que ser posterior a hoy (hora de Guatemala)
  const manana = diaGT(new Date(ahora.getTime() + 24 * 3600_000));
  const fechaOk = fechaValida(fecha) !== null && fecha >= manana;
  const recordatorio = fechaOk ? recordatorioPlanFuturo(fecha) : null;
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bloqueaAprobar = siguiente === "Aprobada" && faltaParaAprobar.length > 0;
  const listo = !!siguiente && (siguiente !== "Plan Futuro" || fechaOk) && !bloqueaAprobar;

  async function confirmar() {
    if (!siguiente || !listo || enviando) return;
    setEnviando(true); setError(null);
    try {
      await onConfirmar({ siguiente, ...(siguiente === "Plan Futuro" ? { fecha } : {}) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar");
      setEnviando(false);
    }
  }

  const opcion = (activa: boolean) => (activa
    ? { borderColor: "var(--accent)", background: "color-mix(in srgb, var(--accent) 14%, var(--bg-surface))", color: "var(--text-primary)", boxShadow: "inset 0 0 0 1px var(--accent)" }
    : { borderColor: "var(--border)", background: "var(--bg-surface)", color: "var(--text-primary)" });

  return (
    <PanelAccion
      titulo={accion === "Regresada" ? <>Volver a aprobar la iniciativa</> : <>Completar «{accion}»</>}
      etiqueta={accion === "Regresada" ? "Volver a aprobar la iniciativa" : `Completar ${accion}`} onCerrar={onCancelar}
      subtitulo={<>Se anota al confirmar: <strong className="font-semibold text-[var(--text-secondary)]">{fmtMomento(ahora)}</strong> (hora de Guatemala)</>}
    >

      <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Siguiente acción">
        <span className={etiquetaPanel}>{accion === "Sin Beneficio Definido" ? "¿Cómo se completa?" : "¿Cuál es la siguiente acción?"} <span className="text-[var(--bad)]">*</span></span>
        <div className="flex flex-wrap gap-2">
          {siguientesDe(accion).map((a) => (
            <button
              key={a} type="button" role="radio" aria-checked={siguiente === a} disabled={enviando}
              onClick={() => { setSiguiente(a); if (a !== "Plan Futuro") setFecha(""); }} className={chip} style={opcion(siguiente === a)}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      {bloqueaAprobar && (
        <Nota tono="mal">
          Para aprobarla falta: <strong>{faltaParaAprobar.join(", ")}</strong>. Llénalo en la pestaña Datos (sección «Beneficio, presupuesto y KPI») y vuelve a intentarlo.
        </Nota>
      )}

      {siguiente === "Aprobada" && !bloqueaAprobar && (
        <div className="flex flex-col gap-1">
          <span className={etiquetaPanel}>¿Quieres aprobar esta iniciativa?</span>
          <p className="text-[0.78rem] text-[var(--text-muted)]">
            Queda <strong className="text-[var(--text-secondary)]">Aprobada</strong> y {accion === "Regresada" ? "vuelve" : "entra"} a Calidad y Cumplimiento → Aprobadas, donde un Admin le asigna la Clase (A, B o C).
          </p>
        </div>
      )}

      {siguiente === "Plan Futuro" && (
        <div className="flex flex-col gap-1.5">
          <label className="flex flex-col gap-1">
            <span className={etiquetaPanel}>¿Cuándo se va a retomar? <span className="text-[var(--bad)]">*</span></span>
            <input
              type="date" value={fecha} min={manana} disabled={enviando} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha en que se retoma"
              className={`${controlPanel} w-fit`} style={estiloControlPanel}
            />
          </label>
          <p className="text-[0.78rem] text-[var(--text-muted)]">
            {recordatorio
              ? <>Recordatorio: <strong className="text-[var(--text-secondary)]">{fmtDia(recordatorio)}</strong> (5 días hábiles antes de retomarla).</>
              : "Se te recordará 5 días hábiles antes de esa fecha."}
          </p>
        </div>
      )}

      {siguiente === OPCION_COMPLETAR && (
        <p className="text-[0.78rem] text-[var(--text-muted)]">
          Se cierra sin aprobar: queda en verde con el mismo status («Sin Valor Def») y ya no se espera ninguna acción más. Se pausan los recordatorios (casilla PKU).
        </p>
      )}

      {siguiente === "Sin Beneficio Definido" && (
        <p className="text-[0.78rem] text-[var(--text-muted)]">
          Usa los mismos recordatorios que «Sin Valor Def»: un correo al CKU cada {ESPERA_INTERVALO_DIAS} días hábiles (máximo {ESPERA_MAX_CORREOS}), contando desde hoy.
          Marcar PKU los pausa.
        </p>
      )}

      {error && <Nota tono="mal">{error}</Nota>}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
        {!listo && (
          <span className="mr-auto text-[0.75rem] text-[var(--text-muted)]">
            {!siguiente ? "Elige la siguiente acción para poder completarla." : bloqueaAprobar ? `Falta: ${faltaParaAprobar.join(", ")}.` : "Elige la fecha en que se retoma (posterior a hoy)."}
          </span>
        )}
        <Boton type="button" onClick={onCancelar} disabled={enviando}>Cancelar</Boton>
        <Boton primario onClick={() => void confirmar()} disabled={!listo || enviando}>{enviando ? (siguiente === "Aprobada" ? "Aprobando…" : "Completando…") : siguiente === "Aprobada" ? "✓ Sí, aprobar" : "✓ Completar"}</Boton>
      </div>
    </PanelAccion>
  );
}
