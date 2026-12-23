"use client";

// Aviso de RIESGO POR SOBRECARGA (pedido 2026-12-23; reglas en dominio/carga.ts). Sale al elegir un Responsable o mover el CPM cuando
// alguno de sus Responsables ya tiene otras tareas en ese periodo. Solo ADVIERTE (decisión del usuario): el cambio ya quedó guardado;
// desde aquí se puede dejar así o pasarle la tarea a otra persona, viendo cuántas tareas tiene cada una en el mismo periodo.

import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { claveNombre } from "../../dominio/personas";
import { personaConRol } from "../../dominio/tipos-columna/persona";
import { estaVencida, nTareas, textoPeriodo, textoTarea, type Traslape } from "../../dominio/carga";
import type { Rango } from "../../dominio/tipos-columna/timeline";
import type { PersonaCorta } from "../celdas";
import { Boton, estiloControl } from "../comun";

export interface AvisoDeCarga {
  elementoId: string;
  columnaId: string;
  /** «Grupo › Elemento». */
  elemento: string;
  periodo: Rango;
  traslapes: Traslape[];
  /** Si la columna Responsable fija un rol del directorio, solo se ofrecen personas de ese rol. */
  rolColumna?: string | null;
}

/** Las tareas de una persona en el periodo, una por línea. */
export function ListaTareas({ traslape, hoy }: { traslape: Traslape; hoy: string }) {
  return (
    <ul className="mt-1 list-disc pl-5 text-[0.8rem] text-[var(--text-secondary)]">
      {traslape.tareas.map((t) => (
        <li key={t.elementoId}>
          {textoTarea(t)} <span className="text-[var(--text-muted)]">· {textoPeriodo(t)}</span>
          {estaVencida(t, hoy) && <span style={{ color: "var(--bad)" }}> · vencida, sigue abierta</span>}
        </li>
      ))}
    </ul>
  );
}

/** Elegir a una persona viendo cuántas tareas tiene en el periodo (las libres primero). */
export function ElegirConCarga({ personas, conteo, excluir, rol, onElegir }: {
  personas: PersonaCorta[]; conteo: Map<string, number>; excluir: string[]; rol?: string | null; onElegir(id: string): void;
}) {
  const [q, setQ] = useState("");
  const opciones = useMemo(() => personas
    .filter((p) => p.activo && !excluir.includes(p.id) && personaConRol(p.rol, rol ?? undefined))
    .filter((p) => !q || claveNombre(p.nombre).includes(claveNombre(q)))
    .map((p) => ({ ...p, n: conteo.get(p.id) ?? 0 }))
    .sort((a, b) => a.n - b.n || a.nombre.localeCompare(b.nombre, "es")), [personas, excluir, rol, q, conteo]);
  return (
    <div>
      <input placeholder="Buscar persona…" value={q} onChange={(e) => setQ(e.target.value)} style={estiloControl.style} className={`${estiloControl.className} mb-1.5 w-full`} />
      <div className="max-h-56 overflow-y-auto rounded border" style={{ borderColor: "var(--border)" }}>
        {opciones.map((p) => (
          <button
            key={p.id} type="button" onClick={() => onElegir(p.id)}
            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[0.82rem] hover:bg-[var(--bg-hover)]"
          >
            <span className="truncate text-[var(--text-primary)]">{p.nombre}</span>
            <span className="shrink-0 text-[0.75rem] font-semibold" style={{ color: p.n ? "var(--text-muted)" : "var(--ok)" }}>
              {p.n ? nTareas(p.n) : "Disponible"}
            </span>
          </button>
        ))}
        {!opciones.length && <div className="px-2.5 py-2 text-[0.78rem] text-[var(--text-muted)]">Sin personas.</div>}
      </div>
    </div>
  );
}

export default function AvisoCarga({ aviso, personas, conteo, hoy, puedeCambiar, onReemplazar, onCerrar }: {
  aviso: AvisoDeCarga;
  personas: PersonaCorta[];
  /** Tareas de cada persona en el periodo (sin contar este elemento). */
  conteo: Map<string, number>;
  hoy: string;
  puedeCambiar: boolean;
  /** Pasarle la tarea de `de` a `a` (los demás Responsables se quedan). */
  onReemplazar(de: string, a: string): void;
  onCerrar(): void;
}) {
  const nombre = new Map(personas.map((p) => [p.id, p.nombre]));
  const [de, setDe] = useState(aviso.traslapes[0]?.personaId ?? "");
  const [cambiando, setCambiando] = useState(false);
  const enTarea = aviso.traslapes.map((t) => t.personaId);
  return (
    <Modal open onClose={onCerrar} width={620} label="Riesgo por sobrecarga">
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-base font-semibold" style={{ color: "var(--warn)" }}>⚠ Riesgo por sobrecarga</h2>
        <p className="mt-0.5 text-[0.8rem] text-[var(--text-muted)]">
          {aviso.elemento} · {textoPeriodo(aviso.periodo)}. El cambio ya se guardó: esto es solo un aviso.
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {aviso.traslapes.map((t) => (
          <section key={t.personaId} className="mb-3">
            <h3 className="text-[0.85rem] font-semibold text-[var(--text-primary)]">
              {nombre.get(t.personaId) ?? "Una persona"} ya tiene {nTareas(t.tareas.length)} en ese periodo
            </h3>
            <ListaTareas traslape={t} hoy={hoy} />
          </section>
        ))}
        {puedeCambiar && (
          <section className="mt-2 border-t pt-3" style={{ borderColor: "var(--border-subtle)" }}>
            {!cambiando ? (
              <Boton onClick={() => setCambiando(true)}>Asignar a otra persona…</Boton>
            ) : (
              <>
                {aviso.traslapes.length > 1 && (
                  <label className="mb-2 flex items-center gap-2 text-[0.8rem] text-[var(--text-secondary)]">
                    Reemplazar a
                    <select value={de} onChange={(e) => setDe(e.target.value)} {...estiloControl}>
                      {aviso.traslapes.map((t) => <option key={t.personaId} value={t.personaId}>{nombre.get(t.personaId) ?? "¿?"}</option>)}
                    </select>
                  </label>
                )}
                <p className="mb-1.5 text-[0.78rem] text-[var(--text-muted)]">
                  Tareas de cada persona en {textoPeriodo(aviso.periodo)}; las disponibles van primero.
                </p>
                <ElegirConCarga
                  personas={personas} conteo={conteo} excluir={enTarea} rol={aviso.rolColumna}
                  onElegir={(a) => { onReemplazar(de, a); onCerrar(); }}
                />
              </>
            )}
          </section>
        )}
      </div>
      <div className="flex shrink-0 justify-end border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <Boton primario onClick={onCerrar}>Dejarlo así</Boton>
      </div>
    </Modal>
  );
}
