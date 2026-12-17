"use client";

// Panel de la burbujita 💬 de cada fila: SOLO la bitácora (actualizaciones) y el historial de cambios del elemento (pedido 2026-12-10).
// Su detalle (todas las columnas) lo muestra el ojito; ya no lleva el dropdown de Grupo ni el botón Archivar (la fila tiene 🗑).

import { useState } from "react";
import Modal from "@/components/Modal";
import { ErrorBox } from "@/components/ui";
import { textoCelda, type Columna, type Elemento } from "../../dominio/tablero";
import { esRolAtraso, etiquetaRolAtraso } from "../../dominio/nueva-fecha";
import { useCarga } from "../comun";
import type { PersonaCorta } from "../celdas";
import Bitacora from "./Bitacora";

interface Cambio {
  id: number;
  columnaId: string | null;
  campo: string;
  antes: unknown;
  despues: unknown;
  usuario: string | null;
  fecha: string;
}

const fmtFecha = (iso: string) => new Date(iso).toLocaleString("es-GT", { dateStyle: "medium", timeStyle: "short" });
const nombreDe = (v: unknown) => (v && typeof v === "object" && "nombre" in v ? String((v as { nombre: unknown }).nombre) : "");

/** El historial de cambios de un elemento (quién cambió qué, antes → después). Lo usa el detalle genérico y el pop-up de Iniciativas. */
export function Historial({ tableroId, elementoId, columnas, personas, nombreElemento, sinTope = false }: {
  tableroId: string; elementoId: string; columnas: Columna[]; personas: PersonaCorta[];
  /** Nombre de un elemento ligado (para las columnas de tipo Relación, como Estrategia). */
  nombreElemento?(id: string): string | undefined;
  /** Sin límite de alto propio (cuando el que lo contiene ya hace scroll). */
  sinTope?: boolean;
}) {
  const { data, error } = useCarga<{ historial: Cambio[] }>(`/api/tableros/tableros/${tableroId}/historial?elemento=${elementoId}`);
  const nombres = new Map(personas.map((p) => [p.id, p.nombre]));
  const ctx = { nombrePersona: (id: string) => nombres.get(id), nombreElemento };

  function describir(c: Cambio): string {
    if (c.campo === "creado") return "Lo creó";
    if (c.campo === "archivado") return "Lo archivó";
    if (c.campo === "nombre") return `Nombre: «${c.antes ?? ""}» → «${c.despues ?? ""}»`;
    if (c.campo === "movido") return `Lo movió de «${c.antes ?? "—"}» a «${c.despues ?? "—"}»`;
    if (c.campo === "accion") {
      const d = (c.despues ?? {}) as { accion?: string; siguiente?: string; clase?: string; fecha?: string; resultado?: string; plantilla?: string; motivo?: string };
      if (d.accion === "Regresar") return `La regresó al PM para que la vuelva a aprobar${d.motivo ? ` · Motivo: ${d.motivo}` : ""}`;
      if (d.accion === "Rechazar") return `La rechazó: queda como «No aprobada»${d.motivo ? ` · Motivo: ${d.motivo}` : ""}`;
      if (d.accion === "Regresada") return "Volvió a aprobarla (estaba regresada)";
      if (d.accion === "Clasificar") return `Le asignó la Clase ${d.clase ?? "—"}${d.plantilla ? ` con la plantilla «${d.plantilla}»` : ""} (Calidad y Cumplimiento → Aprobadas)`;
      if (d.resultado === "sin-aprobar") return `Completó «${d.accion ?? "—"}» sin aprobar · sin más acciones (se pausan los recordatorios)`;
      const detalle = d.clase ? ` (Clase ${d.clase})` : d.fecha ? ` (se retoma el ${d.fecha.split("-").reverse().join("/")})` : "";
      return `Completó «${d.accion ?? "—"}» · siguiente acción: ${d.siguiente ?? "—"}${detalle}`;
    }
    if (c.campo === "atraso_rol") {
      const rol = (v: unknown) => (esRolAtraso(v) ? etiquetaRolAtraso(v) : "sin elegir");
      return `Responsable del atraso: ${rol(c.antes)} → ${rol(c.despues)}`;
    }
    if (c.campo === "atraso_detalle") {
      const texto = (v: unknown) => (typeof v === "string" && v ? `«${v}»` : "vacío");
      return `Otro desarrollo que lo afectó: ${texto(c.antes)} → ${texto(c.despues)}`;
    }
    if (c.campo === "archivo") return `Subió el archivo «${nombreDe(c.despues)}»`;
    if (c.campo === "archivo_borrado") return `Quitó el archivo «${nombreDe(c.antes)}»`;
    const col = columnas.find((x) => x.id === c.columnaId);
    if (!col) return "Cambió una columna que ya no existe";
    const a = textoCelda(col, c.antes, ctx) || "vacío";
    const d = textoCelda(col, c.despues, ctx) || "vacío";
    return `${col.titulo}: ${a} → ${d}`;
  }

  return (
    <div>
      {error && <ErrorBox msg={error} />}
      {!data && !error && <div className="text-[0.8rem] text-[var(--text-muted)]">Cargando…</div>}
      {data && data.historial.length === 0 && <div className="text-[0.8rem] text-[var(--text-muted)]">Sin cambios registrados.</div>}
      <ol className={`flex flex-col gap-2 ${sinTope ? "" : "max-h-[50vh] overflow-y-auto"}`}>
        {data?.historial.map((c) => (
          <li key={c.id} className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="text-[0.82rem] text-[var(--text-primary)]">{describir(c)}</div>
            <div className="text-[0.72rem] text-[var(--text-muted)]">{c.usuario ?? "—"} · {fmtFecha(c.fecha)}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function ElementoPanel({ tableroId, elemento, columnas, personas, puedeEditar, esAdmin, deMonday = false, onCambio, onCerrar }: {
  tableroId: string;
  elemento: Elemento;
  columnas: Columna[];
  personas: PersonaCorta[];
  puedeEditar: boolean;
  esAdmin: boolean;
  /** Viene de Monday (convivencia): lo que trae de allá no se borra aquí. */
  deMonday?: boolean;
  /** Algo cambió en la bitácora (para refrescar el contador). */
  onCambio(): void;
  onCerrar(): void;
}) {
  const [pestana, setPestana] = useState<"bitacora" | "historial">("bitacora");
  const pestanas = [["bitacora", "Bitácora"], ["historial", "Historial de cambios"]] as const;
  return (
    <Modal open onClose={onCerrar} width={600} label={`Bitácora de ${elemento.nombre}`}>
      <div className="flex flex-col gap-4 p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">{elemento.nombre || "(sin nombre)"}</h2>
        <div className="barra-pestanas flex w-fit rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }} role="tablist">
          {pestanas.map(([v, t]) => (
            <button key={v} type="button" role="tab" aria-selected={pestana === v} onClick={() => setPestana(v)}
              className="rounded-md px-3 py-1 text-[0.8rem] font-bold"
              style={pestana === v ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}>
              {t}
            </button>
          ))}
        </div>
        {pestana === "bitacora"
          ? <Bitacora tableroId={tableroId} elementoId={elemento.id} puedeComentar={puedeEditar} esAdmin={esAdmin} bloquearDeMonday={deMonday} onCambio={onCambio} />
          : <Historial tableroId={tableroId} elementoId={elemento.id} columnas={columnas} personas={personas} />}
      </div>
    </Modal>
  );
}
