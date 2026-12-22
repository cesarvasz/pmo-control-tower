"use client";

// /encuestas → «Por enviar»: los entregables de proyecto y los PML que llevan encuesta NPS del PM, con el mismo botón
// que tenían /proyectos y /req (abre SurveySendModal: agregar destinatarios, copiar enlaces, ver respuestas).
// Qué lleva encuesta lo decide lib/encuestasPorEnviar.ts. Los proyectos archivados de la lista de /tableros no salen (se
// pide la lista de tableros; si no se puede, salen todos). Los que están en On Hold ya no vienen en `data`.

import { useMemo, useState } from "react";
import type { DashboardData } from "@/types";
import type { SurveyDoc } from "@/lib/survey";
import { entregablesParaEncuesta, pmlParaEncuesta, type PorEncuestar, type TipoEncuesta } from "@/lib/encuestasPorEnviar";
import SurveySendModal from "@/components/SurveySendModal";
import { EmptyRow, Loader, SectionHeader, StatCard } from "@/components/ui";
import { useCarga } from "@/features/tableros/ui/comun";
import { estaArchivado } from "@/features/tableros/dominio/lista-tableros";
import type { TableroResumen } from "@/features/tableros/datos/tableros";
import { idBoardDeTablero } from "@/lib/reporteProyecto";

const TIPO_LABEL: Record<TipoEncuesta, string> = {
  entregable: "Entregable", hito: "Hito", "paso-nps": "Encuesta para NPS", pml: "PML",
};

type FiltroTipo = "todos" | "proyectos" | "pml";
type FiltroEstado = "todos" | "sin-enviar" | "pendientes" | "completas";

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function EncuestasPorEnviar({ data, surveys, pmFilter, isAdmin, onSurveysChange, onResult }: {
  data: DashboardData;
  surveys: SurveyDoc[];
  /** Filtro de PM de la página ("" = todos). */
  pmFilter: string;
  isAdmin: boolean;
  /** Reemplaza las encuestas de un `reqId` (lo que devuelve el modal al agregar o cancelar). */
  onSurveysChange: (reqId: string, list: SurveyDoc[]) => void;
  onResult: (token: string) => void;
}) {
  const [tipo, setTipo] = useState<FiltroTipo>("todos");
  const [estado, setEstado] = useState<FiltroEstado>("todos");
  const [buscar, setBuscar] = useState("");
  const [abierto, setAbierto] = useState<PorEncuestar | null>(null);

  const porReq = useMemo(() => {
    const m = new Map<string, SurveyDoc[]>();
    for (const s of surveys) {
      const l = m.get(s.reqId);
      if (l) l.push(s); else m.set(s.reqId, [s]);
    }
    return m;
  }, [surveys]);

  const tableros = useCarga<{ tableros: TableroResumen[] }>("/api/tableros/tableros");
  const archivados = useMemo(
    () => new Set((tableros.data?.tableros ?? []).filter(estaArchivado).map(idBoardDeTablero)),
    [tableros.data],
  );
  const todos = useMemo(
    () => [...entregablesParaEncuesta(data.proj, archivados), ...pmlParaEncuesta(data.req)],
    [data.proj, data.req, archivados],
  );

  const resumen = (r: PorEncuestar) => {
    const list = porReq.get(r.id) ?? [];
    const total = list.length;
    const answered = list.filter((x) => x.answered && !x.invalidated).length;
    const invalid = list.filter((x) => x.invalidated).length;
    return { total, answered, pending: total - answered - invalid };
  };

  // Solo lo terminado: entregables en Done y PML cerrados (ver lib/encuestasPorEnviar.ts).
  const delPm = pmFilter ? todos.filter((r) => r.pm === pmFilter) : todos;
  const q = sinTildes(buscar.trim());
  const filas = delPm.filter((r) => {
    if (tipo === "proyectos" && r.tipo === "pml") return false;
    if (tipo === "pml" && r.tipo !== "pml") return false;
    const { total, pending } = resumen(r);
    if (estado === "sin-enviar" && total > 0) return false;
    if (estado === "pendientes" && pending === 0) return false;
    if (estado === "completas" && (total === 0 || pending > 0)) return false;
    if (q && !sinTildes(`${r.codigo} ${r.nombre} ${r.origen}`).includes(q)) return false;
    return true;
  });

  const nSinEnviar = delPm.filter((r) => resumen(r).total === 0).length;
  const nPendientes = delPm.filter((r) => resumen(r).pending > 0).length;
  const nCompletas = delPm.filter((r) => { const x = resumen(r); return x.total > 0 && x.pending === 0; }).length;
  const alternar = (e: FiltroEstado) => setEstado((v) => (v === e ? "todos" : e));

  const celda = (r: PorEncuestar) => {
    const { total, answered, pending } = resumen(r);
    const color = total === 0 ? "var(--accent)" : pending > 0 ? "var(--warn)" : "var(--ok)";
    return (
      <button
        onClick={() => setAbierto(r)}
        className="rounded-md border px-2 py-1 text-[0.68rem] font-semibold whitespace-nowrap transition-colors hover:bg-[var(--bg-hover)]"
        style={{ borderColor: color, color }}
        title={total === 0 ? "Agregar destinatarios y enviar enlaces" : `${total} enviada${total !== 1 ? "s" : ""} · ${answered} contestada${answered !== 1 ? "s" : ""} (clic para gestionar)`}
      >
        {total > 0 ? `👥 ${answered}/${total}` : "✉ Enviar"}
      </button>
    );
  };

  const select = "rounded-lg border px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";

  if (tableros.cargando) return <Loader />;

  return (
    <div>
      <div className="mb-6 grid grid-cols-3 gap-4 sm:max-w-xl">
        <StatCard value={nSinEnviar} label="Sin enviar" color="var(--accent)" borderColor="var(--accent)" active={estado === "sin-enviar"} onClick={() => alternar("sin-enviar")} />
        <StatCard value={nPendientes} label="Con pendientes" color="var(--warn)" borderColor="var(--warn)" active={estado === "pendientes"} onClick={() => alternar("pendientes")} />
        <StatCard value={nCompletas} label="Completas" color="var(--ok)" borderColor="var(--ok)" active={estado === "completas"} onClick={() => alternar("completas")} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select value={tipo} onChange={(e) => setTipo(e.target.value as FiltroTipo)} className={select} style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
          <option value="todos">Proyectos y PML</option>
          <option value="proyectos">Solo entregables de proyecto</option>
          <option value="pml">Solo PML</option>
        </select>
        <input
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          placeholder="Buscar ID, nombre o proyecto…"
          className={`${select} min-w-[16rem]`}
          style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}
        />
      </div>

      <SectionHeader title="Encuestas por enviar" badge={`${filas.length} items`} />
      {filas.length === 0 ? (
        <EmptyRow />
      ) : (
        <div className="table-wrap">
          <table className="pmo">
            <thead>
              <tr><th>ID</th><th>Name</th><th>Proyecto</th><th>Tipo</th><th>PM</th><th>Encuesta</th></tr>
            </thead>
            <tbody>
              {filas.map((r) => (
                <tr key={`${r.tipo}:${r.id}`}>
                  <td className="ini-id">{r.codigo}</td>
                  <td className="ini-name">{r.nombre}</td>
                  <td style={{ fontSize: ".78rem", color: "var(--text-secondary)" }}>{r.origen}</td>
                  <td style={{ fontSize: ".78rem", color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                    {TIPO_LABEL[r.tipo]}
                  </td>
                  <td className="pm-name">{r.pm || "—"}</td>
                  <td>{celda(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {abierto && (
        <SurveySendModal
          titulo={abierto.tipo === "pml" ? "Encuestas del PML" : "Encuestas del entregable"}
          target={{ reqId: abierto.id, reqCode: abierto.codigo, reqName: abierto.nombre, pm: abierto.pm }}
          existing={porReq.get(abierto.id) ?? []}
          directorio={data.directorio}
          isAdmin={isAdmin}
          onClose={() => setAbierto(null)}
          onChange={(list) => onSurveysChange(abierto.id, list)}
          onResult={(token) => { setAbierto(null); onResult(token); }}
        />
      )}
    </div>
  );
}
