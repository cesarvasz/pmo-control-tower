"use client";

// Piezas de la pestaña Minutas (2026-12-24): el estado de una minuta, su origen y el editor de participantes (lo usan la
// ventana de subir una llamada y la de editar una minuta).

import { useId, useMemo, useState } from "react";
import { Pill } from "@/components/ui";
import { claveNombre } from "../../dominio/personas";
import { LIMITES_MINUTA, type EstadoMinuta, type OrigenMinuta, type ParticipanteMinuta } from "../../dominio/minutas";
import type { PersonaCorta } from "../celdas";
import { Boton, estiloControl } from "../comun";

export function EstadoMinutaPill({ estado }: { estado: EstadoMinuta }) {
  if (estado === "publicada") return <Pill tone="ok" small>Publicada</Pill>;
  if (estado === "borrador") return <Pill tone="warn" small title="Solo la ven quienes pueden editarla hasta que se publique">Borrador</Pill>;
  if (estado === "procesando") return <Pill tone="info" small>Procesando…</Pill>;
  if (estado === "grabando") return <Pill tone="neutral" small title="Se está grabando en la app (la ven solo quienes pueden editarla)">● Grabando</Pill>;
  return <Pill tone="bad" small>Error</Pill>;
}

export const ORIGEN_MINUTA: Record<OrigenMinuta, { icono: string; texto: string }> = {
  documento: { icono: "📄", texto: "Transcripción" },
  audio: { icono: "🎙", texto: "Audio" },
  texto: { icono: "📝", texto: "Texto pegado" },
  grabacion: { icono: "🎤", texto: "Grabada en la app" },
};

/** Las personas del directorio por id (para mostrar el nombre de un responsable o participante). */
export function usePersonasPorId(personas: PersonaCorta[]) {
  return useMemo(() => {
    const m = new Map(personas.map((p) => [p.id, p]));
    return (id: string) => m.get(id)?.nombre;
  }, [personas]);
}

/** Participantes: se eligen del directorio (sugerencias al escribir) o se escriben a mano (alguien de fuera). */
export function ParticipantesEditor({ valor, personas, onCambio, disabled }: {
  valor: ParticipanteMinuta[];
  personas: PersonaCorta[];
  onCambio(p: ParticipanteMinuta[]): void;
  disabled?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const lista = useId();
  const activas = useMemo(() => personas.filter((p) => p.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")), [personas]);

  function agregar() {
    const nombre = texto.replace(/\s+/g, " ").trim().slice(0, LIMITES_MINUTA.nombre);
    if (!nombre) return;
    const persona = personas.find((p) => claveNombre(p.nombre) === claveNombre(nombre));
    const nuevo: ParticipanteMinuta = persona ? { personaId: persona.id, nombre: persona.nombre } : { personaId: null, nombre };
    const repetido = valor.some((p) => (nuevo.personaId ? p.personaId === nuevo.personaId : !p.personaId && claveNombre(p.nombre) === claveNombre(nombre)));
    if (!repetido && valor.length < LIMITES_MINUTA.participantes) onCambio([...valor, nuevo]);
    setTexto("");
  }

  return (
    <div className="flex flex-col gap-1.5">
      {valor.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {valor.map((p, i) => (
            <li key={`${p.personaId ?? p.nombre}-${i}`} className="flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.76rem] text-[var(--text-secondary)]"
              style={{ borderColor: "var(--border)" }} title={p.personaId ? "Del directorio" : "No está en el directorio"}>
              {p.personaId ? "👤" : "✍️"} {p.nombre}
              {!disabled && (
                <button type="button" aria-label={`Quitar a ${p.nombre}`} className="text-[var(--text-muted)] hover:text-[var(--bad)]"
                  onClick={() => onCambio(valor.filter((_, j) => j !== i))}>✕</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="flex gap-1.5">
          <input
            value={texto} onChange={(e) => setTexto(e.target.value)} list={lista} placeholder="Escribe un nombre y presiona Enter"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregar(); } }} aria-label="Agregar participante"
            {...estiloControl} className={`${estiloControl.className} min-w-0 flex-1 py-1.5`}
          />
          <datalist id={lista}>{activas.map((p) => <option key={p.id} value={p.nombre} />)}</datalist>
          <Boton type="button" onClick={agregar} disabled={!texto.trim()}>Agregar</Boton>
        </div>
      )}
    </div>
  );
}
