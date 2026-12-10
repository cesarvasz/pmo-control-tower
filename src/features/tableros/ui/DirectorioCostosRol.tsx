"use client";

// Costo por hora por ROL del directorio: ventana emergente (botón «Costo Hora» del Directorio) con una tablita de todos los
// roles (los de las personas) y su costo por hora. Base del costo calculado por horas trabajadas. Solo para quien administra el directorio.

import { useMemo, useState } from "react";
import { filasCostosRol, type CostoRol, type FilaCostoRol } from "../dominio/costos-rol";
import { EmptyRow, Loader } from "@/components/ui";
import Modal from "@/components/Modal";
import { Boton, enviar, estiloControl, Nota, useCarga } from "./comun";

const URL_COSTOS = "/api/tableros/personas/costos-rol";

const dinero = (n: number) => n.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** El costo de un rol: se guarda al salir de la casilla (o con Enter); vacío lo quita. */
function CeldaCosto({ fila, onError, onGuardado }: { fila: FilaCostoRol; onError(m: string): void; onGuardado(rol: string, costo: number | null): void }) {
  const inicial = fila.costoHora === null ? "" : String(fila.costoHora);
  const [texto, setTexto] = useState(inicial);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    if (texto === inicial) return;
    setGuardando(true);
    try {
      const r = await enviar<{ costoHora: number | null }>(URL_COSTOS, "PUT", { rol: fila.rol, costoHora: texto });
      setTexto(r.costoHora === null ? "" : String(r.costoHora));
      onGuardado(fila.rol, r.costoHora);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Error");
      setTexto(inicial);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <input
      type="number" min={0} step="0.01" inputMode="decimal" placeholder="Sin costo" value={texto} disabled={guardando}
      aria-label={`Costo por hora de ${fila.rol}`} onChange={(e) => setTexto(e.target.value)} onBlur={() => void guardar()}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      {...estiloControl} className={`${estiloControl.className} w-32 text-right`}
    />
  );
}

export function CostosRolModal({ personas, onCerrar }: { personas: { rol: string | null; activo: boolean }[]; onCerrar(): void }) {
  const { data, error, setData } = useCarga<{ costos: CostoRol[] }>(URL_COSTOS);
  const [fallo, setFallo] = useState<string | null>(null);
  const filas = useMemo(() => filasCostosRol(personas, data?.costos ?? []), [personas, data]);
  const sinCosto = filas.filter((f) => f.costoHora === null && f.personas > 0).length;

  function guardado(rol: string, costo: number | null) {
    setFallo(null);
    const resto = (data?.costos ?? []).filter((c) => c.rol !== rol);
    setData({ costos: costo === null ? resto : [...resto, { rol, costoHora: costo }] });
  }

  return (
    <Modal open onClose={onCerrar} width={560} label="Costo Hora">
      <div className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Costo Hora</h2>
        {(fallo || error) && <Nota tono="mal">{fallo ?? error}</Nota>}
        {!data && !error ? <Loader /> : filas.length === 0 ? (
          <EmptyRow msg="Todavía no hay roles." />
        ) : (
          <>
            {sinCosto > 0 && (
              <p className="text-[0.78rem]" style={{ color: "var(--warn)" }}>
                {sinCosto === 1 ? "1 rol con personas todavía no tiene costo." : `${sinCosto} roles con personas todavía no tienen costo.`}
              </p>
            )}
            <div className="table-wrap max-h-[60vh] overflow-y-auto">
              <table className="pmo">
                <thead>
                  <tr><th>Rol</th><th style={{ textAlign: "right" }}>Personas activas</th><th style={{ textAlign: "right" }}>Costo por hora</th></tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.rol} title={f.costoHora !== null ? `${dinero(f.costoHora)} por hora` : undefined}>
                      <td className="pm-name">{f.rol}</td>
                      <td style={{ textAlign: "right", color: "var(--text-secondary)" }}>{f.personas}</td>
                      <td style={{ textAlign: "right" }}>
                        <CeldaCosto key={`${f.rol}-${f.costoHora ?? ""}`} fila={f} onError={setFallo} onGuardado={guardado} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex justify-end"><Boton onClick={onCerrar}>Cerrar</Boton></div>
      </div>
    </Modal>
  );
}
