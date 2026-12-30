"use client";

// «Actualizar los tableros» de una plantilla (Tableros → Plantillas, 2026-12-28): el «Actualizar a la plantilla» de cada tablero, para todos
// los tableros vigentes que nacieron de ella (también los archivados de la lista, que siguen en las métricas).
// Primero REVISA cada uno (no guarda nada) y lista qué le agregaría; los que ya están al día no se tocan. Se desmarcan los que no se quieran
// y, al confirmar, se aplica a cada tablero la misma operación del botón individual (tablero.plantilla_actualizar: agrega, acomoda columnas y
// pasos de los entregables, llena la Fase vacía de un paso; no borra ni cambia otros valores, y queda en su historial). Va de uno en uno, así que
// si se corta, volver a abrirlo trae lo que faltó (la operación es idempotente).
// Ojo: un item de la plantilla que el equipo BORRÓ (no archivó) vuelve a aparecer; por eso se revisa antes.

import { useEffect, useState } from "react";
import Modal from "@/components/Modal";
import { ErrorBox, Loader } from "@/components/ui";
import type { RevisionPlantilla } from "../datos/actualizar-plantilla";
import type { TableroResumen } from "../datos/tableros";
import { Boton, enviar, Nota } from "./comun";
import { Lista, seccionesResumen } from "./tablero/ActualizarPlantillaModal";

type Resumen = RevisionPlantilla["resumen"];
type Estado = "revisando" | "pendiente" | "al-dia" | "aplicando" | "hecho" | "error";
interface Fila { id: string; nombre: string; codigo: string | null; oculto: boolean; estado: Estado; resumen?: Resumen; error?: string }

const REVISAR_A_LA_VEZ = 4;
const urlDe = (id: string) => `/api/tableros/tableros/${id}`;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que le cambia a un tablero, en una línea. */
function resumenCorto(r: Resumen): string {
  const etiquetas = r.etiquetas.length;
  const renombres = r.renombradas.length + (r.gruposRenombrados?.length ?? 0);
  const orden = r.reordenadas.item + r.reordenadas.sub;
  return [
    r.grupos.length ? plural(r.grupos.length, "grupo", "grupos") : null,
    r.columnas.length ? plural(r.columnas.length, "columna", "columnas") : null,
    r.items ? plural(r.items, "elemento", "elementos") : null,
    r.subelementos ? plural(r.subelementos, "subelemento", "subelementos") : null,
    r.pasos?.length ? `pasos de ${plural(r.pasos.length, "entregable", "entregables")}` : null,
    etiquetas ? `etiquetas en ${plural(etiquetas, "columna", "columnas")}` : null,
    renombres ? plural(renombres, "nombre", "nombres") : null,
    r.roles.length ? plural(r.roles.length, "rol", "roles") : null,
    orden ? "orden de columnas" : null,
  ].filter(Boolean).join(" · ") || "Ajustes menores";
}

export default function ActualizarTablerosModal({ plantilla, onCerrar }: {
  plantilla: { id: string; nombre: string; version: number }; onCerrar(): void;
}) {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [abierto, setAbierto] = useState<string | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const [terminado, setTerminado] = useState(false);

  const cambiar = (id: string, cambio: Partial<Fila>) => setFilas((fs) => fs?.map((f) => (f.id === id ? { ...f, ...cambio } : f)) ?? fs);

  // Lista de tableros de la plantilla y la revisión de cada uno (de a REVISAR_A_LA_VEZ: cada una lee el tablero completo).
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const { tableros } = await enviar<{ tableros: TableroResumen[] }>("/api/tableros/tableros", "GET", undefined, { actividad: "carga" });
        const suyos = tableros.filter((t) => t.plantillaId === plantilla.id)
          .sort((a, b) => (a.codigo ?? a.nombre).localeCompare(b.codigo ?? b.nombre, "es", { numeric: true }));
        if (!vivo) return;
        setFilas(suyos.map((t) => ({ id: t.id, nombre: t.nombre, codigo: t.codigo, oculto: !!t.ocultoAt, estado: "revisando" })));
        let i = 0;
        const trabajador = async () => {
          while (vivo && i < suyos.length) {
            const t = suyos[i++];
            try {
              const r = await enviar<RevisionPlantilla>(urlDe(t.id), "POST", { op: "tablero.plantilla_revisar" }, { actividad: "carga" });
              if (!vivo) return;
              cambiar(t.id, { estado: r.resumen.vacio ? "al-dia" : "pendiente", resumen: r.resumen });
              if (!r.resumen.vacio) setMarcados((m) => new Set(m).add(t.id));
            } catch (e) {
              if (vivo) cambiar(t.id, { estado: "error", error: e instanceof Error ? e.message : "No se pudo revisar" });
            }
          }
        };
        await Promise.all(Array.from({ length: REVISAR_A_LA_VEZ }, trabajador));
      } catch (e) {
        if (vivo) setError(e instanceof Error ? e.message : "No se pudieron leer los tableros");
      }
    })();
    return () => { vivo = false; };
  }, [plantilla.id]);

  // De uno en uno: cada actualización escribe bastante y así el avance se ve tablero por tablero.
  async function aplicar() {
    if (!filas) return;
    setAplicando(true);
    for (const f of filas.filter((x) => x.estado === "pendiente" && marcados.has(x.id))) {
      cambiar(f.id, { estado: "aplicando" });
      try {
        const r = await enviar<RevisionPlantilla>(urlDe(f.id), "POST", { op: "tablero.plantilla_actualizar" });
        cambiar(f.id, { estado: "hecho", resumen: r.resumen });
      } catch (e) {
        cambiar(f.id, { estado: "error", error: e instanceof Error ? e.message : "No se pudo actualizar" });
      }
    }
    setAplicando(false);
    setTerminado(true);
  }

  const revisando = !filas || filas.some((f) => f.estado === "revisando");
  const pendientes = filas?.filter((f) => f.estado === "pendiente") ?? [];
  const aActualizar = pendientes.filter((f) => marcados.has(f.id)).length;
  const alDia = filas?.filter((f) => f.estado === "al-dia").length ?? 0;
  const hechos = filas?.filter((f) => f.estado === "hecho").length ?? 0;
  const conError = filas?.filter((f) => f.estado === "error").length ?? 0;
  // Los que ya están al día van al final, plegados en una línea.
  const visibles = filas?.filter((f) => f.estado !== "al-dia") ?? [];
  const nombresAlDia = filas?.filter((f) => f.estado === "al-dia").map((f) => f.codigo ?? f.nombre) ?? [];

  function marcar(id: string, si: boolean) {
    setMarcados((m) => { const n = new Set(m); if (si) n.add(id); else n.delete(id); return n; });
  }

  const insignia = (f: Fila) => {
    const [texto, color] = {
      revisando: ["Revisando…", "var(--text-muted)"], pendiente: ["Por actualizar", "var(--warn)"], "al-dia": ["Al día", "var(--ok)"],
      aplicando: ["Actualizando…", "var(--accent)"], hecho: ["Actualizado", "var(--ok)"], error: ["No se pudo", "var(--bad)"],
    }[f.estado];
    return <span className="shrink-0 text-[0.72rem] font-semibold" style={{ color }}>{texto}</span>;
  };

  return (
    <Modal open onClose={aplicando ? () => {} : onCerrar} width={720} label="Actualizar los tableros de la plantilla">
      <div className="shrink-0 px-5 pb-3 pt-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Actualizar los tableros de «{plantilla.nombre}»</h2>
        <p className="mt-1 text-[0.8rem] text-[var(--text-muted)]">
          Cada tablero creado desde esta plantilla es una copia. Aquí se le trae a cada uno lo nuevo de la versión {plantilla.version}, igual que
          con «Actualizar a la plantilla» en el tablero: se agregan grupos, columnas y elementos que le faltan, se igualan las etiquetas, se
          acomodan las columnas y los pasos de los entregables quedan en el orden de la plantilla (con su Fase, si no tenían). No se borra nada
          ni se cambian otros valores.
        </p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5">
        {error && <ErrorBox msg={error} />}
        {!filas && !error && <Loader />}
        {filas && filas.length === 0 && <Nota>Ningún tablero vigente nació de esta plantilla.</Nota>}
        {filas && filas.length > 0 && (
          <>
            {terminado
              ? <Nota tono={conError ? "mal" : "ok"}>
                  {plural(hechos, "tablero actualizado", "tableros actualizados")}{conError ? ` · ${plural(conError, "no se pudo", "no se pudieron")} (abajo el motivo)` : ""}.
                </Nota>
              : revisando
                ? <Nota>Revisando {filas.length} tableros… ({filas.filter((f) => f.estado !== "revisando").length} listos)</Nota>
                : pendientes.length
                  ? <Nota>
                      {plural(pendientes.length, "tablero tiene", "tableros tienen")} cambios por traer{alDia ? ` y ${plural(alDia, "ya está", "ya están")} al día` : ""}.
                      Desmarca los que no quieras actualizar; con ▸ ves el detalle.
                    </Nota>
                  : <Nota tono="ok">Todos los tableros de esta plantilla ya están al día.</Nota>}
            <ul className="flex flex-col gap-1.5">
              {visibles.map((f) => {
                const seleccionable = f.estado === "pendiente" && !aplicando && !terminado;
                const detalle = f.resumen && !f.resumen.vacio ? seccionesResumen(f.resumen, f.estado === "hecho") : [];
                return (
                  <li key={f.id} className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border)" }}>
                    <div className="flex items-start gap-2 text-[0.82rem]">
                      <input type="checkbox" className="mt-0.5 accent-[var(--accent)]" aria-label={`Actualizar ${f.codigo ?? f.nombre}`}
                        disabled={!seleccionable} checked={(f.estado === "pendiente" && marcados.has(f.id)) || f.estado === "aplicando" || f.estado === "hecho"}
                        onChange={(e) => marcar(f.id, e.target.checked)} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {f.codigo && <span className="mr-1.5 text-[var(--text-muted)]">{f.codigo}</span>}{f.nombre}
                          </span>
                          {f.oculto && <span className="shrink-0 text-[0.7rem] text-[var(--text-disabled)]" title="Archivado de la lista: sigue en las métricas">archivado de la lista</span>}
                        </div>
                        {f.resumen && !f.resumen.vacio && (
                          <button type="button" onClick={() => setAbierto(abierto === f.id ? null : f.id)}
                            className="mt-0.5 text-left text-[0.75rem] text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
                            {abierto === f.id ? "▾" : "▸"} {resumenCorto(f.resumen)}
                          </button>
                        )}
                        {f.error && <p className="mt-0.5 text-[0.75rem] text-[var(--bad)]">{f.error}</p>}
                        {abierto === f.id && detalle.length > 0 && (
                          <div className="mt-2 border-t pt-2" style={{ borderColor: "var(--border-subtle)" }}>
                            {detalle.map((x) => <Lista key={x.titulo} titulo={x.titulo} lineas={x.lineas} />)}
                          </div>
                        )}
                      </div>
                      {insignia(f)}
                    </div>
                  </li>
                );
              })}
            </ul>
            {nombresAlDia.length > 0 && (
              <p className="text-[0.75rem] text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--ok)]">Al día ({nombresAlDia.length}):</span> {nombresAlDia.join(", ")}
              </p>
            )}
            {pendientes.length > 0 && !terminado && (
              <p className="pb-1 text-[0.72rem] text-[var(--text-muted)]">
                Lo que el equipo archivó a propósito no se vuelve a traer, pero un elemento de la plantilla que se <strong>borró</strong> del tablero
                sí vuelve a aparecer: revisa el detalle. Lo nuevo entra vacío (sin responsable ni fechas).
              </p>
            )}
          </>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3" style={{ borderColor: "var(--border-subtle)" }}>
        <Boton onClick={onCerrar} disabled={aplicando}>{terminado || (!revisando && !pendientes.length) ? "Cerrar" : "Cancelar"}</Boton>
        {!terminado && pendientes.length > 0 && (
          <Boton primario onClick={() => { void aplicar(); }} disabled={aplicando || revisando || !aActualizar}>
            {aplicando ? "Actualizando…" : `Actualizar ${plural(aActualizar, "tablero", "tableros")}`}
          </Boton>
        )}
      </div>
    </Modal>
  );
}
