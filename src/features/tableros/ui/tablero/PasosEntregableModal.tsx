"use client";

// Sale al elegir el Tipo «Entregable» en un item: pregunta si es de DESARROLLO. Si lo es, el entregable recibe los pasos de la plantilla como
// subelementos (dominio/pasos-entregable.ts); después se reordenan y se les agregan otros como a cualquier subelemento.

import { useState } from "react";
import Modal from "@/components/Modal";
import { Boton, Nota } from "../comun";

export default function PasosEntregableModal({ nombre, pasos, onAceptar, onCerrar }: {
  nombre: string; pasos: string[]; onAceptar(): Promise<void>; onCerrar(): void;
}) {
  const [desarrollo, setDesarrollo] = useState(true);
  const [creando, setCreando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  async function aceptar() {
    if (!desarrollo) { onCerrar(); return; } // «Otro»: no lleva subelementos, no hay nada que crear
    setCreando(true); setFallo(null);
    try {
      await onAceptar();
      onCerrar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "Error");
      setCreando(false);
    }
  }

  const opcion = (valor: boolean, titulo: string, detalle: string) => (
    <label className="flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-[0.82rem]"
      style={{ borderColor: desarrollo === valor ? "var(--accent)" : "var(--border)", background: desarrollo === valor ? "var(--bg-accent-soft)" : undefined }}>
      <input type="radio" name="tipo-entregable" checked={desarrollo === valor} onChange={() => setDesarrollo(valor)} className="mt-0.5 accent-[var(--accent)]" />
      <span><strong className="text-[var(--text-primary)]">{titulo}</strong><br /><span className="text-[var(--text-muted)]">{detalle}</span></span>
    </label>
  );

  return (
    <Modal open onClose={onCerrar} width={520} label="Tipo de entregable">
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Entregable <span className="text-[0.8rem] font-normal text-[var(--text-muted)]">«{nombre}»</span></h2>
        <div className="flex flex-col gap-1.5">
          {opcion(true, "De desarrollo", pasos.length ? `Se agregan ${pasos.length} pasos como subelementos.` : "La plantilla no tiene pasos definidos: queda sin subelementos.")}
          {opcion(false, "Otro", "Queda solo el entregable, sin subelementos.")}
        </div>
        {desarrollo && pasos.length > 0 && (
          <ol className="list-decimal rounded-lg border py-2 pl-8 pr-3 text-[0.8rem] text-[var(--text-secondary)]" style={{ borderColor: "var(--border-subtle)" }}>
            {pasos.map((p, i) => <li key={i}>{p}</li>)}
          </ol>
        )}
        <p className="text-[0.72rem] text-[var(--text-muted)]">
          Después puedes reordenar los pasos con las flechas y agregar otros en el entregable. La lista base se edita en Tableros → Plantillas → Estructura.
        </p>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar}>Ahora no</Boton>
          <Boton primario onClick={() => { void aceptar(); }} disabled={creando}>{creando ? "Agregando…" : "Aceptar"}</Boton>
        </div>
      </div>
    </Modal>
  );
}
