"use client";

// Un solo botón «Administrar» con las acciones de estructura y administración del tablero (+ Grupo, + Columna, Actualizar a la plantilla,
// Guardar como plantilla, Archivar, Eliminar tablero…), para no llenar el encabezado de botones (pedido 2026-12-10). Solo lo ve un Admin.

import { useState } from "react";
import { Boton } from "../comun";
import { anclaDe, Popover } from "../celdas/comun";

export interface AccionMenu {
  etiqueta: string;
  /** Explicación corta debajo de la etiqueta. */
  detalle?: string;
  onClick(): void;
  /** Acción que saca algo de la vista (archivar): va al final, separada y en rojo. */
  peligro?: boolean;
  disabled?: boolean;
}

export default function MenuAdministrar({ acciones }: { acciones: AccionMenu[] }) {
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  if (acciones.length === 0) return null;
  const normales = acciones.filter((a) => !a.peligro);
  const peligrosas = acciones.filter((a) => a.peligro);
  const item = (a: AccionMenu) => (
    <button
      key={a.etiqueta} type="button" role="menuitem" disabled={a.disabled}
      onClick={() => { setAncla(null); a.onClick(); }}
      className="block w-full rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="block text-[0.82rem] font-semibold" style={{ color: a.peligro ? "var(--bad)" : "var(--text-primary)" }}>{a.etiqueta}</span>
      {a.detalle && <span className="block text-[0.7rem] leading-snug text-[var(--text-muted)]">{a.detalle}</span>}
    </button>
  );
  return (
    <>
      <Boton onClick={(e) => setAncla(anclaDe(e))} aria-haspopup="menu" aria-expanded={!!ancla} title="Acciones de administración del tablero (solo Admin)">
        <span className="inline-flex items-center gap-1.5">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
          Administrar
          <span aria-hidden className="text-[0.65rem]">▾</span>
        </span>
      </Boton>
      {ancla && (
        <Popover ancla={ancla} onCerrar={() => setAncla(null)} ancho={280}>
          <div role="menu" aria-label="Administrar tablero">
            {normales.map(item)}
            {peligrosas.length > 0 && normales.length > 0 && <div className="my-1 border-t" style={{ borderColor: "var(--border)" }} />}
            {peligrosas.map(item)}
          </div>
        </Popover>
      )}
    </>
  );
}
