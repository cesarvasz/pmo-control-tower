"use client";

// Popup del ✎ de «Inicio del proyecto» (vuelve 2026-12-28 como DATO): la fecha en que arranca el proyecto, en todo tablero de proyecto sea cual
// sea su plantilla o Clase. Solo se guarda y se muestra; NO mueve el CPM (las fechas CPM se editan a mano desde el 2026-12-21).

import { useState } from "react";
import Modal from "@/components/Modal";
import { FECHA_INICIO_MAX, FECHA_INICIO_MIN, fechaInicioValida } from "../../dominio/cpm";
import { hoyLocal } from "../../dominio/formulas";
import { Boton, estiloControl, Nota } from "../comun";

export default function FechaInicioModal({ actual, onGuardar, onCerrar }: {
  actual: string | null;
  /** null = quitar la fecha. */
  onGuardar(fechaInicio: string | null): Promise<void>;
  onCerrar(): void;
}) {
  const [fecha, setFecha] = useState(actual ?? hoyLocal());
  const [fallo, setFallo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const valida = fechaInicioValida(fecha);

  async function guardar(valor: string | null) {
    setFallo(null); setGuardando(true);
    try { await onGuardar(valor); onCerrar(); } catch (e) { setFallo(e instanceof Error ? e.message : "No se pudo guardar"); } finally { setGuardando(false); }
  }

  return (
    <Modal open onClose={onCerrar} width={460} label="Fecha de inicio del proyecto">
      <div className="flex flex-col gap-3 p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Fecha de inicio del proyecto</h2>
          <p className="text-[0.8rem] text-[var(--text-muted)]">
            El día en que arranca el proyecto. Es solo un dato: no cambia las fechas CPM de los entregables, que se editan en su columna.
          </p>
        </div>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        <label className="block">
          <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Fecha de inicio</span>
          <input
            type="date" value={fecha} min={FECHA_INICIO_MIN} max={FECHA_INICIO_MAX} onChange={(e) => setFecha(e.target.value)} autoFocus
            {...estiloControl} className={`${estiloControl.className} py-1.5`}
            style={{ ...estiloControl.style, ...(valida ? {} : { borderColor: "var(--bad)" }) }}
          />
        </label>
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            {actual && <Boton onClick={() => { void guardar(null); }} disabled={guardando} title="El proyecto queda sin fecha de inicio">Quitar la fecha</Boton>}
          </div>
          <div className="flex gap-2">
            <Boton onClick={onCerrar} disabled={guardando}>Cancelar</Boton>
            <Boton primario onClick={() => { void guardar(fecha); }} disabled={guardando || !valida || fecha === actual}>{guardando ? "Guardando…" : "Guardar"}</Boton>
          </div>
        </div>
      </div>
    </Modal>
  );
}
