"use client";

// Popup «Datos faltantes» de un proyecto nacido de una Iniciativa aprobada (pestaña Aprobadas de Calidad & Cumplimiento): lo que le falta para
// medirse bien en las métricas. Lo arma el servidor (GET /api/iniciativas/proyecto) con lo mismo que ven las métricas; «Actualizar» lo vuelve
// a revisar después de completar datos en el tablero.

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { ErrorBox, Loader } from "@/components/ui";
import { authedFetch } from "@/lib/api";
import type { PuntoRevision, RevisionProyecto, SeccionRevision } from "@/features/tableros/dominio/revision-proyecto";

interface Respuesta { proyecto: { id: string; codigo: string; nombre: string }; revision: RevisionProyecto }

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

/** `url`: de dónde se lee la revisión (por Ini ID desde Aprobadas, o por tablero desde el propio tablero). `etiqueta`: lo que se muestra mientras carga.
 *  `puedeAbrirTablero` = false dentro del tablero (ya está en él). */
export default function DatosFaltantesModal({ url, etiqueta, puedeAbrirTablero, onCerrar }: {
  url: string; etiqueta: string; puedeAbrirTablero: boolean; onCerrar(): void;
}) {
  const [estado, setEstado] = useState<{ data: Respuesta | null; error: string; cargando: boolean }>({ data: null, error: "", cargando: true });
  const [vez, setVez] = useState(0); // sube con «Actualizar» para volver a revisar
  const { data, error, cargando } = estado;

  useEffect(() => {
    let vivo = true;
    authedFetch(url)
      .then(async (res) => {
        const j = (await res.json().catch(() => ({}))) as Partial<Respuesta> & { error?: string };
        if (!res.ok || !j.revision || !j.proyecto) throw new Error(j.error || `HTTP ${res.status}`);
        if (vivo) setEstado({ data: j as Respuesta, error: "", cargando: false });
      })
      .catch((e) => { if (vivo) setEstado((s) => ({ ...s, error: e instanceof Error ? e.message : "No se pudo revisar el proyecto", cargando: false })); });
    return () => { vivo = false; };
  }, [url, vez]);

  const actualizar = () => { setEstado((s) => ({ ...s, error: "", cargando: true })); setVez((v) => v + 1); };

  const r = data?.revision;
  const recomendados = r ? r.faltan - r.faltanRequeridos : 0;

  return (
    <Modal open onClose={onCerrar} width={760} label={`Datos faltantes de ${etiqueta}`}>
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Datos faltantes del proyecto</h2>
        <p className="mt-0.5 text-[0.8rem] text-[var(--text-muted)]">
          {data ? <><strong>{data.proyecto.codigo}</strong> · {data.proyecto.nombre}</> : <>{etiqueta}</>}
          {" — "}lo que le falta para medirse bien en EVM, Cumplimiento, Calidad y Beneficio.
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {error && <ErrorBox msg={error} />}
        {!data && cargando && <Loader />}
        {r && (
          <>
            <div className="mb-3 rounded-lg border px-3 py-2 text-[0.82rem]"
              style={{ borderColor: r.completo ? "var(--ok)" : "var(--bad)", color: r.completo ? "var(--ok)" : "var(--bad)" }}>
              {r.completo
                ? `Ya se mide correctamente.${recomendados ? ` Quedan ${recomendados} dato${recomendados === 1 ? "" : "s"} recomendado${recomendados === 1 ? "" : "s"}.` : ""}`
                : `Faltan ${r.faltanRequeridos} dato${r.faltanRequeridos === 1 ? "" : "s"} requerido${r.faltanRequeridos === 1 ? "" : "s"} para que se mida correctamente${recomendados ? ` (y ${recomendados} recomendado${recomendados === 1 ? "" : "s"})` : ""}.`}
            </div>
            <PuntosRevision revision={r} />
          </>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <div className="text-[0.75rem] text-[var(--text-muted)]">Completa los datos en el tablero y pulsa «Actualizar».</div>
        <div className="flex gap-2">
          {puedeAbrirTablero && data && (
            <a href={`/tableros?abrir=${data.proyecto.id}`} target="_blank" rel="noreferrer"
              className="rounded-lg border px-3.5 py-1.5 text-[0.82rem] font-semibold" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}>
              Abrir el tablero ↗
            </a>
          )}
          <button type="button" onClick={actualizar} disabled={cargando}
            className="rounded-lg border px-3.5 py-1.5 text-[0.82rem] font-semibold disabled:opacity-50" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}>
            {cargando ? "Revisando…" : "Actualizar"}
          </button>
          <button type="button" onClick={onCerrar} className="rounded-lg px-3.5 py-1.5 text-[0.82rem] font-semibold text-white" style={{ background: "var(--accent)" }}>Cerrar</button>
        </div>
      </div>
    </Modal>
  );
}
