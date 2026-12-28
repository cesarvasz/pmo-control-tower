"use client";

// Popup del botón «⬇ Excel» del tablero (pedido 2026-12-28): pregunta qué descargar —todo el tablero o solo un entregable— y arma el
// Excel en el navegador con los mismos valores que muestra la pantalla (dominio/exportar-excel.ts + lib/xlsx.ts). No pasa por el servidor.
// Si el tablero no tiene elementos de Tipo «Entregable» (Iniciativas, PML, tableros libres), la segunda opción ofrece cualquier elemento.

import { useState } from "react";
import Modal from "@/components/Modal";
import { libroXlsx, TIPO_XLSX } from "@/lib/xlsx";
import { elementosEnOrden, entregablesDe, hojasExportacion, nombreArchivoExportacion, type DatosExportacion } from "../../dominio/exportar-excel";
import { hoyLocal } from "../../dominio/formulas";
import { Boton, estiloControl, Nota } from "../comun";

export default function ExportarExcelModal({ datos, onCerrar }: {
  /** Sin `hoy`: se toma al descargar. */
  datos: Omit<DatosExportacion, "hoy">;
  onCerrar(): void;
}) {
  const entregables = entregablesDe(datos);
  const conEntregables = entregables.length > 0;
  const opciones = conEntregables ? entregables : elementosEnOrden(datos);
  const grupoPorId = new Map(datos.grupos.map((g) => [g.id, g.titulo]));
  const sustantivo = conEntregables ? "entregable" : "elemento";

  const [alcance, setAlcance] = useState<"todo" | "elemento">("todo");
  const [elementoId, setElementoId] = useState(opciones[0]?.id ?? "");
  const [fallo, setFallo] = useState<string | null>(null);
  const totalItems = datos.elementos.filter((e) => !e.parentId).length;
  const totalSubs = datos.elementos.length - totalItems;
  const subsDe = (id: string) => datos.elementos.filter((e) => e.parentId === id).length;

  function descargar() {
    setFallo(null);
    try {
      const hoy = hoyLocal();
      const completos = { ...datos, hoy };
      const elegido = alcance === "elemento" ? opciones.find((e) => e.id === elementoId) ?? null : null;
      if (alcance === "elemento" && !elegido) { setFallo(`Elige un ${sustantivo}.`); return; }
      const hojas = hojasExportacion(completos, elegido ? { tipo: "elemento", elementoId: elegido.id } : { tipo: "todo" });
      const blob = new Blob([libroXlsx(hojas) as BlobPart], { type: TIPO_XLSX });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nombreArchivoExportacion(datos.tablero, hoy, elegido);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onCerrar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "No se pudo armar el Excel");
    }
  }

  const opcion = (valor: "todo" | "elemento", titulo: string, detalle: string, deshabilitada = false) => (
    <label
      className={`flex items-start gap-2.5 rounded-lg border p-3 ${deshabilitada ? "opacity-50" : "cursor-pointer"}`}
      style={{ borderColor: alcance === valor ? "var(--accent)" : "var(--border)", background: alcance === valor ? "var(--bg-base)" : undefined }}
    >
      <input type="radio" name="alcance-excel" className="mt-0.5" checked={alcance === valor} disabled={deshabilitada} onChange={() => setAlcance(valor)} />
      <span>
        <span className="block text-[0.85rem] font-semibold text-[var(--text-primary)]">{titulo}</span>
        <span className="block text-[0.75rem] text-[var(--text-muted)]">{detalle}</span>
      </span>
    </label>
  );

  return (
    <Modal open onClose={onCerrar} width={500} label="Descargar en Excel">
      <div className="flex flex-col gap-3 p-5">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Descargar en Excel</h2>
          <p className="text-[0.8rem] text-[var(--text-muted)]">¿Qué quieres descargar? Sale con los mismos datos que ves en el tablero.</p>
        </div>
        {fallo && <Nota tono="mal">{fallo}</Nota>}
        {opcion("todo", "Todo el tablero", `${totalItems} elementos y ${totalSubs} subelementos, en dos hojas (Elementos y Subelementos).`)}
        {opcion(
          "elemento", `Solo un ${sustantivo}`,
          opciones.length ? `Sus datos y sus subelementos${conEntregables ? " (los pasos)" : ""}, en una hoja.` : "Este tablero no tiene elementos.",
          !opciones.length,
        )}
        {alcance === "elemento" && opciones.length > 0 && (
          <label className="block">
            <span className="mb-1 block text-[0.72rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{conEntregables ? "Entregable" : "Elemento"}</span>
            <select value={elementoId} onChange={(e) => setElementoId(e.target.value)} {...estiloControl} className={`${estiloControl.className} w-full py-1.5`}>
              {opciones.map((e) => (
                <option key={e.id} value={e.id}>
                  {grupoPorId.get(e.grupoId ?? "") ? `${grupoPorId.get(e.grupoId ?? "")} · ` : ""}{e.nombre} ({subsDe(e.id)} subelementos)
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton primario onClick={descargar} disabled={alcance === "elemento" && !elementoId}>⬇ Descargar</Boton>
        </div>
      </div>
    </Modal>
  );
}
