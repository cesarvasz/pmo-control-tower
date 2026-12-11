"use client";

// Popup del ✎ de «Inicio del proyecto» (pedido 2026-12-11): la fecha de inicio de la que se calcula el CPM de todo el proyecto con los «Days» de cada
// elemento. Cambiarla mueve todo el cronograma; «Quitar la fecha» devuelve el CPM a manual (conserva las fechas que ya tenía).

import { useState } from "react";
import Modal from "@/components/Modal";
import { esDiaHabil, esFechaIso, primerDiaHabil } from "../../dominio/cronograma-auto";
import { hoyLocal } from "../../dominio/formulas";
import { Boton, estiloControl, Nota } from "../comun";

const fechaLarga = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-GT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export default function FechaInicioModal({ actual, onGuardar, onCerrar }: {
  actual: string | null;
  /** null = quitar la fecha (CPM manual). */
  onGuardar(fechaInicio: string | null): Promise<void>;
  onCerrar(): void;
}) {
  const [fecha, setFecha] = useState(actual ?? hoyLocal());
  const [fallo, setFallo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const valida = esFechaIso(fecha) && fecha >= "2020-01-01" && fecha <= "2040-12-31";

  async function guardar(valor: string | null) {
    setFallo(null); setGuardando(true);
    try { await onGuardar(valor); onCerrar(); } catch (e) { setFallo(e instanceof Error ? e.message : "No se pudo guardar"); } finally { setGuardando(false); }
  }

  return (
    <Modal open onClose={onCerrar} width={500} label="Fecha de inicio del proyecto">
      <div className="flex flex-col gap-3 p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Fecha de inicio del proyecto</h2>
          <p className="text-[0.8rem] text-[var(--text-muted)]">
            El primer elemento arranca ese día (o el primer día hábil después) y cada uno siguiente, el día hábil siguiente al fin del anterior.
            Cada elemento dura los días hábiles de su columna «Days». Al guardar se recalcula el CPM de todo el proyecto.
          </p>
        </div>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        <label className="block">
          <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Fecha de inicio</span>
          <input
            type="date" value={fecha} min="2020-01-01" max="2040-12-31" onChange={(e) => setFecha(e.target.value)} autoFocus
            {...estiloControl} className={`${estiloControl.className} py-1.5`}
            style={{ ...estiloControl.style, ...(valida ? {} : { borderColor: "var(--bad)" }) }}
          />
        </label>
        {valida && !esDiaHabil(fecha) && (
          <Nota>Esa fecha es fin de semana o asueto: el primer elemento arrancará el {fechaLarga(primerDiaHabil(fecha))}.</Nota>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            {actual && <Boton onClick={() => { void guardar(null); }} disabled={guardando} title="El CPM vuelve a capturarse a mano (conserva las fechas que ya tiene)">Quitar la fecha</Boton>}
          </div>
          <div className="flex gap-2">
            <Boton onClick={onCerrar} disabled={guardando}>Cancelar</Boton>
            <Boton primario onClick={() => { void guardar(fecha); }} disabled={guardando || !valida || fecha === actual}>{guardando ? "Guardando…" : "Guardar y recalcular"}</Boton>
          </div>
        </div>
      </div>
    </Modal>
  );
}
