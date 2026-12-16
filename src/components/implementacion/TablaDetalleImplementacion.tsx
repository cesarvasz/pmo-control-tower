"use client";

// Detalle de Implementación: una fila por registro de la hoja. Ordenable por
// cualquier columna y paginada. Recibe las filas ya filtradas por mes.
//
// Semáforo: cuando hay metas, el CM1 de la meta de cada cliente (igual en todos los
// meses) es lo que CADA file debe dejar de Profit. Verde = el file lo alcanza, rojo = se
// queda corto, «—» = su cliente no tiene meta. Arriba de la tabla va un resumen (# cumplen,
// # no cumplen) y un filtro. El resumen cuenta todas las filas que recibe; el filtro solo
// recorta la tabla.

import { useMemo, useState } from "react";
import {
  clienteReal, evaluarFile, fmtFechaCorta, fmtImporte, grupoDeCliente, pasaFiltroSemaforo, resumenSemaforo,
  type EvaluacionFile, type FiltroSemaforo, type IndiceMetas,
} from "@/lib/implementaciones";
import type { ImplementacionRow } from "@/types";

type Campo = "File" | "fecha_facturacion" | "Cliente" | "Usuario" | "Proceso" | "Servicio" | "Factura" | "TC" | "Profit" | "Semaforo";
type Dir = "asc" | "desc";
const TAMANOS = [25, 50, 100, 250] as const;

const FILTROS: [FiltroSemaforo, string][] = [["todos", "Todos"], ["cumplen", "Cumplen"], ["no-cumplen", "No cumplen"]];

/** Al ordenar por semáforo, de mayor a menor salen primero los rojos. */
const RANGO_SEMAFORO = { "no-cumple": 2, "cumple": 1, "sin-meta": 0 } as const;

interface Fila { r: ImplementacionRow; e: EvaluacionFile }

function Th({ children, campo, actual, alternar, align = "left", title }: {
  children: React.ReactNode; campo: Campo; actual: { campo: Campo; dir: Dir };
  alternar: (c: Campo) => void; align?: "left" | "right" | "center"; title?: string;
}) {
  const activo = actual.campo === campo;
  return (
    <th onClick={() => alternar(campo)} className="cursor-pointer select-none" title={title}
      style={{ textAlign: align, color: activo ? "var(--accent-light)" : undefined }}>
      {children}
      {activo && <span className="ml-1">{actual.dir === "asc" ? "▲" : "▼"}</span>}
    </th>
  );
}

function Punto({ color }: { color: string }) {
  return <span aria-hidden className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />;
}

/** Explicación de un semáforo, para el tooltip y el lector de pantalla. */
function explicar(r: ImplementacionRow, e: EvaluacionFile): string {
  // El cumplimiento de un cliente de un grupo es el del grupo.
  const grupo = grupoDeCliente(clienteReal(r));
  const deQuien = grupo ? ` (cumplimiento de ${grupo})` : "";
  if (e.estado === "cumple") return `Cumple: Profit ${fmtImporte(r.Profit)} ≥ CM1 ${fmtImporte(e.cm1)} por file${deQuien}`;
  if (e.estado === "no-cumple") return `No cumple: Profit ${fmtImporte(r.Profit)} < CM1 ${fmtImporte(e.cm1)} por file${deQuien}`;
  if (r.Profit == null) return "Sin Profit en la hoja";
  return grupo ? `Su grupo (${grupo}) no tiene cumplimiento de CM1` : "Su cliente no tiene cumplimiento de CM1";
}

export default function TablaDetalleImplementacion({ rows, metas }: { rows: ImplementacionRow[]; metas: IndiceMetas }) {
  const [orden, setOrden] = useState<{ campo: Campo; dir: Dir }>({ campo: "fecha_facturacion", dir: "desc" });
  const [pagina, setPagina] = useState(1);
  const [tamano, setTamano] = useState<number>(25);
  const [filtro, setFiltro] = useState<FiltroSemaforo>("todos");
  const [busqueda, setBusqueda] = useState("");

  const filas = useMemo<Fila[]>(() => rows.map((r) => ({ r, e: evaluarFile(r, metas) })), [rows, metas]);
  const resumen = useMemo(() => resumenSemaforo(filas.map((f) => f.e.estado)), [filas]);
  // Sin ninguna meta aplicable no hay nada que juzgar: ni columna, ni resumen, ni filtro.
  const hayMetas = filas.some((f) => f.e.cm1 != null);
  const filtroActivo: FiltroSemaforo = hayMetas ? filtro : "todos";

  const alternar = (c: Campo) => {
    setPagina(1);
    setOrden((o) => (o.campo === c ? { campo: c, dir: o.dir === "asc" ? "desc" : "asc" } : { campo: c, dir: "desc" }));
  };
  const elegirFiltro = (f: FiltroSemaforo) => { setFiltro(f); setPagina(1); };

  const texto = busqueda.trim().toLowerCase();
  const ordenadas = useMemo(() => {
    const num = (v: number | null) => (v == null ? -Infinity : v);
    return filas
      .filter((f) => pasaFiltroSemaforo(f.e.estado, filtroActivo))
      .filter((f) => !texto || f.r.File.toLowerCase().includes(texto))
      .sort((a, b) => {
        const c = orden.campo;
        let v: number;
        if (c === "Factura" || c === "TC" || c === "Profit") {
          const x = num(a.r[c] ?? null), y = num(b.r[c] ?? null);
          v = x === y ? 0 : x < y ? -1 : 1;
        } else if (c === "Semaforo") {
          v = RANGO_SEMAFORO[a.e.estado] - RANGO_SEMAFORO[b.e.estado];
        } else {
          v = (a.r[c] ?? "").localeCompare(b.r[c] ?? "", "es");
        }
        return orden.dir === "asc" ? v : -v;
      });
  }, [filas, filtroActivo, orden, texto]);

  const totalPaginas = Math.max(1, Math.ceil(ordenadas.length / tamano));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = ordenadas.slice((paginaActual - 1) * tamano, paginaActual * tamano);

  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center gap-x-5 gap-y-2.5">
        <input type="search" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
          placeholder="Buscar File…" aria-label="Filtrar por File"
          className="w-48 rounded-lg border px-3 py-1.5 text-[1rem] outline-none"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" }} />
        {hayMetas && (
          <>
            <div role="group" aria-label="Filtrar por cumplimiento del CM1" className="barra-pestanas inline-flex rounded-lg border p-0.5"
              style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
              {FILTROS.map(([v, label]) => (
                <button key={v} type="button" onClick={() => elegirFiltro(v)} aria-pressed={filtroActivo === v}
                  className="rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors"
                  style={filtroActivo === v ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-secondary)" }}>
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.95rem] text-[var(--text-secondary)]"
              title="Un file cumple si su Profit es igual o mayor al CM1 del cumplimiento de su cliente">
              <span className="flex items-center gap-1.5">
                <Punto color="var(--ok)" />
                <strong className="tabular-nums text-[var(--text-primary)]">{resumen.cumplen.toLocaleString("es-GT")}</strong> cumplen
              </span>
              <span className="flex items-center gap-1.5">
                <Punto color="var(--bad)" />
                <strong className="tabular-nums text-[var(--text-primary)]">{resumen.noCumplen.toLocaleString("es-GT")}</strong> no cumplen
              </span>
              {resumen.sinMeta > 0 && (
                <span className="text-[var(--text-muted)]">{resumen.sinMeta.toLocaleString("es-GT")} sin cumplimiento</span>
              )}
            </div>
          </>
        )}

        <label className="ml-auto flex items-center gap-1.5 text-[0.95rem] text-[var(--text-muted)]">
          Filas por página
          <select value={tamano} onChange={(e) => { setTamano(Number(e.target.value)); setPagina(1); }}
            className="rounded-lg border px-2 py-1 text-[1rem] outline-none"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border)", color: "var(--text-primary)" }}>
            {TAMANOS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      </div>

      {ordenadas.length === 0 ? (
        <div className="rounded-xl border py-10 text-center text-[1.05rem] text-[var(--text-muted)]"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
          Sin registros para los filtros seleccionados.
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="pmo">
              <thead>
                <tr>
                  <Th campo="File" actual={orden} alternar={alternar}>File</Th>
                  <Th campo="fecha_facturacion" actual={orden} alternar={alternar} align="center">Fecha de facturación</Th>
                  <Th campo="Cliente" actual={orden} alternar={alternar}>Cliente</Th>
                  <Th campo="Usuario" actual={orden} alternar={alternar}>Usuario</Th>
                  <Th campo="Proceso" actual={orden} alternar={alternar}>Proceso</Th>
                  <Th campo="Servicio" actual={orden} alternar={alternar}>Servicio</Th>
                  <Th campo="Factura" actual={orden} alternar={alternar} align="right">Facturado</Th>
                  <Th campo="TC" actual={orden} alternar={alternar} align="right">TC</Th>
                  <Th campo="Profit" actual={orden} alternar={alternar} align="right">Profit</Th>
                  {hayMetas && (
                    <Th campo="Semaforo" actual={orden} alternar={alternar} align="center"
                      title="Profit del file contra el CM1 del cumplimiento de su cliente">
                      Cumplimiento CM1
                    </Th>
                  )}
                </tr>
              </thead>
              <tbody>
                {visibles.map(({ r, e }, i) => (
                  <tr key={`${r.File}-${i}`}>
                    <td className="ini-id">{r.File}</td>
                    <td className="whitespace-nowrap tabular-nums text-center text-[var(--text-secondary)]">{fmtFechaCorta(r.fecha_facturacion)}</td>
                    <td className="max-w-[240px] truncate text-[var(--text-secondary)]" title={r.Cliente}>{r.Cliente}</td>
                    <td className="max-w-[180px] truncate text-[var(--text-secondary)]" title={r.Usuario}>{r.Usuario}</td>
                    <td className="max-w-[180px] truncate text-[var(--text-secondary)]" title={r.Proceso}>{r.Proceso || "—"}</td>
                    <td className="min-w-[200px] whitespace-pre-line text-[var(--text-secondary)]">{r.Servicio || "—"}</td>
                    <td className="whitespace-nowrap tabular-nums text-right">{fmtImporte(r.Factura ?? null)}</td>
                    <td className="whitespace-nowrap tabular-nums text-right">{r.TC == null ? "—" : r.TC.toLocaleString("es-GT", { maximumFractionDigits: 4 })}</td>
                    <td className="whitespace-nowrap tabular-nums text-right font-semibold"
                      style={{ color: r.Profit != null && r.Profit < 0 ? "var(--bad)" : undefined }}>
                      {fmtImporte(r.Profit)}
                    </td>
                    {hayMetas && (
                      <td className="text-center" title={explicar(r, e)}>
                        {e.estado === "sin-meta" ? (
                          <span className="text-[var(--text-disabled)]">—</span>
                        ) : (
                          <span role="img" aria-label={explicar(r, e)} className="inline-block h-3.5 w-3.5 rounded-full align-middle"
                            style={{ background: e.estado === "cumple" ? "var(--ok)" : "var(--bad)" }} />
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.95rem] text-[var(--text-muted)]">
            <span>
              {(paginaActual - 1) * tamano + 1}–{Math.min(paginaActual * tamano, ordenadas.length)} de {ordenadas.length.toLocaleString("es-GT")}
            </span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPagina((p) => Math.max(1, p - 1))} disabled={paginaActual === 1}
                className="rounded-lg border px-2.5 py-1 font-semibold transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40"
                style={{ borderColor: "var(--border)" }}>← Anterior</button>
              <span>Página {paginaActual} de {totalPaginas}</span>
              <button onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))} disabled={paginaActual === totalPaginas}
                className="rounded-lg border px-2.5 py-1 font-semibold transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40"
                style={{ borderColor: "var(--border)" }}>Siguiente →</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
