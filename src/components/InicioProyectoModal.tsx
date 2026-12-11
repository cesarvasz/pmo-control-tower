"use client";

// Popup de «Aprobadas» al asignar la Clase a una iniciativa que todavía no tiene proyecto (pedido 2026-12-11): pide la FECHA DE INICIO del proyecto.
// De ella se calcula todo el CPM (Fase 1, 2 y Launch) con los «Days» de cada elemento (features/tableros/dominio/cronograma-auto.ts).
// Crear el proyecto no se deshace, por eso este popup también hace de confirmación.

import { useState } from "react";
import Modal from "@/components/Modal";
import { esDiaHabil, esFechaIso, primerDiaHabil } from "@/features/tableros/dominio/cronograma-auto";
import { hoyLocal } from "@/features/tableros/dominio/formulas";

const fechaLarga = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-GT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export default function InicioProyectoModal({ titulo, plantilla, clase, onConfirmar, onCerrar }: {
  titulo: string; plantilla: string; clase: string; onConfirmar(fechaInicio: string): void; onCerrar(): void;
}) {
  const [fecha, setFecha] = useState(hoyLocal());
  const valida = esFechaIso(fecha) && fecha >= "2020-01-01" && fecha <= "2040-12-31";
  const arranca = valida ? primerDiaHabil(fecha) : null;

  return (
    <Modal open onClose={onCerrar} width={480} label="Fecha de inicio del proyecto">
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-[1rem] font-bold">Fecha de inicio del proyecto</h2>
        <p className="mt-1 text-[0.8rem]" style={{ color: "var(--text-muted)" }}>{titulo}</p>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[0.84rem]">
        <p>
          La plantilla «{plantilla}» le asigna la <strong>Clase {clase}</strong> y se crea su tablero de proyecto (fuera de Monday).
          Esta fecha es el inicio del primer elemento: el CPM de la Fase 1, la Fase 2 y Launch se calcula desde ella con los «Days» de cada elemento.
        </p>
        <label className="block">
          <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Fecha de inicio</span>
          <input
            type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} min="2020-01-01" max="2040-12-31" autoFocus
            className="rounded-lg border px-3 py-1.5 text-[0.85rem]" style={{ borderColor: valida ? "var(--border)" : "var(--bad)", background: "var(--bg-base)" }}
          />
        </label>
        {arranca && !esDiaHabil(fecha) && (
          <p className="text-[0.78rem]" style={{ color: "var(--warn)" }}>Esa fecha es fin de semana o asueto: el primer elemento arrancará el {fechaLarga(arranca)}.</p>
        )}
        {!valida && <p className="text-[0.78rem]" style={{ color: "var(--bad)" }}>Indica una fecha de inicio válida.</p>}
        <p className="text-[0.76rem]" style={{ color: "var(--text-muted)" }}>Crear el proyecto no se deshace. La fecha de inicio se puede cambiar después desde el tablero.</p>
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <button type="button" onClick={onCerrar} className="rounded-lg border px-3 py-1.5 text-[0.82rem] font-semibold" style={{ borderColor: "var(--border)" }}>Cancelar</button>
        <button
          type="button" disabled={!valida} onClick={() => onConfirmar(fecha)}
          className="rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}
        >Crear proyecto</button>
      </div>
    </Modal>
  );
}
