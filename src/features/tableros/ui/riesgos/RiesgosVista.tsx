"use client";

// Pestaña «Riesgos» de un tablero de proyecto (2026-12-29): la tabla de riesgos del PMIS (correlativo, nombre, descripción,
// probabilidad × impacto = criticidad, estrategia, plan de mitigación, responsable, fechas y estado). Quien edita el tablero los
// agrega y edita en una ventana; los demás los ven. Se mantiene al día sola con los avisos en vivo de la tabla riesgos.

import { useState } from "react";
import { ErrorBox, Loader } from "@/components/ui";
import { conActividad } from "@/lib/actividad";
import { hoyLocal } from "../../dominio/formulas";
import { fechaCorta } from "../../dominio/minutas";
import { contieneTexto } from "../../dominio/personas";
import {
  codigoRiesgo, criticidad, EVENTO_RIESGOS_CAMBIARON, faltaPlan, mitigacionVencida, NIVELES_IMPACTO, NIVELES_PROBABILIDAD,
  nivelCriticidad, resumenRiesgos,
  riesgoAbierto, type DatosRiesgo, type Riesgo,
} from "../../dominio/riesgos";
import type { PersonaCorta } from "../celdas";
import { Boton, enviar, estiloControl, Tarjeta, useCarga } from "../comun";
import { usePersonasPorId } from "../minutas/piezas";
import { CriticidadPill, EstadoRiesgoPill } from "./piezas";
import PanelRiesgos, { type FiltroRiesgos } from "./PanelRiesgos";
import RiesgoModal from "./RiesgoModal";

interface Respuesta { riesgos: Riesgo[]; puedoEditar: boolean }

/** El filtro del panel (una casilla de la matriz o un nivel) solo deja los riesgos abiertos que caen ahí. */
function pasaFiltro(r: Riesgo, f: FiltroRiesgos) {
  if (!f) return true;
  if (!riesgoAbierto(r.estado)) return false;
  return f.tipo === "celda" ? r.probabilidad === f.probabilidad && r.impacto === f.impacto : nivelCriticidad(criticidad(r)) === f.nivel;
}

const textoFiltro = (f: NonNullable<FiltroRiesgos>) => f.tipo === "celda"
  ? `Probabilidad ${NIVELES_PROBABILIDAD[f.probabilidad]} × Impacto ${NIVELES_IMPACTO[f.impacto]}`
  : `criticidad ${f.nivel}`;

const TH = "px-3 py-2 text-left text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]";
const TD = "px-3 py-2.5 align-top";

export default function RiesgosVista({ tableroId, personas }: { tableroId: string; personas: PersonaCorta[] }) {
  const url = `/api/tableros/tableros/${tableroId}/riesgos`;
  const { data, error, recargar } = useCarga<Respuesta>(url);
  /** La ventana abierta: "nuevo", el id de un riesgo, o nada. */
  const [abierto, setAbierto] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<FiltroRiesgos>(null);
  const [hoy] = useState(hoyLocal);
  const nombreDe = usePersonasPorId(personas);

  /** Una operación y volver a leer la lista: cuentan como UN guardado en el aviso de arriba. */
  async function operar(datos: Record<string, unknown>) {
    await conActividad("guardado", async () => {
      try {
        await enviar(url, "POST", datos);
      } finally {
        await recargar();
        window.dispatchEvent(new Event(EVENTO_RIESGOS_CAMBIARON));
      }
    });
  }

  if (!data) return error ? <ErrorBox msg={error} /> : <Loader texto="Cargando riesgos…" />;

  const { riesgos, puedoEditar } = data;
  const resumen = resumenRiesgos(riesgos, hoy);
  const visibles = riesgos.filter((r) => pasaFiltro(r, filtro) && (!busca.trim() || contieneTexto(r.nombre, busca)
    || contieneTexto(r.descripcion, busca) || contieneTexto(codigoRiesgo(r.numero), busca)));
  const elegido = abierto && abierto !== "nuevo" ? riesgos.find((r) => r.id === abierto) ?? null : null;

  async function guardar(d: DatosRiesgo) {
    await operar(elegido ? { op: "guardar", riesgoId: elegido.id, ...d } : { op: "crear", ...d });
    setAbierto(null);
  }
  async function borrar() {
    if (!elegido) return;
    await operar({ op: "borrar", riesgoId: elegido.id });
    setAbierto(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {puedoEditar && <Boton primario onClick={() => setAbierto("nuevo")}>＋ Nuevo riesgo</Boton>}
        {riesgos.length > 0 && (
          <>
            <input type="search" placeholder="Buscar riesgo…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar riesgo"
              {...estiloControl} className={`${estiloControl.className} w-56 py-1.5`} />
            {filtro && (
              <button type="button" onClick={() => setFiltro(null)}
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.76rem] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                style={{ borderColor: "var(--accent)", background: "var(--bg-accent-soft)" }}>
                Filtro: {textoFiltro(filtro)} <span aria-hidden>✕</span>
              </button>
            )}
          </>
        )}
      </div>

      {riesgos.length > 0 && <PanelRiesgos resumen={resumen} filtro={filtro} onFiltro={setFiltro} />}

      {riesgos.length === 0 ? (
        <Tarjeta>
          <div className="flex flex-col items-start gap-2 text-[0.84rem] text-[var(--text-secondary)]">
            <p>
              {puedoEditar
                ? "Registra aquí los riesgos del proyecto: qué podría pasar, qué tan probable es, cuánto afectaría y cómo se va a atender."
                : "Este proyecto todavía no tiene riesgos registrados."}
            </p>
            {puedoEditar && (
              <>
                <p className="text-[0.78rem] text-[var(--text-muted)]">
                  La criticidad se calcula sola (probabilidad × impacto) y los más críticos quedan arriba.
                </p>
                <Boton primario onClick={() => setAbierto("nuevo")}>＋ Registrar el primer riesgo</Boton>
              </>
            )}
          </div>
        </Tarjeta>
      ) : visibles.length === 0 ? (
        <p className="text-[0.82rem] text-[var(--text-muted)]">{busca.trim() ? `Ningún riesgo coincide con «${busca}».` : "Ningún riesgo abierto en ese filtro."}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border)", background: "var(--bg-surface)" }}>
          <table className="w-full min-w-[860px] border-collapse text-[0.82rem]">
            <thead style={{ background: "var(--bg-base)" }}>
              <tr className="border-b" style={{ borderColor: "var(--border)" }}>
                <th className={TH}>#</th>
                <th className={TH}>Riesgo</th>
                <th className={TH}>Criticidad</th>
                <th className={TH}>Estrategia</th>
                <th className={TH}>Responsable</th>
                <th className={TH}>Mitigación</th>
                <th className={TH}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((r) => {
                const vencida = mitigacionVencida(r, hoy);
                const cerrado = r.estado === "Mitigado" || r.estado === "Cerrado";
                const sinPlan = faltaPlan(r);
                return (
                  <tr key={r.id} tabIndex={0} onClick={() => setAbierto(r.id)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setAbierto(r.id); } }}
                    aria-label={`${codigoRiesgo(r.numero)} ${r.nombre}: ${puedoEditar ? "editar" : "ver"}`}
                    className="cursor-pointer border-b outline-none transition-colors last:border-b-0 hover:bg-[var(--bg-accent-soft)] focus-visible:bg-[var(--bg-accent-soft)]"
                    style={{ borderColor: "var(--border)", opacity: cerrado ? 0.65 : 1 }}>
                    <td className={`${TD} whitespace-nowrap font-mono text-[0.76rem] text-[var(--text-muted)]`}>{codigoRiesgo(r.numero)}</td>
                    <td className={`${TD} max-w-[340px]`}>
                      <div className="font-semibold text-[var(--text-primary)]">{r.nombre}</div>
                      {r.descripcion && <div className="mt-0.5 line-clamp-2 text-[0.76rem] text-[var(--text-muted)]">{r.descripcion}</div>}
                    </td>
                    <td className={TD}>
                      <CriticidadPill r={r} />
                      {sinPlan && <div className="mt-1 text-[0.7rem] font-semibold" style={{ color: "var(--warn)" }} title="Criticidad Alta: plan obligatorio y escalar al sponsor">⚠ Falta el plan</div>}
                    </td>
                    <td className={`${TD} text-[var(--text-secondary)]`}>{r.estrategia ?? <span className="text-[var(--text-muted)]">—</span>}</td>
                    <td className={`${TD} text-[var(--text-secondary)]`}>
                      {r.responsablePersonaId ? nombreDe(r.responsablePersonaId) ?? "—" : <span className="text-[var(--text-muted)]">Sin asignar</span>}
                    </td>
                    <td className={`${TD} whitespace-nowrap text-[0.78rem]`}>
                      {r.fechaPlan || r.fechaReal ? (
                        <div className="flex flex-col gap-0.5">
                          {r.fechaPlan && (
                            <span style={{ color: vencida ? "var(--bad)" : "var(--text-secondary)" }} title={vencida ? "Vencida: pasó la fecha planificada y no hay fecha real. Avisar al responsable y al PM." : "Fecha planificada"}>
                              Plan: {fechaCorta(r.fechaPlan)}{vencida ? " ⚠" : ""}
                            </span>
                          )}
                          {r.fechaReal && <span className="text-[var(--text-muted)]" title="Fecha real">Real: {fechaCorta(r.fechaReal)}</span>}
                        </div>
                      ) : <span className="text-[var(--text-muted)]">—</span>}
                    </td>
                    <td className={TD}>
                      <EstadoRiesgoPill estado={r.estado} />
                      {r.estado === "Materializado" && <div className="mt-1 text-[0.7rem] text-[var(--text-muted)]">Se gestiona como incidente</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {riesgos.length > 0 && (
        <p className="text-[0.72rem] text-[var(--text-muted)]">
          Los abiertos van primero, del más crítico al menos crítico; luego los materializados y al final los mitigados y cerrados.
          {" "}{puedoEditar ? "Haz clic en un riesgo para editarlo." : "Haz clic en un riesgo para ver su detalle."}
        </p>
      )}

      {abierto && (abierto === "nuevo" || elegido) && (
        <RiesgoModal
          key={abierto} riesgo={elegido} personas={personas} puedoEditar={puedoEditar}
          onCerrar={() => setAbierto(null)} onGuardar={guardar} onBorrar={borrar}
        />
      )}
    </div>
  );
}
