"use client";

// Popup del ✎ del Plan Cost (pedido 2026-12-10): los costos de SOFTWARE del proyecto, que se suman al Plan Cost y al Final Cost. Pueden ser varios:
// «+ Agregar costo de software» suma una línea; ✕ la quita (se archiva, no se borra). Se guarda la lista completa (op costos_software.guardar).

import { useState } from "react";
import Modal from "@/components/Modal";
import { leerMonto, validarLineasSoftware, type CostoSoftware } from "../../dominio/costos-software";
import { Boton, estiloControl, Nota } from "../comun";
import { dinero } from "./ResumenTablero";

interface Fila { clave: string; id?: string; descripcion: string; monto: string }

let siguiente = 0;
const nuevaFila = (): Fila => ({ clave: `n${++siguiente}`, descripcion: "", monto: "" });

export default function CostosSoftwareModal({ lineas, planElementos, onGuardar, onCerrar }: {
  lineas: CostoSoftware[];
  /** Costo plan de los elementos (para mostrar el Plan Cost que quedará). */
  planElementos: number;
  onGuardar(lineas: { id?: string; descripcion: string; monto: string }[]): Promise<void>;
  onCerrar(): void;
}) {
  const [filas, setFilas] = useState<Fila[]>(() => (lineas.length
    ? lineas.map((l) => ({ clave: l.id, id: l.id, descripcion: l.descripcion, monto: String(l.monto) }))
    : [nuevaFila()]));
  const [fallo, setFallo] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // Una línea completamente vacía no se guarda (la que se agregó y no se llenó).
  const aGuardar = filas.filter((f) => f.id || f.descripcion.trim() || f.monto.trim());
  const software = aGuardar.reduce((a, f) => a + Math.round((leerMonto(f.monto) ?? 0) * 100), 0) / 100;
  const cambiar = (clave: string, parte: Partial<Fila>) => setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, ...parte } : f)));

  async function guardar() {
    setFallo(null);
    const lista = aGuardar.map((f) => ({ ...(f.id ? { id: f.id } : {}), descripcion: f.descripcion, monto: f.monto }));
    try { validarLineasSoftware(lista); } catch (e) { setFallo(e instanceof Error ? e.message : "Revisa los costos"); return; }
    setGuardando(true);
    try {
      await onGuardar(lista);
      onCerrar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal open onClose={onCerrar} width={620} label="Costos de software">
      <div className="flex max-h-[85vh] flex-col gap-3 overflow-y-auto p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Costos de software</h2>
          <p className="text-[0.8rem] text-[var(--text-muted)]">Licencias, suscripciones y demás software del proyecto. Se suman al Plan Cost y al Final Cost.</p>
        </div>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        <table className="pmo">
          <thead>
            <tr><th>Descripción</th><th style={{ width: 160, textAlign: "right" }}>Monto ($)</th><th style={{ width: 36 }} /></tr>
          </thead>
          <tbody>
            {filas.map((f, i) => {
              const montoMal = f.monto.trim() !== "" && leerMonto(f.monto) === null;
              return (
                <tr key={f.clave}>
                  <td>
                    <input
                      value={f.descripcion} maxLength={200} placeholder="p. ej. Licencias Jira (12 meses)" aria-label={`Descripción del costo ${i + 1}`}
                      autoFocus={i === filas.length - 1 && !f.id} onChange={(e) => cambiar(f.clave, { descripcion: e.target.value })}
                      {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}
                    />
                  </td>
                  <td>
                    <input
                      value={f.monto} inputMode="decimal" placeholder="0.00" aria-label={`Monto del costo ${i + 1}`} aria-invalid={montoMal}
                      onChange={(e) => cambiar(f.clave, { monto: e.target.value })}
                      {...estiloControl} className={`${estiloControl.className} w-full py-1.5 text-right tabular-nums`}
                      style={{ ...estiloControl.style, ...(montoMal ? { borderColor: "var(--bad)" } : {}) }}
                    />
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <button
                      type="button" onClick={() => setFilas((fs) => fs.filter((x) => x.clave !== f.clave))} aria-label={`Quitar el costo ${i + 1}`} title="Quitar"
                      className="rounded px-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--bad)]"
                    >✕</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div><Boton onClick={() => setFilas((fs) => [...fs, nuevaFila()])}>+ Agregar costo de software</Boton></div>

        <div className="rounded-lg border px-3 py-2 text-[0.82rem] tabular-nums text-[var(--text-secondary)]" style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
          Elementos {dinero(planElementos)} + Software {dinero(software)} = <strong className="text-[var(--text-primary)]">Plan Cost {dinero(Math.round((planElementos + software) * 100) / 100)}</strong>
        </div>

        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar} disabled={guardando}>Cancelar</Boton>
          <Boton primario onClick={() => { void guardar(); }} disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</Boton>
        </div>
      </div>
    </Modal>
  );
}
