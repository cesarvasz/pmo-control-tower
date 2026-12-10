"use client";

// Popup del «ojito» de una fila (pedido 2026-12-10; va donde estaba la columna «Alertas»): TODA la información de la fila, de solo lectura.
// Lleva sus alertas, lo que le falta para el costo, hasta qué fecha se calculó su costo y todas sus columnas (también las ocultas, como
// Hrs. Plan, Plan Cost y Final Cost). «Bitácora e historial» abre el panel de la burbujita del elemento.

import Modal from "@/components/Modal";
import type { Cronograma } from "../../dominio/costo-cronograma";
import { fecha } from "../../dominio/tipos-columna/fecha";
import type { Columna } from "../../dominio/tablero";
import type { EntornoCelda, PersonaCorta } from "../celdas";
import { Boton } from "../comun";
import DetalleCampos from "./DetalleCampos";
import { dinero } from "./ResumenTablero";

const ORIGEN = {
  done: "su Fecha Done", nueva: "su Nueva fecha límite", cpm: "el fin de su CPM",
  abierto: "hoy: sigue abierto y ya pasó su fin, así que sigue sumando costo hasta que se cierre",
} as const;

function Avisos({ titulo, avisos, color, fondo }: { titulo: string; avisos: string[]; color: string; fondo: string }) {
  if (!avisos.length) return null;
  return (
    <div className="rounded-lg border px-3 py-2" style={{ borderColor: color, background: fondo }}>
      <div className="text-[0.72rem] font-semibold uppercase tracking-wide" style={{ color }}>{titulo}</div>
      <ul className="list-disc pl-5 text-[0.8rem] text-[var(--text-primary)]">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
    </div>
  );
}

export default function DetalleFilaModal({
  nombre, ruta, elementoId, columnas, valorDe, personas, entorno, deMonday, alertas, faltanCosto, cronograma, subelementos, onEditar, onCerrar,
}: {
  nombre: string;
  ruta: string;
  elementoId: string;
  /** Las columnas de su nivel, ocultas incluidas. */
  columnas: Columna[];
  valorDe(c: Columna): unknown;
  personas: PersonaCorta[];
  entorno: EntornoCelda;
  deMonday(c: Columna): boolean;
  alertas: string[];
  faltanCosto: string[];
  /** Su costo por cronograma (null = el tablero no lleva costo por CPM). */
  cronograma: Cronograma | null;
  /** Cuántos subelementos tiene (un item). */
  subelementos: number;
  /** null = no puede abrir el panel del elemento. */
  onEditar: (() => void) | null;
  onCerrar(): void;
}) {
  const sobre = cronograma && cronograma.costo !== null && cronograma.costoPlan !== null ? Math.round((cronograma.costo - cronograma.costoPlan) * 100) / 100 : 0;
  return (
    <Modal open onClose={onCerrar} width={820} label={`Detalle de ${nombre}`}>
      <div className="shrink-0 border-b px-5 py-4" style={{ borderColor: "var(--border)" }}>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">{nombre || "(sin nombre)"}</h2>
        <p className="mt-0.5 text-[0.78rem] text-[var(--text-muted)]">{ruta}{subelementos ? ` · ${subelementos} subelemento${subelementos === 1 ? "" : "s"}` : ""}</p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
        <Avisos titulo="Alertas" avisos={alertas} color="var(--bad)" fondo="var(--bad-bg)" />
        <Avisos titulo="Le falta para calcular el costo" avisos={faltanCosto} color="var(--warn)" fondo="var(--warn-bg)" />
        {cronograma && (
          <p className="text-[0.8rem] text-[var(--text-secondary)]">
            {subelementos
              ? <>Sus horas y costos son la <strong>suma de sus {subelementos} subelementos</strong>.</>
              : cronograma.fechaFin && cronograma.origenFin
                ? <>El costo se calcula hasta <strong>{fecha.valor.texto(cronograma.fechaFin, {})}</strong> ({ORIGEN[cronograma.origenFin]}).</>
                : <>Todavía no se le puede calcular el costo.</>}
            {sobre > 0 && <span style={{ color: "var(--bad)" }}> Sobrecosto de {dinero(sobre)} sobre su plan.</span>}
          </p>
        )}
        <DetalleCampos
          columnas={columnas} elementoId={elementoId} valorDe={valorDe} personas={personas} entorno={entorno}
          editable={() => false} deMonday={deMonday} onCambiar={() => {}}
        />
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border)" }}>
        {onEditar && <Boton onClick={onEditar}>💬 Bitácora e historial</Boton>}
        <Boton primario onClick={onCerrar}>Cerrar</Boton>
      </div>
    </Modal>
  );
}
