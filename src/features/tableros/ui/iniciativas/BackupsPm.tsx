"use client";

// Backup de PM (2026-12-21), en el encabezado de «Gestión de Iniciativas». Un PM elige a otro PM como su backup (uno o varios) y el
// backup ve y edita todas sus iniciativas, como si fuera él (lo cubre en vacaciones o ausencias). No cambia quién es el PM ni a quién se
// le miden. Un PM ve el botón con sus backups y a quién cubre él; un Admin elige los de cualquier PM. Los demás roles no ven nada.

import { useState } from "react";
import Modal from "@/components/Modal";
import { textoBackups, type PmDeLaLista } from "../../dominio/backups-pm";
import { Boton, enviar, Nota, useCarga } from "../comun";

const URL_API = "/api/iniciativas/backups";

interface Datos { pms: PmDeLaLista[]; backups: Record<string, string[]>; yo: string | null; esAdmin: boolean }

export default function BackupsPm() {
  const { data, recargar } = useCarga<Datos>(URL_API);
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState<Record<string, string[]>>({});
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);

  if (!data) return null;
  const { pms, backups, yo, esAdmin } = data;
  const soyPm = !!yo && pms.some((p) => p.id === yo);
  if (!soyPm && !esAdmin) return null;

  const cubro = soyPm ? pms.filter((p) => (backups[p.id] ?? []).includes(yo!)).map((p) => p.nombre) : [];
  // Un PM edita solo los suyos; un Admin, los de todos los PM.
  const editables = esAdmin ? pms : pms.filter((p) => p.id === yo);

  function abrir() {
    setBorrador(Object.fromEntries(editables.map((p) => [p.id, backups[p.id] ?? []])));
    setFallo(null);
    setAbierto(true);
  }

  function alternar(pm: string, backup: string) {
    setBorrador((b) => {
      const actual = b[pm] ?? [];
      return { ...b, [pm]: actual.includes(backup) ? actual.filter((x) => x !== backup) : [...actual, backup] };
    });
  }

  async function guardar() {
    setGuardando(true); setFallo(null);
    try {
      const igual = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
      for (const p of editables) {
        const nuevos = borrador[p.id] ?? [];
        if (!igual(nuevos, backups[p.id] ?? [])) await enviar(URL_API, "PUT", { pmPersonaId: p.id, backups: nuevos });
      }
      await recargar();
      setAbierto(false);
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "Error");
    } finally {
      setGuardando(false);
    }
  }

  const etiqueta = soyPm ? textoBackups(backups[yo!] ?? [], pms) : "Backups de PM";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-[0.75rem] text-[var(--text-muted)]">
        <Boton onClick={abrir} title="El backup ve y edita todas tus iniciativas (te cubre en vacaciones o ausencias)">🤝 {etiqueta}</Boton>
        {cubro.length > 0 && <span>Cubres a: <span className="text-[var(--text-secondary)]">{cubro.join(", ")}</span></span>}
      </div>

      {abierto && (
        <Modal open onClose={() => { if (!guardando) setAbierto(false); }} width={520} label="Backup de PM">
          <div className="flex flex-col gap-3 p-5">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{esAdmin ? "Backups de los PM" : "Tu backup"}</h2>
            <p className="text-[0.78rem] text-[var(--text-muted)]">
              El backup ve y edita todas las iniciativas del PM, como si fuera él. No cambia quién es el PM ni a quién se le miden.
            </p>
            {editables.map((p) => {
              const otros = pms.filter((x) => x.id !== p.id);
              return (
                <fieldset key={p.id} className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
                  {esAdmin && <legend className="px-1 text-[0.8rem] font-semibold text-[var(--text-primary)]">{p.nombre}</legend>}
                  {otros.length === 0 ? <span className="text-[0.78rem] text-[var(--text-muted)]">No hay otros PM.</span> : (
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {otros.map((o) => (
                        <label key={o.id} className="flex items-center gap-1.5 text-[0.8rem] text-[var(--text-secondary)]">
                          <input type="checkbox" checked={(borrador[p.id] ?? []).includes(o.id)} onChange={() => alternar(p.id, o.id)} />
                          {o.nombre}
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>
              );
            })}
            {fallo && <Nota tono="mal">{fallo}</Nota>}
            <div className="flex justify-end gap-2">
              <Boton type="button" onClick={() => setAbierto(false)} disabled={guardando}>Cancelar</Boton>
              <Boton primario type="button" onClick={() => void guardar()} disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</Boton>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
