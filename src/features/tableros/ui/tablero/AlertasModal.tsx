"use client";

// Popup del botón GENERAL de alertas del tablero (pedido 2026-12-10; reemplaza a la columna «Alertas» y al botón «Datos faltantes»):
//   1. Alertas — lo que está mal en cada elemento (CPM del subelemento fuera del padre, fecha límite vencida…; dominio/alertas.ts).
//   2. Datos para calcular el costo — a qué elemento le falta CPM, horas por día, Responsable o el Costo Hora de su rol.
//   3. Datos para las métricas — la revisión «Datos faltantes» de un proyecto nacido de una iniciativa (solo lo que falta).
// El nombre de cada elemento abre su detalle (el «ojito»).

import Modal from "@/components/Modal";
import { ErrorBox, Loader } from "@/components/ui";
import { PuntosRevision } from "./PuntosRevision";
import type { RevisionProyecto } from "../../dominio/revision-proyecto";
import { Boton } from "../comun";

export interface AvisosDeElemento {
  id: string;
  nombre: string;
  /** Dónde está: «Grupo» o «Grupo › Elemento padre». */
  ruta: string;
  avisos: string[];
}

export interface EstadoRevision {
  revision: RevisionProyecto | null;
  error: string | null;
  cargando: boolean;
  onActualizar(): void;
}

function ListaAvisos({ titulo, explicacion, filas, color, onVer }: {
  titulo: string; explicacion: string; filas: AvisosDeElemento[]; color: string; onVer(id: string): void;
}) {
  if (!filas.length) return null;
  return (
    <section className="mb-4">
      <h3 className="text-[0.78rem] font-semibold uppercase tracking-wide" style={{ color }}>{titulo} · {filas.length}</h3>
      <p className="mb-1 text-[0.75rem] text-[var(--text-muted)]">{explicacion}</p>
      <ul>
        {filas.map((f) => (
          <li key={f.id} className="py-2" style={{ borderBottom: "1px solid var(--border-subtle)" }}>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <button type="button" onClick={() => onVer(f.id)} className="text-left text-[0.85rem] font-semibold text-[var(--text-primary)] hover:underline" title="Ver el detalle de la fila">
                {f.nombre}
              </button>
              <span className="text-[0.72rem] text-[var(--text-muted)]">{f.ruta}</span>
            </div>
            <ul className="mt-0.5 list-disc pl-5 text-[0.8rem] text-[var(--text-secondary)]">
              {f.avisos.map((a, i) => <li key={i}>{a}</li>)}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AlertasModal({ alertas, faltanCosto, revision, onVer, onCerrar }: {
  alertas: AvisosDeElemento[];
  faltanCosto: AvisosDeElemento[];
  /** null = este tablero no se revisa para las métricas (no nació de una iniciativa o no puede verlo completo). */
  revision: EstadoRevision | null;
  onVer(id: string): void;
  onCerrar(): void;
}) {
  const r = revision?.revision;
  const pendientesMetricas = r?.faltan ?? 0;
  const nada = !alertas.length && !faltanCosto.length && !pendientesMetricas;
  return (
    <Modal open onClose={onCerrar} width={760} label="Alertas y datos faltantes">
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Alertas y datos faltantes</h2>
        <p className="mt-0.5 text-[0.8rem] text-[var(--text-muted)]">Lo que está mal o incompleto en el tablero. Corrígelo en la tabla: la luz se apaga cuando no queda nada.</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {nada && !revision?.cargando && <p className="py-4 text-[0.85rem]" style={{ color: "var(--ok)" }}>Todo en orden: no hay alertas ni datos faltantes.</p>}
        <ListaAvisos
          titulo="Alertas" color="var(--bad)" filas={alertas} onVer={onVer}
          explicacion="CPM de un subelemento fuera del de su elemento, fecha límite vencida con el status sin avanzar, Responsable sin CPM o Responsable con otras tareas en el mismo periodo (riesgo por sobrecarga)."
        />
        <ListaAvisos
          titulo="Datos para calcular el costo" color="var(--warn)" filas={faltanCosto} onVer={onVer}
          explicacion="Sin estos datos el elemento no suma a las horas plan, el Plan Cost ni el Final Cost."
        />
        {revision && (
          <section className="mb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[0.78rem] font-semibold uppercase tracking-wide" style={{ color: pendientesMetricas ? "var(--bad)" : "var(--text-muted)" }}>
                Datos para las métricas{r ? ` · ${pendientesMetricas}` : ""}
              </h3>
              <button
                type="button" onClick={revision.onActualizar} disabled={revision.cargando}
                className="rounded-lg border px-2.5 py-1 text-[0.75rem] font-semibold disabled:opacity-50" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
              >{revision.cargando ? "Revisando…" : "Volver a revisar"}</button>
            </div>
            <p className="mb-1 text-[0.75rem] text-[var(--text-muted)]">Lo que le falta al proyecto para medirse bien en EVM, Cumplimiento, Calidad y Beneficio.</p>
            {revision.error && <ErrorBox msg={revision.error} />}
            {!r && revision.cargando && <Loader />}
            {r && (pendientesMetricas
              ? <PuntosRevision revision={r} soloPendientes />
              : <p className="text-[0.8rem]" style={{ color: "var(--ok)" }}>Completo: ya se mide correctamente.</p>)}
          </section>
        )}
      </div>

      <div className="flex shrink-0 justify-end border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <Boton primario onClick={onCerrar}>Cerrar</Boton>
      </div>
    </Modal>
  );
}
