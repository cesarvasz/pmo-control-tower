"use client";

// Backup de PM por proyecto o por iniciativa (2026-12-23). Cada tarjeta de proyecto en /tableros, el encabezado del tablero y cada fila de
// la lista de Iniciativas tienen su botón «🤝 Backup»: el PM de eso (o un Admin) elige a otro PM, y ese backup ve y edita ESE proyecto o
// ESA iniciativa como si fuera el PM. Quien es backup lo ve marcado en azul (MarcaBackup), para reconocerlo de un vistazo.

import { useState, type CSSProperties } from "react";
import Modal from "@/components/Modal";
import {
  backupDe, nombreCorto, nombrePm, type MapaBackups, type ObjetivoBackup, type PmDeLaLista, type QuienAsigna,
} from "../dominio/backups-pm";
import { Boton, enviar, estiloControl, Nota, useCarga } from "./comun";

const URL_API = "/api/backups";

export interface DatosBackups extends MapaBackups {
  pms: PmDeLaLista[];
  /** Mi persona del directorio. */
  yo: string | null;
  esAdmin: boolean;
  /** Los proyectos donde soy el PM (donde puedo elegir el backup). */
  pmDe: string[];
}

/** Los backups de todos los proyectos e iniciativas (se mantiene al día en vivo). `activo` = false no pide nada. */
export function useBackups(activo = true) {
  return useCarga<DatosBackups>(activo ? URL_API : "");
}

/** Quien mira, para las reglas de quién asigna (dominio/backups-pm). */
export function quienAsigna(d: DatosBackups | null): QuienAsigna {
  return { esAdmin: !!d?.esAdmin, personaId: d?.yo ?? null, pmDe: d?.pmDe ?? [] };
}

/** ¿Soy el backup de esto? */
export function soyBackup(d: DatosBackups | null, o: ObjetivoBackup): boolean {
  return !!d?.yo && backupDe(d, o) === d.yo;
}

/** El color de lo que se cubre como backup (azul «info»: no se confunde con los semáforos ni con el acento). */
export const COLOR_BACKUP = "var(--info)";
export const FONDO_BACKUP = "color-mix(in srgb, var(--info) 10%, transparent)";

/** Pastilla «🤝 Eres backup» (con el PM al que cubre, si se sabe). */
export function MarcaBackup({ pm, compacta }: { pm?: string; compacta?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px align-middle text-[0.66rem] font-semibold"
      style={{ background: "color-mix(in srgb, var(--info) 18%, transparent)", color: "color-mix(in srgb, var(--info) 60%, var(--text-primary))" }}
      title={`Eres el backup${pm ? ` de ${pm}` : " del PM"}: lo ves y lo editas como el PM`}
    >
      🤝 {compacta ? "Backup" : `Eres backup${pm ? ` de ${nombreCorto(pm)}` : ""}`}
    </span>
  );
}

/**
 * El botón «🤝 Backup» de un proyecto o una iniciativa. Quien puede asignar lo ve como botón (abre la ventana para elegir); los demás ven
 * solo el nombre del backup (o nada). `excluir`: las personas que son el PM (no pueden ser su propio backup); `pmNombre`, para el texto.
 */
export function BotonBackup({ objetivo, datos, puedeAsignar, excluir = [], pmNombre, nombre, alGuardar, className = "", style }: {
  objetivo: ObjetivoBackup;
  datos: DatosBackups | null;
  puedeAsignar: boolean;
  excluir?: string[];
  pmNombre?: string;
  /** El nombre del proyecto o la iniciativa (título de la ventana). */
  nombre: string;
  alGuardar(): Promise<void> | void;
  className?: string;
  style?: CSSProperties;
}) {
  const [abierto, setAbierto] = useState(false);
  const [elegido, setElegido] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  if (!datos) return null;
  const actual = backupDe(datos, objetivo);
  const nombreActual = nombrePm(actual, datos.pms);
  const yoSoy = !!datos.yo && actual === datos.yo;

  if (!puedeAsignar) {
    if (!actual) return null;
    return (
      <span className={`text-[0.72rem] ${className}`} style={{ color: yoSoy ? COLOR_BACKUP : "var(--text-muted)", ...style }} title={`Backup del PM: ${nombreActual || "—"}`}>
        🤝 {yoSoy ? "Tú" : nombreCorto(nombreActual) || "Backup"}
      </span>
    );
  }

  const candidatos = datos.pms.filter((p) => !excluir.includes(p.id));
  function abrir() {
    setElegido(actual ?? "");
    setFallo(null);
    setAbierto(true);
  }
  async function guardar() {
    setGuardando(true); setFallo(null);
    try {
      await enviar(URL_API, "PUT", { [objetivo.tipo === "tablero" ? "tableroId" : "elementoId"]: objetivo.id, backup: elegido || null });
      await alGuardar();
      setAbierto(false);
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "Error");
    } finally {
      setGuardando(false);
    }
  }
  const que = objetivo.tipo === "tablero" ? "proyecto" : "iniciativa";

  return (
    <>
      <button
        type="button" onClick={(ev) => { ev.stopPropagation(); abrir(); }} onKeyDown={(ev) => ev.stopPropagation()}
        title={actual ? `Backup del PM: ${nombreActual}. Clic para cambiarlo` : `Elegir un PM de backup: ve y edita esta ${que} como el PM`}
        className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-[0.7rem] transition-colors hover:border-[var(--info)] ${className}`}
        style={{
          borderColor: actual ? COLOR_BACKUP : "var(--border)", background: actual ? FONDO_BACKUP : "var(--bg-base)",
          color: actual ? "color-mix(in srgb, var(--info) 60%, var(--text-primary))" : "var(--text-muted)", ...style,
        }}
      >
        🤝 {actual ? nombreCorto(nombreActual) || "Backup" : "Backup"}
      </button>

      {abierto && (
        <div onClick={(ev) => ev.stopPropagation()} onKeyDown={(ev) => ev.stopPropagation()}>
          <Modal open onClose={() => { if (!guardando) setAbierto(false); }} width={460} label="Backup del PM">
            <form className="flex flex-col gap-3 p-5" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">Backup del PM</h2>
              <p className="text-[0.8rem] font-semibold text-[var(--text-secondary)]">{nombre}{pmNombre ? <span className="font-normal text-[var(--text-muted)]"> · PM {pmNombre}</span> : null}</p>
              <p className="text-[0.78rem] text-[var(--text-muted)]">
                El backup ve y edita {objetivo.tipo === "tablero" ? "este proyecto" : "esta iniciativa"} como si fuera el PM (lo cubre en vacaciones o
                ausencias), y le aparece marcado en azul. No cambia quién es el PM ni a quién se le mide.
              </p>
              <label className="flex flex-col gap-1 text-[0.75rem] font-semibold text-[var(--text-secondary)]">PM de backup
                <select autoFocus value={elegido} onChange={(ev) => setElegido(ev.target.value)} {...estiloControl} className={`${estiloControl.className} py-1.5`}>
                  <option value="">Sin backup</option>
                  {candidatos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </label>
              {fallo && <Nota tono="mal">{fallo}</Nota>}
              <div className="flex justify-end gap-2">
                <Boton type="button" onClick={() => setAbierto(false)} disabled={guardando}>Cancelar</Boton>
                <Boton primario type="submit" disabled={guardando || elegido === (actual ?? "")}>{guardando ? "Guardando…" : "Guardar"}</Boton>
              </div>
            </form>
          </Modal>
        </div>
      )}
    </>
  );
}
