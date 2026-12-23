"use client";

// Los puntos de la revisión «datos para las métricas» de un proyecto nacido de una iniciativa (lo que le falta para medirse bien en EVM,
// Cumplimiento, Calidad y Beneficio), por sección. Los muestra la ventana de alertas del tablero, que es donde el PM los ve mientras llena
// el tablero (desde 2026-12-23 ya no se muestran en Aprobadas al asignar la Clase).

import type { PuntoRevision, RevisionProyecto, SeccionRevision } from "../../dominio/revision-proyecto";

const SECCIONES: [SeccionRevision, string][] = [["proyecto", "Del proyecto"], ["estructura", "Estructura del tablero"], ["elementos", "Elementos"]];

function Punto({ p }: { p: PuntoRevision }) {
  const color = p.ok ? "var(--ok)" : p.importancia === "requerido" ? "var(--bad)" : "var(--warn)";
  return (
    <li className="flex gap-2.5 py-2" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
      <span className="mt-0.5 w-4 shrink-0 text-center text-[0.9rem] font-bold" style={{ color }} aria-label={p.ok ? "Completo" : p.importancia === "requerido" ? "Falta (requerido)" : "Falta (recomendado)"}>
        {p.ok ? "✓" : p.importancia === "requerido" ? "✕" : "!"}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[0.85rem] font-semibold text-[var(--text-primary)]">{p.titulo}</span>
          {!p.ok && (
            <span className="rounded-full border px-1.5 py-px text-[0.65rem] font-semibold uppercase tracking-wide" style={{ borderColor: color, color }}>
              {p.importancia}
            </span>
          )}
        </div>
        <p className="text-[0.8rem] text-[var(--text-secondary)]">{p.detalle}</p>
        {p.ejemplos && p.ejemplos.length > 0 && (
          <ul className="mt-1 list-disc pl-5 text-[0.76rem] text-[var(--text-muted)]">
            {p.ejemplos.map((x, i) => <li key={i}>{x}</li>)}
            {p.cantidad !== undefined && p.cantidad > p.ejemplos.length && <li>… y {p.cantidad - p.ejemplos.length} más</li>}
          </ul>
        )}
      </div>
    </li>
  );
}

/** Los puntos de la revisión por sección. `soloPendientes`: solo lo que falta (el popup de alertas del tablero). */
export function PuntosRevision({ revision, soloPendientes = false }: { revision: RevisionProyecto; soloPendientes?: boolean }) {
  return (
    <>
      {SECCIONES.map(([clave, titulo]) => {
        const puntos = revision.puntos.filter((p) => p.seccion === clave && (!soloPendientes || !p.ok));
        return puntos.length === 0 ? null : (
          <section key={clave} className="mb-3">
            <h3 className="mb-0.5 text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{titulo}</h3>
            <ul>{puntos.map((p) => <Punto key={p.clave} p={p} />)}</ul>
          </section>
        );
      })}
    </>
  );
}
