"use client";

// Alta / edición de una fila de la Reunión Diaria: Necesidad de ayuda (tipo interno «prioridad») o Atasco (manual; en el orden del informe: Proyecto,
// Entregable, Desde → Días, Atasco, Plan de Acción). El Plan de Acción de los atascos automáticos va en PlanAtascoModal.
// Una prioridad SIEMPRE se enlaza a un Proyecto o PML: su PM es el de ese proyecto y el % Avance sale de los
// datos si se deja vacío; el Estado (el de la prioridad) y el Plan de Acción se escriben (ver resolverPrioridades).
// Se guarda SOLO: cada cambio se guarda a los pocos segundos (y al cerrar). Una fila nueva se crea en cuanto
// tiene su dato principal (prioridad: Proyecto/PML y título; atasco: el atasco).

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Modal from "@/components/Modal";
import { MejorarTexto } from "@/components/MejorarTexto";
import {
  ESTADOS_PRIORIDAD, normalizarDatos, tieneDatoPrincipal,
  type DatosAtasco, type DatosPorTipo, type DatosPrioridad, type TipoItem,
} from "@/lib/reunionDiaria";

export interface OpcionEnlace { tipo: "proyecto" | "pml"; id: string; etiqueta: string; pm: string }

const TITULO: Record<TipoItem, string> = { prioridad: "Necesidad de ayuda", atasco: "Atasco" };
/** Pausa al escribir antes de guardar. */
const ESPERA_MS = 700;

const campo = "w-full rounded-lg border px-2.5 py-1.5 text-[0.88rem] outline-none focus:border-[var(--accent)]";
const estiloCampo = { background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" } as const;

type EstadoGuardado = "sin-cambios" | "pendiente" | "guardando" | "guardado" | "error";

export default function FilaReunionModal<T extends TipoItem>({ tipo, id, inicial, opcionesEnlace, proyectos, onGuardar, onClose }: {
  tipo: T;
  /** null = fila nueva (se crea con el primer guardado). */
  id: string | null;
  inicial: DatosPorTipo[T] | null;
  opcionesEnlace: OpcionEnlace[];
  proyectos: string[];
  /** Crea (id null) o edita la fila; devuelve su id. */
  onGuardar: (datos: DatosPorTipo[T], id: string | null) => Promise<string>;
  /** Al cerrar, ya con todo guardado. */
  onClose: () => void;
}) {
  const [d, setD] = useState<DatosPorTipo[T]>(() => inicial ?? normalizarDatos(tipo, {}));
  const [estado, setEstado] = useState<EstadoGuardado>("sin-cambios");
  const [err, setErr] = useState("");
  const [cerrando, setCerrando] = useState(false);
  const idProyectos = useId();
  const set = (k: string, v: unknown) => setD((prev) => ({ ...prev, [k]: v }));

  const principal = tieneDatoPrincipal(tipo, normalizarDatos(tipo, d));

  // Guardado: uno a la vez (encadenados) para que una fila nueva no se cree dos veces.
  const idRef = useRef(id);
  const [jsonInicial] = useState(() => JSON.stringify(inicial ? normalizarDatos(tipo, inicial) : null));
  const ultimoRef = useRef(jsonInicial);
  /** Lo último guardado (para la vista; ultimoRef es el mismo dato para la cadena de guardado). */
  const [guardadoJson, setGuardadoJson] = useState(jsonInicial);
  const dRef = useRef(d);
  const cadena = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // La página pasa una función nueva en cada render: se toma la última sin reiniciar el guardado.
  const onGuardarRef = useRef(onGuardar);
  useEffect(() => { dRef.current = d; onGuardarRef.current = onGuardar; });

  const guardarAhora = useCallback((): Promise<void> => {
    cadena.current = cadena.current.then(async () => {
      const datos = normalizarDatos(tipo, dRef.current);
      const json = JSON.stringify(datos);
      if (!tieneDatoPrincipal(tipo, datos) || json === ultimoRef.current) return;
      setEstado("guardando"); setErr("");
      try {
        idRef.current = await onGuardarRef.current(datos, idRef.current);
        ultimoRef.current = json;
        setGuardadoJson(json);
        setEstado("guardado");
      } catch (e) {
        setErr(e instanceof Error ? e.message : "No se pudo guardar");
        setEstado("error");
      }
    });
    return cadena.current;
  }, [tipo]);

  // Cada cambio se guarda tras una pausa al escribir.
  useEffect(() => {
    const json = JSON.stringify(normalizarDatos(tipo, d));
    if (json === ultimoRef.current || !principal) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void guardarAhora(); }, ESPERA_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [d, principal, tipo, guardarAhora]);

  const hayPendiente = JSON.stringify(normalizarDatos(tipo, d)) !== guardadoJson && principal;

  const cerrar = async () => {
    if (cerrando) return;
    setCerrando(true);
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    await guardarAhora();
    onClose();
  };

  const nueva = !id;
  const aviso = !principal
    ? (nueva ? (tipo === "prioridad" ? "Elige el Proyecto o PML y escribe la necesidad de ayuda para que se guarde." : "Escribe el atasco para que se guarde.")
      : "Sin el dato principal no se guardan los cambios.")
    : estado === "guardando" || cerrando ? "Guardando…"
    : estado === "error" ? err
    : hayPendiente ? "Cambios sin guardar…"
    : estado === "guardado" ? "✓ Guardado"
    : "Los cambios se guardan solos.";

  return (
    <Modal open onClose={() => void cerrar()} width={620} label={`${nueva ? "Agregar" : "Editar"} ${TITULO[tipo].toLowerCase()}`}>
      <div className="flex items-start justify-between border-b px-6 py-4" style={{ borderColor: "var(--border)" }}>
        <div className="text-[1rem] font-bold text-[var(--text-primary)]">{nueva ? "Agregar" : "Editar"} {TITULO[tipo].toLowerCase()}</div>
        <button onClick={() => void cerrar()} className="shrink-0 rounded-lg px-2 py-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="Cerrar">✕</button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        <datalist id={idProyectos}>{proyectos.map((n) => <option key={n} value={n} />)}</datalist>

        {tipo === "prioridad" && (() => {
          const p = d as DatosPrioridad;
          const valorEnlace = p.enlace ? `${p.enlace.tipo}:${p.enlace.id}` : "";
          const elegido = opcionesEnlace.find((o) => `${o.tipo}:${o.id}` === valorEnlace) ?? null;
          // Un estado viejo escrito a mano que no está en la lista se conserva como opción.
          const estados: string[] = [...ESTADOS_PRIORIDAD];
          if (p.estado && !estados.includes(p.estado)) estados.push(p.estado);
          const titulo = (o: OpcionEnlace) => o.etiqueta.replace(/^PML · /, "");
          return (
            <>
              <Campo label="Proyecto o PML *" ayuda="El PM es el de ese proyecto; el % Avance sale solo si lo dejas vacío.">
                <select className={campo} style={estiloCampo} value={valorEnlace} autoFocus={!p.enlace}
                  onChange={(e) => {
                    const op = opcionesEnlace.find((o) => `${o.tipo}:${o.id}` === e.target.value) ?? null;
                    setD((prev) => {
                      const q = prev as DatosPrioridad;
                      // El título sigue al proyecto mientras no se haya escrito otro.
                      const tituloAuto = !q.titulo || (!!elegido && q.titulo === titulo(elegido));
                      const nuevaP: DatosPrioridad = {
                        ...q,
                        enlace: op ? { tipo: op.tipo, id: op.id } : null,
                        titulo: tituloAuto ? (op ? titulo(op) : "") : q.titulo,
                        owner: op?.pm ?? "",
                      };
                      return nuevaP as DatosPorTipo[T];
                    });
                  }}>
                  <option value="">— Elige un Proyecto o PML —</option>
                  <optgroup label="Proyectos">
                    {opcionesEnlace.filter((o) => o.tipo === "proyecto").map((o) => <option key={o.id} value={`proyecto:${o.id}`}>{o.etiqueta}</option>)}
                  </optgroup>
                  <optgroup label="PML">
                    {opcionesEnlace.filter((o) => o.tipo === "pml").map((o) => <option key={o.id} value={`pml:${o.id}`}>{o.etiqueta}</option>)}
                  </optgroup>
                </select>
              </Campo>
              <Campo label="Proyecto / Necesidad *">
                <input className={campo} style={estiloCampo} value={p.titulo} onChange={(e) => set("titulo", e.target.value)} autoFocus={!!p.enlace} maxLength={300} />
              </Campo>
              <div className="grid grid-cols-[1fr_120px_1fr] gap-3">
                <Campo label="PM">
                  <div className={campo} style={{ ...estiloCampo, background: "var(--bg-hover)", color: elegido?.pm || p.owner ? "var(--text-primary)" : "var(--text-muted)" }}
                    title="Sale del Proyecto o PML elegido">
                    {elegido?.pm || p.owner || "—"}
                  </div>
                </Campo>
                <Campo label="% Avance">
                  <input className={campo} style={estiloCampo} type="number" min={0} max={100} value={p.avance ?? ""}
                    placeholder="Auto"
                    onChange={(e) => set("avance", e.target.value === "" ? null : Number(e.target.value))} />
                </Campo>
                <Campo label="Estado" ayuda="El de la necesidad de ayuda (no la salud del proyecto).">
                  <select className={campo} style={estiloCampo} value={p.estado} onChange={(e) => set("estado", e.target.value)}>
                    <option value="">—</option>
                    {estados.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </Campo>
              </div>
              <Campo label="Plan de Acción" ayuda="Escribe: Acción · Responsable · Fecha.">
                <textarea className={campo} style={estiloCampo} rows={4} value={p.detalle} onChange={(e) => set("detalle", e.target.value)} maxLength={2000} />
                <MejorarTexto texto={p.detalle} onTexto={(t) => set("detalle", t)} tipo="plan_accion" className="mt-1" />
              </Campo>
            </>
          );
        })()}

        {tipo === "atasco" && (() => {
          const a = d as DatosAtasco;
          return (
            <>
              <div className="grid grid-cols-[140px_1fr_150px] gap-3">
                <Campo label="Proyecto"><input className={campo} style={estiloCampo} list={idProyectos} value={a.proyecto} onChange={(e) => set("proyecto", e.target.value)} autoFocus maxLength={120} /></Campo>
                <Campo label="Entregable" ayuda="Con su ID del tablero, si lo tienes (PM-003-027).">
                  <input className={campo} style={estiloCampo} value={a.entregable} onChange={(e) => set("entregable", e.target.value)} maxLength={300} />
                </Campo>
                <Campo label="Desde" ayuda="Para contar los Días (hábiles)."><input className={campo} style={estiloCampo} type="date" value={a.desde} onChange={(e) => set("desde", e.target.value)} /></Campo>
              </div>
              <Campo label="Atasco *"><input className={campo} style={estiloCampo} value={a.atasco} onChange={(e) => set("atasco", e.target.value)} maxLength={300} /></Campo>
              <Campo label="Plan de Acción" ayuda="Escribe: Acción · Responsable · Fecha.">
                <textarea className={campo} style={estiloCampo} rows={4} value={a.accion} onChange={(e) => set("accion", e.target.value)} maxLength={2000}
                  placeholder="Ej.: Escalar con TI para habilitar el ambiente · Luis Aguilar · 05/12" />
                <MejorarTexto texto={a.accion} onTexto={(t) => set("accion", t)} tipo="plan_accion" className="mt-1" />
              </Campo>
            </>
          );
        })()}
      </div>

      <div className="flex items-center justify-between gap-3 border-t px-6 py-4" style={{ borderColor: "var(--border)" }}>
        <div className="text-[0.8rem]" style={{ color: estado === "error" ? "var(--bad)" : estado === "guardado" && !hayPendiente ? "var(--ok)" : "var(--text-muted)" }}>
          {aviso}
        </div>
        <button onClick={() => void cerrar()} disabled={cerrando}
          className="rounded-lg px-4 py-1.5 text-[0.82rem] font-semibold text-white disabled:opacity-50" style={{ background: "var(--accent)" }}>
          {cerrando ? "Guardando…" : "Listo"}
        </button>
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
