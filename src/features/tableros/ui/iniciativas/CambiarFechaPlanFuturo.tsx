"use client";

// «Cambiar fecha» de una iniciativa en Plan Futuro: la fecha en que se retoma. Es un panel dentro del pop-up (como «Completar»).
// Por ahora solo existe en la etapa Plan Futuro. La regla (posterior a hoy y distinta de la actual) es la misma que revisa el servidor
// (planCambiarFechaPlanFuturo); el recordatorio de 5 días hábiles antes se recalcula solo de la nueva fecha.

import { useState } from "react";
import { Boton, Nota } from "../comun";
import { controlPanel, estiloControlPanel, etiquetaPanel, PanelAccion } from "./estilo";
import { diaGT, fmtDia } from "./CompletarAccion";
import { fechaValida, recordatorioPlanFuturo } from "../../dominio/acciones-iniciativa";

export default function CambiarFechaPlanFuturo({ actual, onGuardar, onCancelar }: {
  /** La fecha que tiene hoy (YYYY-MM-DD), o null si no tiene. */
  actual: string | null;
  /** Rechaza con el mensaje si no se pudo guardar. */
  onGuardar(fecha: string): Promise<void>;
  onCancelar(): void;
}) {
  const [ahora] = useState(() => new Date());
  const manana = diaGT(new Date(ahora.getTime() + 24 * 3600_000));
  // Arranca con la fecha actual si todavía es válida (así solo se mueve); si ya pasó, vacía.
  const [fecha, setFecha] = useState(actual && actual >= manana ? actual : "");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fechaOk = fechaValida(fecha) !== null && fecha >= manana;
  const listo = fechaOk && fecha !== actual;
  const recordatorio = fechaOk ? recordatorioPlanFuturo(fecha) : null;

  async function guardar() {
    if (!listo || enviando) return;
    setEnviando(true); setError(null);
    try {
      await onGuardar(fecha);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
      setEnviando(false);
    }
  }

  return (
    <PanelAccion
      titulo="Cambiar la fecha de Plan Futuro" etiqueta="Cambiar la fecha de Plan Futuro" onCerrar={onCancelar}
      subtitulo={actual
        ? <>Fecha actual: <strong className="font-semibold text-[var(--text-secondary)]">{fmtDia(actual)}</strong></>
        : "Todavía no tiene fecha."}
    >
      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-1">
          <span className={etiquetaPanel}>¿Cuándo se va a retomar? <span className="text-[var(--bad)]">*</span></span>
          <input
            type="date" value={fecha} min={manana} disabled={enviando} autoFocus
            onChange={(e) => setFecha(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void guardar(); } }}
            aria-label="Nueva fecha en que se retoma" className={`${controlPanel} w-fit`} style={estiloControlPanel}
          />
        </label>
        <p className="text-[0.78rem] text-[var(--text-muted)]">
          {recordatorio
            ? <>Recordatorio: <strong className="text-[var(--text-secondary)]">{fmtDia(recordatorio)}</strong> (5 días hábiles antes de retomarla).</>
            : "Se te recordará 5 días hábiles antes de esa fecha."}
        </p>
      </div>

      {error && <Nota tono="mal">{error}</Nota>}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
        {!listo && (
          <span className="mr-auto text-[0.75rem] text-[var(--text-muted)]">
            {fechaOk ? "Elige una fecha distinta de la actual." : "Elige la fecha en que se retoma (posterior a hoy)."}
          </span>
        )}
        <Boton type="button" onClick={onCancelar} disabled={enviando}>Cancelar</Boton>
        <Boton primario onClick={() => void guardar()} disabled={!listo || enviando}>{enviando ? "Guardando…" : "Guardar fecha"}</Boton>
      </div>
    </PanelAccion>
  );
}
