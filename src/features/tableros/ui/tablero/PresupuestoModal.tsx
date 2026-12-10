"use client";

// PMIS · Presupuesto y costo real de un proyecto (botón «Presupuesto» del tablero). Tres partes:
//   1. Resumen: presupuesto aprobado, costo real (RH + directos validados), restante y % consumido con alerta al 80 / 90 / 100 %.
//   2. Presupuesto: partidas por categoría y fase. Se edita un BORRADOR; el PMO lo aprueba y pasa a ser el vigente.
//   3. Costos directos: lo que NO son horas (licencias, servicios…). El PM los registra y el PMO los valida. Las horas de personas
//      salen solas de «horas × costo por hora» del tablero (columna Costo), nunca se capturan aquí.

import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import { Loader } from "@/components/ui";
import {
  FASES_PRESUPUESTO, type CostoReal, type PanelPresupuesto, type Partida,
} from "../../dominio/presupuesto";
import { Boton, enviar, estiloControl, Nota, useCarga } from "../comun";

const dinero = (n: number) => n.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mensaje = (e: unknown) => (e instanceof Error ? e.message : "Error");
const NOMBRE_FASE: Record<string, string> = { V: "V · Valuación", A: "A · Aprobación", L: "L · Launch", O: "O · Operación", R: "R · Resultado" };

interface FilaEdicion { categoria: string; fase: string; horas: string; monto: string }
const aFilas = (p: Partida[] | undefined): FilaEdicion[] => (p ?? []).map((x) => ({ categoria: x.categoria, fase: x.fase ?? "", horas: x.horas === null ? "" : String(x.horas), monto: String(x.monto) }));

function Cifra({ titulo, valor, detalle, tono }: { titulo: string; valor: string; detalle?: string; tono?: "ok" | "warn" | "bad" }) {
  const color = tono === "bad" ? "var(--bad)" : tono === "warn" ? "var(--warn)" : tono === "ok" ? "var(--ok)" : "var(--text-primary)";
  return (
    <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
      <div className="text-[0.68rem] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{titulo}</div>
      <div className="text-[1.05rem] font-semibold" style={{ color }}>{valor}</div>
      {detalle && <div className="text-[0.72rem] text-[var(--text-muted)]">{detalle}</div>}
    </div>
  );
}

export function PresupuestoModal({ url, puedeAprobar, onCerrar }: { url: string; puedeAprobar: boolean; onCerrar(): void }) {
  const { data, error, setData } = useCarga<PanelPresupuesto>(url);
  const [fallo, setFallo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Lo que el usuario está editando (null = nada sin guardar): el editor arranca del borrador o, si no hay, de una copia del vigente.
  const [editadas, setEditadas] = useState<FilaEdicion[] | null>(null);
  const filas = editadas ?? aFilas((data?.borrador ?? data?.vigente)?.partidas);
  const sucio = editadas !== null;

  const categorias = data?.categorias ?? [];
  const esRh = (clave: string) => categorias.find((c) => c.clave === clave)?.esRh ?? false;
  const etiquetaCat = (clave: string) => categorias.find((c) => c.clave === clave)?.etiqueta ?? clave;
  const totalFilas = useMemo(() => filas.reduce((a, f) => a + (Number(f.monto.replace(",", ".")) || 0), 0), [filas]);

  async function accion(body: Record<string, unknown>, despues?: () => void) {
    setOcupado(true);
    setFallo(null);
    try {
      setData(await enviar<PanelPresupuesto>(url, "POST", body));
      setEditadas(null);
      despues?.();
    } catch (e) {
      setFallo(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }

  const cambiar = (i: number, parte: Partial<FilaEdicion>) => setEditadas(filas.map((f, j) => (j === i ? { ...f, ...parte } : f)));

  // ── Costo directo nuevo ──
  const [nuevo, setNuevo] = useState({ categoria: "", fecha: new Date().toISOString().slice(0, 10), monto: "", proveedor: "", documento: "", nota: "" });
  const catsDirectas = categorias.filter((c) => !c.esRh);
  const catNuevo = nuevo.categoria || catsDirectas[0]?.clave || "";

  const r = data?.resumen;
  const tonoAlerta = r?.alerta === 100 ? "bad" : r?.alerta ? "warn" : "ok";
  const pendientes = data?.costos.filter((c) => c.estado === "registrado") ?? [];

  return (
    <Modal open onClose={onCerrar} width={860} label="Presupuesto del proyecto">
      <div className="flex max-h-[85vh] flex-col gap-4 overflow-y-auto p-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Presupuesto y costo real</h2>
        {(fallo || error) && <Nota tono="mal">{fallo ?? error}</Nota>}
        {!data || !r ? (error ? null : <Loader />) : (
          <>
            {/* 1 · Resumen */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Cifra titulo="Presupuesto aprobado" valor={r.bac === null ? "Sin aprobar" : `$${dinero(r.bac)}`} detalle={data.vigente ? `Versión ${data.vigente.version}` : undefined} />
              <Cifra titulo="Costo real" valor={`$${dinero(r.real)}`} detalle={`RH terminado ${dinero(r.rh)} · Directos ${dinero(r.directos)}`} />
              <Cifra titulo="Proyectado" valor={`${dinero(r.proyectado)}`} detalle="Con lo que falta por terminar" tono={r.bac !== null && r.proyectado > r.bac ? "bad" : undefined} />
              <Cifra titulo="Restante" valor={r.restante === null ? "—" : `$${dinero(r.restante)}`} tono={r.restante !== null && r.restante < 0 ? "bad" : undefined} />
              <Cifra
                titulo="Consumido" valor={r.consumidoPct === null ? "—" : `${r.consumidoPct}%`} tono={r.consumidoPct === null ? undefined : tonoAlerta}
                detalle={r.alerta ? `Alerta ${r.alerta}%` : undefined}
              />
            </div>
            {r.bac === null && <Nota>Todavía no hay un presupuesto aprobado: arma el borrador abajo y que el PMO lo apruebe.</Nota>}
            {r.porValidar > 0 && <Nota>${dinero(r.porValidar)} en costos directos esperan validación del PMO; no cuentan en el costo real hasta entonces.</Nota>}

            {/* 2 · Presupuesto */}
            <section className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[0.9rem] font-semibold text-[var(--text-primary)]">
                  Presupuesto {data.borrador ? `· borrador v${data.borrador.version}` : data.vigente ? `· vigente v${data.vigente.version}` : ""}
                </h3>
                <span className="text-[0.8rem] text-[var(--text-secondary)]">Total: <strong>${dinero(totalFilas)}</strong></span>
              </div>
              <div className="table-wrap">
                <table className="pmo">
                  <thead><tr><th>Categoría</th><th>Fase</th><th style={{ textAlign: "right" }}>Horas</th><th style={{ textAlign: "right" }}>Monto ($)</th><th /></tr></thead>
                  <tbody>
                    {filas.length === 0 && <tr><td colSpan={5} className="text-[var(--text-muted)]">Sin partidas todavía.</td></tr>}
                    {filas.map((f, i) => (
                      <tr key={i}>
                        <td>
                          <select value={f.categoria} onChange={(e) => cambiar(i, { categoria: e.target.value })} {...estiloControl} className={estiloControl.className}>
                            {categorias.map((c) => <option key={c.clave} value={c.clave}>{c.etiqueta}</option>)}
                          </select>
                        </td>
                        <td>
                          <select value={f.fase} onChange={(e) => cambiar(i, { fase: e.target.value })} {...estiloControl} className={estiloControl.className}>
                            <option value="">Todo el proyecto</option>
                            {FASES_PRESUPUESTO.map((x) => <option key={x} value={x}>{NOMBRE_FASE[x]}</option>)}
                          </select>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {esRh(f.categoria) ? (
                            <input type="number" min={0} step="0.5" value={f.horas} onChange={(e) => cambiar(i, { horas: e.target.value })} aria-label="Horas" {...estiloControl} className={`${estiloControl.className} w-20 text-right`} />
                          ) : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <input type="number" min={0} step="0.01" value={f.monto} onChange={(e) => cambiar(i, { monto: e.target.value })} aria-label="Monto" {...estiloControl} className={`${estiloControl.className} w-28 text-right`} />
                        </td>
                        <td><button type="button" className="text-[var(--text-muted)] hover:text-[var(--bad)]" aria-label="Quitar partida" onClick={() => setEditadas(filas.filter((_, j) => j !== i))}>✕</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <Boton onClick={() => setEditadas([...filas, { categoria: categorias[0]?.clave ?? "", fase: "", horas: "", monto: "" }])}>+ Partida</Boton>
                <Boton primario disabled={ocupado || !sucio} onClick={() => void accion({ op: "guardar_borrador", partidas: filas.map((f) => ({ categoria: f.categoria, fase: f.fase || null, horas: esRh(f.categoria) ? f.horas : null, monto: f.monto })) })}>
                  Guardar borrador
                </Boton>
                {puedeAprobar && data.borrador && (
                  <Boton disabled={ocupado || sucio} title={sucio ? "Guarda el borrador antes de aprobarlo" : "Pasa a ser el presupuesto vigente"} onClick={() => { if (confirm(`¿Aprobar el presupuesto v${data.borrador!.version} por $${dinero(data.borrador!.montoTotal)}? Reemplaza al vigente.`)) void accion({ op: "aprobar", presupuestoId: data.borrador!.id }); }}>
                    Aprobar borrador
                  </Boton>
                )}
              </div>
              {data.borrador && data.vigente && <p className="text-[0.75rem] text-[var(--text-muted)]">El borrador reemplazará a la versión vigente v{data.vigente.version} (${dinero(data.vigente.montoTotal)}) cuando se apruebe.</p>}
              {!data.borrador && data.vigente && <p className="text-[0.75rem] text-[var(--text-muted)]">Mostrando el presupuesto vigente. Cualquier cambio que guardes crea un borrador nuevo; el vigente no se modifica.</p>}
            </section>

            {/* RH real por fase */}
            {Object.keys(data.rhPorFase).length > 0 && (
              <section className="flex flex-col gap-1">
                <h3 className="text-[0.9rem] font-semibold text-[var(--text-primary)]">RH proyectado por fase <span className="text-[0.72rem] font-normal text-[var(--text-muted)]">(columna Costo del tablero)</span></h3>
                <div className="flex flex-wrap gap-2 text-[0.8rem] text-[var(--text-secondary)]">
                  {(Object.entries(data.rhPorFase) as [string, number][]).map(([fase, monto]) => (
                    <span key={fase} className="rounded-lg border px-2 py-1" style={{ borderColor: "var(--border)" }}>{fase === "sin" ? "Sin fase" : NOMBRE_FASE[fase] ?? fase}: <strong>${dinero(monto)}</strong></span>
                  ))}
                </div>
              </section>
            )}

            {/* 3 · Costos directos */}
            <section className="flex flex-col gap-2">
              <h3 className="text-[0.9rem] font-semibold text-[var(--text-primary)]">Costos directos <span className="text-[0.72rem] font-normal text-[var(--text-muted)]">(lo que no son horas de personas)</span></h3>
              <div className="table-wrap">
                <table className="pmo">
                  <thead><tr><th>Fecha</th><th>Categoría</th><th>Proveedor / documento</th><th style={{ textAlign: "right" }}>Monto ($)</th><th>Estado</th><th /></tr></thead>
                  <tbody>
                    {data.costos.length === 0 && <tr><td colSpan={6} className="text-[var(--text-muted)]">Sin costos directos.</td></tr>}
                    {data.costos.map((c: CostoReal) => (
                      <tr key={c.id} style={c.estado === "rechazado" ? { opacity: 0.55 } : undefined}>
                        <td>{c.fecha}</td>
                        <td>{etiquetaCat(c.categoria)}</td>
                        <td title={c.nota ?? undefined}>{[c.proveedor, c.documento].filter(Boolean).join(" · ") || "—"}</td>
                        <td style={{ textAlign: "right" }}>{dinero(c.monto)}</td>
                        <td style={{ color: c.estado === "validado" ? "var(--ok)" : c.estado === "rechazado" ? "var(--bad)" : "var(--warn)" }}>{c.estado === "registrado" ? "Por validar" : c.estado === "validado" ? "Validado" : "Rechazado"}</td>
                        <td className="whitespace-nowrap">
                          {puedeAprobar && c.estado === "registrado" && (
                            <>
                              <button type="button" className="mr-2 text-[var(--ok)] hover:underline" disabled={ocupado} onClick={() => void accion({ op: "validar_costo", costoId: c.id })}>Validar</button>
                              <button type="button" className="text-[var(--bad)] hover:underline" disabled={ocupado} onClick={() => void accion({ op: "rechazar_costo", costoId: c.id })}>Rechazar</button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pendientes.length > 0 && !puedeAprobar && <p className="text-[0.75rem] text-[var(--text-muted)]">Los costos por validar los revisa el PMO.</p>}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                <select value={catNuevo} onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value })} aria-label="Categoría" {...estiloControl} className={estiloControl.className}>
                  {catsDirectas.map((c) => <option key={c.clave} value={c.clave}>{c.etiqueta}</option>)}
                </select>
                <input type="date" value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} aria-label="Fecha" {...estiloControl} className={estiloControl.className} />
                <input type="number" min={0} step="0.01" placeholder="Monto $" value={nuevo.monto} onChange={(e) => setNuevo({ ...nuevo, monto: e.target.value })} aria-label="Monto" {...estiloControl} className={`${estiloControl.className} text-right`} />
                <input placeholder="Proveedor" value={nuevo.proveedor} onChange={(e) => setNuevo({ ...nuevo, proveedor: e.target.value })} aria-label="Proveedor" {...estiloControl} className={estiloControl.className} />
                <input placeholder="Factura / orden" value={nuevo.documento} onChange={(e) => setNuevo({ ...nuevo, documento: e.target.value })} aria-label="Documento" {...estiloControl} className={estiloControl.className} />
                <Boton primario disabled={ocupado || !nuevo.monto} onClick={() => void accion({ op: "registrar_costo", ...nuevo, categoria: catNuevo }, () => setNuevo({ ...nuevo, monto: "", proveedor: "", documento: "", nota: "" }))}>Registrar</Boton>
              </div>
            </section>
          </>
        )}
        <div className="flex justify-end"><Boton onClick={onCerrar}>Cerrar</Boton></div>
      </div>
    </Modal>
  );
}
