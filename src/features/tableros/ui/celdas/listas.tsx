"use client";

// Editores de celda que eligen de una lista: status, lista (dropdown) y persona.

import { useMemo, useState } from "react";
import { etiquetaStatus, type ConfigStatus } from "../../dominio/tipos-columna/status";
import type { ConfigDropdown } from "../../dominio/tipos-columna/dropdown";
import { personaConRol, type ConfigPersona } from "../../dominio/tipos-columna/persona";
import { claveNombre } from "../../dominio/personas";
import { conPrincipal as conPrincipal_, conSecundarios, principalDe, secundariosDe } from "../../dominio/responsables";
import { nTareas } from "../../dominio/carga";
import { anclaDe, BotonCelda, Popover, vacio, type PropsCelda } from "./comun";

export function CeldaStatus({ valor, config, editable, onCambiar }: PropsCelda<string, ConfigStatus>) {
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  const setAbierto = (v: false) => setAncla(v || null);
  const actual = valor ? etiquetaStatus(config, valor) : undefined;
  return (
    <div>
      <button
        type="button" disabled={!editable} onClick={(e) => setAncla(anclaDe(e))}
        className="block min-h-[30px] w-full truncate px-2 py-1 text-center text-[0.8rem] font-semibold disabled:cursor-default"
        style={actual ? { background: actual.color, color: "#fff" } : { color: "var(--text-muted)" }}
      >
        {actual?.texto ?? ""}
      </button>
      {ancla && (
        <Popover ancla={ancla} onCerrar={() => setAbierto(false)} ancho={200}>
          <div className="flex flex-col gap-1">
            {config.etiquetas.map((e) => (
              <button
                key={e.id} type="button" onClick={() => { setAbierto(false); if (e.id !== valor) onCambiar(e.id); }}
                className="rounded px-2 py-1 text-[0.8rem] font-semibold text-white" style={{ background: e.color }}
              >
                {e.texto}
              </button>
            ))}
            {config.etiquetas.length === 0 && <span className="text-[0.75rem] text-[var(--text-muted)]">Sin etiquetas: agrégalas en la columna.</span>}
            {valor && (
              <button type="button" className="mt-1 text-[0.75rem] text-[var(--text-muted)] hover:underline" onClick={() => { setAbierto(false); onCambiar(null); }}>
                Vaciar
              </button>
            )}
          </div>
        </Popover>
      )}
    </div>
  );
}

/** Botón «Vaciar» al pie de la lista (deja la celda en blanco), como el del Status. */
function Vaciar({ onClick }: { onClick(): void }) {
  return (
    <button type="button" className="mt-1.5 w-full border-t pt-1.5 text-center text-[0.75rem] text-[var(--text-muted)] hover:underline" style={{ borderColor: "var(--border)" }} onClick={onClick}>
      Vaciar
    </button>
  );
}

/** Lista con casillas para elegir uno o varios. Con algo elegido, al pie sale «Vaciar» (pedido 2026-12-10: Type y Responsible en blanco). */
function Seleccion({ opciones, elegidos, multiple, onCambiar, buscar, enfocar = true, alto = "max-h-56" }: {
  /** `detalle`: texto chico a la derecha (p. ej. cuántas tareas tiene la persona en el periodo); `tono`: su color. */
  opciones: { id: string; texto: string; tenue?: boolean; detalle?: string; tono?: string }[]; elegidos: string[]; multiple: boolean; onCambiar(ids: string[]): void; buscar?: boolean;
  /** El buscador toma el foco al abrir (solo uno por popover). */
  enfocar?: boolean;
  /** Alto máximo de la lista (clase de Tailwind). */
  alto?: string;
}) {
  const [q, setQ] = useState("");
  const visibles = q ? opciones.filter((o) => claveNombre(o.texto).includes(claveNombre(q))) : opciones;
  const alternar = (id: string) => {
    if (!multiple) return onCambiar(elegidos[0] === id ? [] : [id]);
    onCambiar(elegidos.includes(id) ? elegidos.filter((x) => x !== id) : [...elegidos, id]);
  };
  return (
    <div>
      {buscar && (
        <input
          autoFocus={enfocar} placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)}
          className="mb-1.5 w-full rounded border px-2 py-1 text-[0.8rem] text-[var(--text-primary)] outline-none"
          style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}
        />
      )}
      <div className={`${alto} overflow-y-auto`}>
        {visibles.map((o) => (
          <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[0.8rem] hover:bg-[var(--bg-hover)]" style={o.tenue ? { opacity: 0.55 } : undefined}>
            <input type={multiple ? "checkbox" : "radio"} checked={elegidos.includes(o.id)} onChange={() => alternar(o.id)} />
            <span className="truncate text-[var(--text-primary)]">{o.texto}</span>
            {o.detalle && <span className="ml-auto shrink-0 text-[0.72rem] font-semibold" style={{ color: o.tono ?? "var(--text-muted)" }}>{o.detalle}</span>}
          </label>
        ))}
        {visibles.length === 0 && <div className="px-1.5 py-1 text-[0.75rem] text-[var(--text-muted)]">Sin opciones.</div>}
      </div>
      {elegidos.length > 0 && <Vaciar onClick={() => onCambiar([])} />}
    </div>
  );
}

export function CeldaDropdown({ valor, config, editable, onCambiar }: PropsCelda<string[], ConfigDropdown>) {
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  const setAbierto = (v: false) => setAncla(v || null);
  const elegidos = valor ?? [];
  const texto = elegidos.map((id) => config.opciones.find((o) => o.id === id)?.texto).filter(Boolean).join(", ");
  return (
    <div>
      <BotonCelda editable={editable} onClick={(e) => setAncla(anclaDe(e))} title={texto}>{texto || vacio}</BotonCelda>
      {ancla && (
        <Popover ancla={ancla} onCerrar={() => setAbierto(false)}>
          <Seleccion
            opciones={config.opciones} elegidos={elegidos} multiple={config.multiple} buscar={config.opciones.length > 8}
            onCambiar={(ids) => { onCambiar(ids.length ? ids : null); if (!config.multiple) setAbierto(false); }}
          />
        </Popover>
      )}
    </div>
  );
}

/** Esta columna es la del Responsable CON secundarios: la primera persona es el principal y es la única que se ve en la celda (dominio/responsables.ts). */
const conPrincipal = (columna: { rol: string | null }, config: ConfigPersona) => columna.rol === "responsable" && config.multiple;

export function CeldaPersona({ columna, valor, config, editable, personas, onCambiar, elementoId, entorno }: PropsCelda<string[], ConfigPersona>) {
  const [ancla, setAncla] = useState<DOMRect | null>(null);
  const setAbierto = (v: false) => setAncla(v || null);
  const elegidos = useMemo(() => valor ?? [], [valor]);
  const nombre = useMemo(() => new Map(personas.map((p) => [p.id, p.nombre])), [personas]);
  const conPrinc = conPrincipal(columna, config);
  const principal = principalDe(elegidos);
  const secundarios = secundariosDe(elegidos);
  // En el Responsable con secundarios la celda muestra SOLO al principal; el resto va en el texto flotante.
  const texto = conPrinc ? (principal ? nombre.get(principal) ?? "¿?" : "") : elegidos.map((id) => nombre.get(id) ?? "¿?").join(", ");
  const titulo = conPrinc && secundarios.length
    ? `Principal: ${texto}\nSecundarios: ${secundarios.map((id) => nombre.get(id) ?? "¿?").join(", ")}`
    : texto;
  // Carga (dominio/carga.ts, 2026-12-23): en el Responsable de un proyecto, ⚠ si alguno tiene otras tareas en el mismo periodo, y al
  // elegir, cuántas tareas tiene cada persona en ese periodo (solo mientras la lista está abierta).
  const carga = columna.rol === "responsable" && elementoId ? entorno?.carga : undefined;
  const cruces = carga && elementoId ? carga.traslapes(elementoId) : [];
  const conteo = useMemo(() => (ancla && carga && elementoId ? carga.conteo(elementoId) : null), [ancla, carga, elementoId]);
  const avisoCruces = cruces.map((t) => `${nombre.get(t.personaId) ?? "¿?"} tiene ${nTareas(t.tareas.length)} más en el mismo periodo`).join("\n");
  // Solo las activas (y, si la columna fija un rol, solo las de ese rol); las que ya están elegidas se conservan aunque ya no cumplan.
  const opciones = useMemo(() => personas
    .filter((p) => elegidos.includes(p.id) || (p.activo && personaConRol(p.rol, config.rol)))
    .map((p) => {
      const n = conteo?.get(p.id) ?? 0;
      return { id: p.id, texto: p.nombre, tenue: !p.activo, ...(conteo ? { detalle: n ? nTareas(n) : "Disponible", tono: n ? undefined : "var(--ok)" } : {}) };
    }), [personas, elegidos, config.rol, conteo]);
  return (
    <div>
      <BotonCelda editable={editable} onClick={(e) => setAncla(anclaDe(e))} title={cruces.length ? `${titulo}\n\n⚠ Riesgo por sobrecarga:\n${avisoCruces}` : titulo}>
        {texto ? <span>👤 {texto}</span> : vacio}
        {cruces.length > 0 && (
          <span className="ml-1 rounded px-1 text-[0.7rem] font-bold" style={{ color: "var(--warn)", border: "1px solid var(--warn)" }}>
            ⚠ {Math.max(...cruces.map((t) => t.tareas.length))}
          </span>
        )}
      </BotonCelda>
      {ancla && (
        <Popover ancla={ancla} onCerrar={() => setAbierto(false)} ancho={conPrinc ? 300 : 260}>
          {conPrinc ? (
            <div className="space-y-2.5">
              <div>
                <div className="mb-1 text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Principal</div>
                <Seleccion
                  opciones={opciones} elegidos={principal ? [principal] : []} multiple={false} buscar alto="max-h-36"
                  onCambiar={(ids) => onCambiar(ids.length ? conPrincipal_(elegidos, ids[0]) : null)}
                />
              </div>
              {principal && (
                <div>
                  <div className="mb-1 text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Secundarios</div>
                  <Seleccion
                    opciones={opciones.filter((o) => o.id !== principal)} elegidos={secundarios} multiple buscar enfocar={false} alto="max-h-36"
                    onCambiar={(ids) => onCambiar(conSecundarios(elegidos, ids))}
                  />
                </div>
              )}
            </div>
          ) : (
            <Seleccion
              opciones={opciones} elegidos={elegidos} multiple={config.multiple} buscar
              onCambiar={(ids) => { onCambiar(ids.length ? ids : null); if (!config.multiple) setAbierto(false); }}
            />
          )}
        </Popover>
      )}
    </div>
  );
}
