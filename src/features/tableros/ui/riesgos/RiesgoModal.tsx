"use client";

// Ventana de un riesgo (2026-12-29): crear uno nuevo o ver / editar uno existente. Probabilidad e impacto se eligen con botones
// (Baja · Media · Alta) y la criticidad se calcula al momento. Quien no edita el tablero la ve en solo lectura.

import { useMemo, useState, type ReactNode } from "react";
import Modal from "@/components/Modal";
import { hoyLocal } from "../../dominio/formulas";
import { fechaCorta } from "../../dominio/minutas";
import {
  accionCriticidad, codigoRiesgo, criticidad, EJEMPLO_DESCRIPCION, ESTADOS_RIESGO, ESTRATEGIAS_RIESGO, FORMATO_DESCRIPCION, LIMITES_RIESGO,
  NIVELES_IMPACTO, NIVELES_PROBABILIDAD, nivelCriticidad, riesgoAbierto, validarRiesgo, type DatosRiesgo, type EstadoRiesgo,
  type EstrategiaRiesgo, type Nivel, type Riesgo,
} from "../../dominio/riesgos";
import type { PersonaCorta } from "../celdas";
import { Boton, estiloControl, Nota } from "../comun";
import { CriticidadPill, InfoTip } from "./piezas";

/** Lo que se edita en la ventana: como DatosRiesgo, pero probabilidad e impacto pueden estar sin elegir. */
type Borrador = Omit<DatosRiesgo, "probabilidad" | "impacto"> & { probabilidad: Nivel | null; impacto: Nivel | null };

const VACIO: Borrador = {
  nombre: "", descripcion: "", probabilidad: null, impacto: null, estrategia: null, plan: "", responsablePersonaId: null,
  fechaPlan: null, fechaReal: null, estado: "Identificado",
};

const AYUDA_ESTRATEGIA: Record<EstrategiaRiesgo, string> = {
  Evitar: "Cambiar el plan para que el riesgo no pueda pasar",
  Mitigar: "Bajar la probabilidad o el impacto con acciones",
  Transferir: "Pasar el riesgo a un tercero (proveedor, seguro, contrato)",
  Aceptar: "Asumirlo sin acciones; se vigila",
  Escalar: "Llevarlo a quien tiene la autoridad para decidir",
};

function Campo({ etiqueta, ayuda, extra, children, ancho }: { etiqueta: string; ayuda?: string; extra?: ReactNode; children: ReactNode; ancho?: boolean }) {
  return (
    <div className={`flex flex-col gap-1 ${ancho ? "sm:col-span-2" : ""}`}>
      <span className="flex items-center gap-1.5 text-[0.74rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {etiqueta}{extra}
      </span>
      {children}
      {ayuda && <span className="text-[0.72rem] text-[var(--text-muted)]">{ayuda}</span>}
    </div>
  );
}

/** Tres botones (1 a 3) para probabilidad o impacto. */
function Escala({ valor, nombres, onCambio, disabled, etiqueta }: {
  valor: Nivel | null; nombres: Record<Nivel, string>; onCambio(v: Nivel): void; disabled: boolean; etiqueta: string;
}) {
  return (
    <div className="flex gap-1.5" role="radiogroup" aria-label={etiqueta}>
      {([1, 2, 3] as Nivel[]).map((n) => {
        const elegido = valor === n;
        return (
          <button key={n} type="button" role="radio" aria-checked={elegido} disabled={disabled} onClick={() => onCambio(n)}
            className="flex-1 rounded-lg border px-2 py-1.5 text-[0.8rem] font-semibold transition-colors disabled:cursor-default"
            style={elegido
              ? { background: "var(--accent)", borderColor: "var(--accent)", color: "#fff" }
              : { borderColor: "var(--border)", color: "var(--text-secondary)", background: "var(--bg-base)" }}>
            {nombres[n]} <span className="opacity-70">({n})</span>
          </button>
        );
      })}
    </div>
  );
}

export default function RiesgoModal({ riesgo, personas, puedoEditar, onCerrar, onGuardar, onBorrar }: {
  /** null = riesgo nuevo. */
  riesgo: Riesgo | null;
  personas: PersonaCorta[];
  puedoEditar: boolean;
  onCerrar(): void;
  onGuardar(datos: DatosRiesgo): Promise<void>;
  onBorrar(): Promise<void>;
}) {
  const [b, setB] = useState<Borrador>(() => (riesgo ? { ...riesgo } : VACIO));
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const soloLectura = !puedoEditar;

  // Responsables: las personas activas, más el actual aunque ya no esté activo (para no perderlo al guardar).
  const opciones = useMemo(() => personas
    .filter((p) => p.activo || p.id === riesgo?.responsablePersonaId)
    .sort((a, b2) => a.nombre.localeCompare(b2.nombre, "es")), [personas, riesgo?.responsablePersonaId]);

  const poner = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setB((x) => ({ ...x, [k]: v }));

  /** Al marcarlo Mitigado, la fecha real se llena con hoy si estaba vacía (se puede cambiar). */
  function cambiarEstado(estado: EstadoRiesgo) {
    setB((x) => ({ ...x, estado, fechaReal: estado === "Mitigado" && !x.fechaReal ? hoyLocal() : x.fechaReal }));
  }

  async function guardar() {
    const v = validarRiesgo({ ...b });
    if (!v.ok) { setError(v.error); return; }
    setOcupado(true);
    setError(null);
    try {
      await onGuardar(v.datos);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
      setOcupado(false);
    }
  }

  async function borrar() {
    setOcupado(true);
    setError(null);
    try {
      await onBorrar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar");
      setOcupado(false);
    }
  }

  const titulo = riesgo ? `${codigoRiesgo(riesgo.numero)} · ${riesgo.nombre}` : "Nuevo riesgo";
  /** El nivel con lo elegido hasta ahora (null si falta probabilidad o impacto) y lo que pide (la tabla de criticidad del PMIS). */
  const nivel = b.probabilidad && b.impacto ? nivelCriticidad(criticidad({ probabilidad: b.probabilidad, impacto: b.impacto })) : null;
  const planObligatorio = nivel === "Alta" && riesgoAbierto(b.estado);

  return (
    <Modal open onClose={onCerrar} width={760} label={titulo}>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-[1.02rem] font-bold text-[var(--text-primary)]">{titulo}</h2>
        {b.probabilidad && b.impacto && <CriticidadPill r={{ probabilidad: b.probabilidad, impacto: b.impacto }} />}
        <span className="flex-1" />
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-[1.1rem] text-[var(--text-muted)] hover:text-[var(--text-primary)]">✕</button>
        {nivel && riesgoAbierto(b.estado) && (
          <p className="w-full text-[0.76rem] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">Criticidad {nivel}:</span> {accionCriticidad(nivel)}.
          </p>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo etiqueta="Nombre del riesgo" ancho>
            <input value={b.nombre} onChange={(e) => poner("nombre", e.target.value)} maxLength={LIMITES_RIESGO.nombre} disabled={soloLectura}
              placeholder="Ej. Retraso del proveedor de equipos" aria-label="Nombre del riesgo" {...estiloControl}
              className={`${estiloControl.className} py-1.5`} autoFocus={!riesgo} />
          </Campo>

          <Campo etiqueta="Descripción" ancho extra={(
            <InfoTip etiqueta="Cómo escribir la descripción">
              <span className="block font-semibold text-[var(--text-primary)]">{FORMATO_DESCRIPCION}</span>
              <span className="mt-1.5 block"><em>Ejemplo:</em> {EJEMPLO_DESCRIPCION}</span>
            </InfoTip>
          )}>
            <textarea value={b.descripcion} onChange={(e) => poner("descripcion", e.target.value)} maxLength={LIMITES_RIESGO.descripcion}
              disabled={soloLectura} rows={3} placeholder="Debido a…, podría ocurrir…, lo que afectaría…" aria-label="Descripción"
              {...estiloControl} className={`${estiloControl.className} resize-y py-1.5`} />
          </Campo>

          <Campo etiqueta="Probabilidad">
            <Escala valor={b.probabilidad} nombres={NIVELES_PROBABILIDAD} onCambio={(v) => poner("probabilidad", v)} disabled={soloLectura} etiqueta="Probabilidad" />
          </Campo>
          <Campo etiqueta="Impacto">
            <Escala valor={b.impacto} nombres={NIVELES_IMPACTO} onCambio={(v) => poner("impacto", v)} disabled={soloLectura} etiqueta="Impacto" />
          </Campo>

          <Campo etiqueta="Estrategia" ayuda={b.estrategia ? AYUDA_ESTRATEGIA[b.estrategia] : undefined}>
            <select value={b.estrategia ?? ""} onChange={(e) => poner("estrategia", (e.target.value || null) as EstrategiaRiesgo | null)}
              disabled={soloLectura} aria-label="Estrategia" {...estiloControl} className={`${estiloControl.className} py-1.5`}>
              <option value="">Sin definir</option>
              {ESTRATEGIAS_RIESGO.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Campo>
          <Campo etiqueta="Estado" ayuda={b.estado === "Materializado" ? "Ya pasó: deja de ser riesgo y se gestiona como incidente" : undefined}>
            <select value={b.estado} onChange={(e) => cambiarEstado(e.target.value as EstadoRiesgo)} disabled={soloLectura} aria-label="Estado"
              {...estiloControl} className={`${estiloControl.className} py-1.5`}>
              {ESTADOS_RIESGO.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Campo>

          <Campo etiqueta={planObligatorio ? "Plan de mitigación · obligatorio" : "Plan de mitigación"} ancho>
            <textarea value={b.plan} onChange={(e) => poner("plan", e.target.value)} maxLength={LIMITES_RIESGO.plan} disabled={soloLectura} rows={3}
              placeholder="Acciones concretas: qué se hará, quién y cuándo" aria-label="Plan de mitigación"
              {...estiloControl} className={`${estiloControl.className} resize-y py-1.5`} />
          </Campo>

          <Campo etiqueta="Responsable" ancho>
            <select value={b.responsablePersonaId ?? ""} onChange={(e) => poner("responsablePersonaId", e.target.value || null)} disabled={soloLectura}
              aria-label="Responsable" {...estiloControl} className={`${estiloControl.className} py-1.5`}>
              <option value="">Sin asignar</option>
              {opciones.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.activo ? "" : " (inactivo)"}</option>)}
            </select>
          </Campo>

          <Campo etiqueta="Fecha planificada de mitigación">
            <input type="date" value={b.fechaPlan ?? ""} onChange={(e) => poner("fechaPlan", e.target.value || null)} disabled={soloLectura}
              aria-label="Fecha planificada de mitigación" {...estiloControl} className={`${estiloControl.className} py-1.5`} />
          </Campo>
          <Campo etiqueta="Fecha real de mitigación" ayuda="Se llena al completar el plan">
            <input type="date" value={b.fechaReal ?? ""} onChange={(e) => poner("fechaReal", e.target.value || null)} disabled={soloLectura}
              aria-label="Fecha real de mitigación" {...estiloControl} className={`${estiloControl.className} py-1.5`} />
          </Campo>
        </div>

        {riesgo && (
          <p className="text-[0.72rem] text-[var(--text-muted)]">
            Registrado por {riesgo.creadoNombre || "—"} el {fechaCorta(riesgo.creadoAt.slice(0, 10))}
            {riesgo.editadoAt ? ` · Última edición: ${riesgo.editadoNombre || "—"}, ${fechaCorta(riesgo.editadoAt.slice(0, 10))}` : ""}
          </p>
        )}

        {error && <Nota tono="mal">{error}</Nota>}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        {riesgo && puedoEditar && (confirmarBorrar ? (
          <>
            <span className="text-[0.8rem] text-[var(--text-secondary)]">¿Eliminar este riesgo?</span>
            <Boton onClick={() => void borrar()} disabled={ocupado} className="border-[var(--bad)]! text-[var(--bad)]!">Sí, eliminar</Boton>
            <Boton onClick={() => setConfirmarBorrar(false)} disabled={ocupado}>No</Boton>
          </>
        ) : (
          <Boton onClick={() => setConfirmarBorrar(true)} disabled={ocupado}>🗑 Eliminar</Boton>
        ))}
        <span className="flex-1" />
        <Boton onClick={onCerrar} disabled={ocupado}>{soloLectura ? "Cerrar" : "Cancelar"}</Boton>
        {puedoEditar && (
          <Boton primario onClick={() => void guardar()} disabled={ocupado}>
            {ocupado ? "Guardando…" : riesgo ? "Guardar cambios" : "Agregar riesgo"}
          </Boton>
        )}
      </div>
    </Modal>
  );
}
