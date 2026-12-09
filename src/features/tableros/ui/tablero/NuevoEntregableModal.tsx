"use client";

// «Agregar entregable»: pide el nombre y si es de DESARROLLO. Si lo es, el entregable nace con los pasos de la plantilla como subelementos
// (dominio/pasos-entregable.ts); después se reordenan y se les agregan otros como a cualquier subelemento.

import { useState } from "react";
import Modal from "@/components/Modal";
import { Boton, estiloControl, Nota } from "../comun";

export default function NuevoEntregableModal({ grupo, pasos, onCrear, onCerrar }: {
  grupo: string; pasos: string[]; onCrear(d: { nombre: string; desarrollo: boolean }): Promise<void>; onCerrar(): void;
}) {
  const [nombre, setNombre] = useState("");
  const [desarrollo, setDesarrollo] = useState(true);
  const [creando, setCreando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  async function crear() {
    if (!nombre.trim()) { setFallo("El entregable necesita un nombre."); return; }
    setCreando(true); setFallo(null);
    try {
      await onCrear({ nombre: nombre.trim(), desarrollo });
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
    <Modal open onClose={onCerrar} width={520} label="Agregar entregable">
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Agregar entregable <span className="text-[0.8rem] font-normal text-[var(--text-muted)]">en «{grupo}»</span></h2>
        <label className="flex flex-col gap-1 text-[0.75rem] font-semibold text-[var(--text-secondary)]">Nombre del entregable
          <input autoFocus value={nombre} maxLength={255} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void crear(); }}
            {...estiloControl} className={`${estiloControl.className} py-1.5`} />
        </label>
        <div className="flex flex-col gap-1.5">
          {opcion(true, "De desarrollo", pasos.length ? `Se agregan ${pasos.length} pasos como subelementos.` : "La plantilla no tiene pasos definidos: se crea sin subelementos.")}
          {opcion(false, "Otro", "Se crea solo el entregable, sin subelementos.")}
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
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton primario onClick={() => { void crear(); }} disabled={creando}>{creando ? "Creando…" : "Crear entregable"}</Boton>
        </div>
      </div>
    </Modal>
  );
}
