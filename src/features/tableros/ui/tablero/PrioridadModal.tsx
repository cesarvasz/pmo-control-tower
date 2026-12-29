"use client";

// Popup del ✎ de «Prioridad GG» (pedido 2026-12-29): liga a mano el proyecto a una prioridad de Gerencia General (tablero Estrategia) cuando
// no llega a ninguna por su iniciativa. Solo sirve para /prioridades: no cambia la Estrategia que el resto de la app le da al proyecto.

import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import type { PrioridadCorta } from "../../dominio/prioridades";
import { Boton, estiloControl, Nota } from "../comun";

export default function PrioridadModal({ actual, opciones, onGuardar, onCerrar }: {
  actual: PrioridadCorta | null;
  opciones: PrioridadCorta[];
  /** null = quitarla. */
  onGuardar(estrategiaId: string | null): Promise<void>;
  onCerrar(): void;
}) {
  const [elegida, setElegida] = useState(actual?.id ?? "");
  const [fallo, setFallo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  // Por año, del más nuevo al más viejo (las opciones ya vienen así).
  const porAnio = useMemo(() => {
    const m = new Map<number, PrioridadCorta[]>();
    for (const o of opciones) m.set(o.anio, [...(m.get(o.anio) ?? []), o]);
    return [...m];
  }, [opciones]);

  async function guardar(valor: string | null) {
    setFallo(null); setGuardando(true);
    try { await onGuardar(valor); onCerrar(); } catch (e) { setFallo(e instanceof Error ? e.message : "No se pudo guardar"); } finally { setGuardando(false); }
  }

  return (
    <Modal open onClose={onCerrar} width={480} label="Prioridad GG del proyecto">
      <div className="flex flex-col gap-3 p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Prioridad GG del proyecto</h2>
          <p className="text-[0.8rem] text-[var(--text-muted)]">
            Este proyecto no llega a ninguna prioridad por una iniciativa. Elige a cuál pertenece para que salga en Prioridades C807 con sus
            avances, hitos y riesgos. No cambia nada más del proyecto.
          </p>
        </div>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        {opciones.length === 0 ? (
          <Nota>El tablero Estrategia no tiene prioridades con Año.</Nota>
        ) : (
          <label className="block">
            <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Prioridad</span>
            <select
              value={elegida} onChange={(e) => setElegida(e.target.value)} autoFocus
              {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}
            >
              <option value="" disabled>Elige una prioridad…</option>
              {porAnio.map(([anio, ps]) => (
                <optgroup key={anio} label={String(anio)}>
                  {ps.map((p) => <option key={p.id} value={p.id}>{p.corto === p.nombre ? p.nombre : `${p.corto} — ${p.nombre}`}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            {actual && <Boton onClick={() => { void guardar(null); }} disabled={guardando} title="El proyecto queda sin prioridad">Quitar la prioridad</Boton>}
          </div>
          <div className="flex gap-2">
            <Boton onClick={onCerrar} disabled={guardando}>Cancelar</Boton>
            <Boton primario onClick={() => { void guardar(elegida); }} disabled={guardando || !elegida || elegida === actual?.id}>
              {guardando ? "Guardando…" : "Guardar"}
            </Boton>
          </div>
        </div>
      </div>
    </Modal>
  );
}
