"use client";

// Sale al elegir el Tipo «Entregable» en un item: pregunta su PAQUETE. «De desarrollo» recibe los pasos de desarrollo de la plantilla como subelementos;
// «Innovación» (2026-12-28), los 3 pasos del prototipo + los de desarrollo; «Otro», los suyos (por defecto, solo «Lecciones aprendidas con el equipo»).
// Ver dominio/pasos-entregable.ts.
// Después se reordenan y se les agregan otros como a cualquier subelemento.

import { useState } from "react";
import Modal from "@/components/Modal";
import { Boton, Nota } from "../comun";
import { PAQUETES_ENTREGABLE, type PaqueteEntregable, type PasoEntregable } from "../../dominio/pasos-entregable";
import { etiquetaRol } from "../../dominio/roles-proyecto";

export default function PasosEntregableModal({ nombre, pasos, onAceptar, onCerrar }: {
  nombre: string; pasos: Record<PaqueteEntregable, PasoEntregable[]>; onAceptar(paquete: PaqueteEntregable): Promise<void>; onCerrar(): void;
}) {
  const [paquete, setPaquete] = useState<PaqueteEntregable>("desarrollo");
  const [creando, setCreando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  const lista = pasos[paquete];

  async function aceptar() {
    if (!lista.length) { onCerrar(); return; } // la plantilla no define pasos para esta opción: no hay nada que crear
    setCreando(true); setFallo(null);
    try {
      await onAceptar(paquete);
      onCerrar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "Error");
      setCreando(false);
    }
  }

  const detalle = (n: number) => (n ? `Se ${n === 1 ? "agrega 1 paso" : `agregan ${n} pasos`} como subelemento${n === 1 ? "" : "s"}.` : "La plantilla no tiene pasos definidos: queda sin subelementos.");

  const opcion = (valor: PaqueteEntregable, titulo: string, texto: string) => (
    <label key={valor} className="flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-[0.82rem]"
      style={{ borderColor: paquete === valor ? "var(--accent)" : "var(--border)", background: paquete === valor ? "var(--bg-accent-soft)" : undefined }}>
      <input type="radio" name="tipo-entregable" checked={paquete === valor} onChange={() => setPaquete(valor)} className="mt-0.5 accent-[var(--accent)]" />
      <span><strong className="text-[var(--text-primary)]">{titulo}</strong><br /><span className="text-[var(--text-muted)]">{texto}</span></span>
    </label>
  );

  return (
    <Modal open onClose={onCerrar} width={520} label="Tipo de entregable">
      {/* Encabezado y botones fijos; el medio se desplaza (la lista de Innovación no cabe en pantallas bajas). */}
      <h2 className="shrink-0 px-5 pb-3 pt-5 text-base font-semibold text-[var(--text-primary)]">Entregable <span className="text-[0.8rem] font-normal text-[var(--text-muted)]">«{nombre}»</span></h2>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5">
        <div className="flex flex-col gap-1.5">
          {PAQUETES_ENTREGABLE.map((p) => opcion(p.clave, p.etiqueta, detalle(pasos[p.clave].length)))}
        </div>
        {lista.length > 0 && (
          <ol className="list-decimal rounded-lg border py-2 pl-8 pr-3 text-[0.8rem] text-[var(--text-secondary)]" style={{ borderColor: "var(--border-subtle)" }}>
            {lista.map((p, i) => <li key={i}>{p.nombre}{(p.fase || p.rol || p.persona) && (
              <span className="ml-1.5 text-[0.7rem] text-[var(--text-muted)]">
                {[p.fase ? `Fase ${p.fase}` : null, p.rol ? `Responsable: ${etiquetaRol(p.rol)} del proyecto` : p.persona ? `Responsable: ${p.persona}` : null].filter(Boolean).join(" · ")}
              </span>
            )}</li>)}
          </ol>
        )}
        <p className="text-[0.72rem] text-[var(--text-muted)]">
          Después puedes reordenar los pasos con las flechas y agregar otros en el entregable. Las listas se editan en Tableros → Plantillas → Estructura.
        </p>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border-subtle)" }}>
        <Boton onClick={onCerrar}>Ahora no</Boton>
        <Boton primario onClick={() => { void aceptar(); }} disabled={creando}>{creando ? "Agregando…" : "Aceptar"}</Boton>
      </div>
    </Modal>
  );
}
