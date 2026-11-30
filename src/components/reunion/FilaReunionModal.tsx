"use client";

// Alta / edición de una fila de la Reunión Diaria: Prioridad, Atasco (manual) o Necesito ayuda.
// Una prioridad puede enlazarse a un Proyecto o PML: entonces Estado, % Avance y Próximo hito salen de los
// datos (ver resolverPrioridades) y los campos manuales quedan como respaldo.

import { useId, useState, type ReactNode } from "react";
import Modal from "@/components/Modal";
import {
  ESTADOS_AYUDA, normalizarDatos,
  type DatosAtasco, type DatosAyuda, type DatosPorTipo, type DatosPrioridad, type TipoItem,
} from "@/lib/reunionDiaria";

export interface OpcionEnlace { tipo: "proyecto" | "pml"; id: string; etiqueta: string; pm: string }

const TITULO: Record<TipoItem, string> = { prioridad: "Prioridad", atasco: "Atasco", ayuda: "Solicitud de ayuda" };

const campo = "w-full rounded-lg border px-2.5 py-1.5 text-[0.88rem] outline-none focus:border-[var(--accent)]";
const estiloCampo = { background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" } as const;

export default function FilaReunionModal<T extends TipoItem>({ tipo, inicial, opcionesEnlace, nombres, proyectos, onGuardar, onClose }: {
  tipo: T;
  inicial: DatosPorTipo[T] | null;
  opcionesEnlace: OpcionEnlace[];
  nombres: string[];
  proyectos: string[];
  onGuardar: (datos: DatosPorTipo[T]) => Promise<void>;
  onClose: () => void;
}) {
  const [d, setD] = useState<DatosPorTipo[T]>(() => inicial ?? normalizarDatos(tipo, {}));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const idNombres = useId();
  const idProyectos = useId();
  const set = (k: string, v: unknown) => setD((prev) => ({ ...prev, [k]: v }));

  const principal = tipo === "prioridad" ? (d as DatosPrioridad).titulo : tipo === "atasco" ? (d as DatosAtasco).atasco : (d as DatosAyuda).solicitud;

  const guardar = async () => {
    if (!principal.trim()) { setErr("Falta el dato principal."); return; }
    setBusy(true); setErr("");
    try {
      await onGuardar(normalizarDatos(tipo, d));
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No se pudo guardar");
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} width={620} label={`${inicial ? "Editar" : "Agregar"} ${TITULO[tipo].toLowerCase()}`}>
      <div className="flex items-start justify-between border-b px-6 py-4" style={{ borderColor: "var(--border)" }}>
        <div className="text-[1rem] font-bold text-[var(--text-primary)]">{inicial ? "Editar" : "Agregar"} {TITULO[tipo].toLowerCase()}</div>
        <button onClick={onClose} className="shrink-0 rounded-lg px-2 py-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="Cerrar">✕</button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <datalist id={idNombres}>{nombres.map((n) => <option key={n} value={n} />)}</datalist>
        <datalist id={idProyectos}>{proyectos.map((n) => <option key={n} value={n} />)}</datalist>

        {tipo === "prioridad" && (() => {
          const p = d as DatosPrioridad;
          const valorEnlace = p.enlace ? `${p.enlace.tipo}:${p.enlace.id}` : "";
          return (
            <>
              <Campo label="Enlazar a un Proyecto o PML (opcional)" ayuda="Con enlace, Estado, % Avance y Próximo hito se llenan solos con los datos del día.">
                <select className={campo} style={estiloCampo} value={valorEnlace}
                  onChange={(e) => {
                    const op = opcionesEnlace.find((o) => `${o.tipo}:${o.id}` === e.target.value) ?? null;
                    setD((prev) => {
                      const q = prev as DatosPrioridad;
                      const nueva: DatosPrioridad = {
                        ...q,
                        enlace: op ? { tipo: op.tipo, id: op.id } : null,
                        titulo: q.titulo || (op ? op.etiqueta.replace(/^PML · /, "") : ""),
                        owner: q.owner || op?.pm || "",
                      };
                      return nueva as DatosPorTipo[T];
                    });
                  }}>
                  <option value="">Sin enlace (se escribe a mano)</option>
                  <optgroup label="Proyectos">
                    {opcionesEnlace.filter((o) => o.tipo === "proyecto").map((o) => <option key={o.id} value={`proyecto:${o.id}`}>{o.etiqueta}</option>)}
                  </optgroup>
                  <optgroup label="PML">
                    {opcionesEnlace.filter((o) => o.tipo === "pml").map((o) => <option key={o.id} value={`pml:${o.id}`}>{o.etiqueta}</option>)}
                  </optgroup>
                </select>
              </Campo>
              <Campo label="Proyecto / Prioridad *">
                <input className={campo} style={estiloCampo} value={p.titulo} onChange={(e) => set("titulo", e.target.value)} autoFocus maxLength={300} />
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Owner"><input className={campo} style={estiloCampo} list={idNombres} value={p.owner} onChange={(e) => set("owner", e.target.value)} maxLength={120} /></Campo>
                <Campo label={p.enlace ? "Estado (respaldo)" : "Estado"}>
                  <input className={campo} style={estiloCampo} list={`${idNombres}-estados`} value={p.estado} onChange={(e) => set("estado", e.target.value)} maxLength={120} placeholder="On Track, At Risk, En curso…" />
                  <datalist id={`${idNombres}-estados`}>{["On Track", "At Risk", "Off Track", "En curso", "Bloqueado", "Completado"].map((n) => <option key={n} value={n} />)}</datalist>
                </Campo>
              </div>
              <div className="grid grid-cols-[120px_1fr] gap-3">
                <Campo label={p.enlace ? "% Avance (resp.)" : "% Avance"}>
                  <input className={campo} style={estiloCampo} type="number" min={0} max={100} value={p.avance ?? ""} onChange={(e) => set("avance", e.target.value === "" ? null : Number(e.target.value))} />
                </Campo>
                <Campo label={p.enlace ? "Próximo hito (respaldo)" : "Próximo hito"}>
                  <input className={campo} style={estiloCampo} value={p.proximoHito} onChange={(e) => set("proximoHito", e.target.value)} maxLength={300} />
                </Campo>
              </div>
              <Campo label="Detalle / Próximo paso">
                <textarea className={campo} style={estiloCampo} rows={4} value={p.detalle} onChange={(e) => set("detalle", e.target.value)} maxLength={2000} />
              </Campo>
            </>
          );
        })()}

        {tipo === "atasco" && (() => {
          const a = d as DatosAtasco;
          return (
            <>
              <Campo label="Atasco *"><input className={campo} style={estiloCampo} value={a.atasco} onChange={(e) => set("atasco", e.target.value)} autoFocus maxLength={300} /></Campo>
              <div className="grid grid-cols-3 gap-3">
                <Campo label="Proyecto"><input className={campo} style={estiloCampo} list={idProyectos} value={a.proyecto} onChange={(e) => set("proyecto", e.target.value)} maxLength={120} /></Campo>
                <Campo label="Owner"><input className={campo} style={estiloCampo} list={idNombres} value={a.owner} onChange={(e) => set("owner", e.target.value)} maxLength={120} /></Campo>
                <Campo label="Desde" ayuda="Los Días se cuentan desde aquí (hábiles)."><input className={campo} style={estiloCampo} type="date" value={a.desde} onChange={(e) => set("desde", e.target.value)} /></Campo>
              </div>
              <Campo label="Acción / Escalamiento">
                <textarea className={campo} style={estiloCampo} rows={4} value={a.accion} onChange={(e) => set("accion", e.target.value)} maxLength={2000} />
              </Campo>
            </>
          );
        })()}

        {tipo === "ayuda" && (() => {
          const h = d as DatosAyuda;
          return (
            <>
              <Campo label="Solicitud *">
                <textarea className={campo} style={estiloCampo} rows={2} value={h.solicitud} onChange={(e) => set("solicitud", e.target.value)} autoFocus maxLength={300} />
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Proceso"><input className={campo} style={estiloCampo} value={h.proceso} onChange={(e) => set("proceso", e.target.value)} maxLength={120} placeholder="AH, AT, Exportaciones…" /></Campo>
                <Campo label="Responsable"><input className={campo} style={estiloCampo} list={idNombres} value={h.responsable} onChange={(e) => set("responsable", e.target.value)} maxLength={120} /></Campo>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Fecha compromiso"><input className={campo} style={estiloCampo} type="date" value={h.fechaCompromiso} onChange={(e) => set("fechaCompromiso", e.target.value)} /></Campo>
                <Campo label="Estado">
                  <select className={campo} style={estiloCampo} value={h.estado} onChange={(e) => set("estado", e.target.value)}>
                    {ESTADOS_AYUDA.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </Campo>
              </div>
              <Campo label="Comentario">
                <textarea className={campo} style={estiloCampo} rows={3} value={h.comentario} onChange={(e) => set("comentario", e.target.value)} maxLength={2000} />
              </Campo>
            </>
          );
        })()}
      </div>

      <div className="flex items-center justify-between gap-3 border-t px-6 py-4" style={{ borderColor: "var(--border)" }}>
        <div className="text-[0.8rem]" style={{ color: "var(--bad)" }}>{err}</div>
        <div className="flex gap-2">
          <button onClick={onClose} disabled={busy} className="rounded-lg border px-3 py-1.5 text-[0.82rem] font-semibold text-[var(--text-secondary)]" style={{ borderColor: "var(--border)" }}>Cancelar</button>
          <button onClick={guardar} disabled={busy || !principal.trim()}
            className="rounded-lg px-3 py-1.5 text-[0.82rem] font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}>
            {busy ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Campo({ label, ayuda, children }: { label: string; ayuda?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[0.75rem] font-semibold text-[var(--text-secondary)]">{label}</span>
      {children}
      {ayuda && <span className="mt-0.5 block text-[0.7rem] text-[var(--text-muted)]">{ayuda}</span>}
    </label>
  );
}
