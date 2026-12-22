"use client";

// CPM de un proyecto en /prioridades, con el diseño del tablero de la reunión de los lunes (tablero.module.css):
// las fases VALOR y los entregables del MISMO cronograma del Status Card (lib/statusReportData.ts → phases), solo
// fases (nivel 0) y entregables (nivel 1). Los estados del Status Card se traducen a las etiquetas del tablero:
// Completada · Atrasada · En curso · A futuro · Sin fecha («Pendiente» —algo de la fase arrancó pero no es lo que la
// bloquea— cuenta como En curso). El texto original del Status Card queda en el tooltip de la barra.

import { EnlaceStatusCard } from "@/components/StatusCardDesdeUrl";
import type { StatusBand, StatusPhase, StatusPhaseStatus } from "@/lib/statusReportData";
import s from "./tablero.module.css";

type EstadoCpm = "completada" | "atrasada" | "encurso" | "afuturo" | "sinfecha";

const ETQ: Record<EstadoCpm, string> = {
  completada: "Completada", atrasada: "Atrasada", encurso: "En curso", afuturo: "A futuro", sinfecha: "Sin fecha",
};
const CLASE_ETQ: Record<EstadoCpm, string> = {
  completada: s.etqCompletada, atrasada: s.etqAtrasada, encurso: s.etqEncurso, afuturo: s.etqAfuturo, sinfecha: s.etqSinfecha,
};
const CLASE_BARRA: Record<EstadoCpm, string> = {
  completada: s.bCompletada, atrasada: s.bAtrasada, encurso: s.bEncurso, afuturo: s.bAfuturo, sinfecha: "",
};
const DE_STATUS: Record<StatusPhaseStatus, EstadoCpm> = {
  done: "completada", late: "atrasada", current: "encurso", pending_progress: "encurso", pending: "afuturo", future: "afuturo",
};
/** Color del cuadrito de cada fase VALOR (los del tablero de la PMO). */
const COLOR_FASE: Record<StatusBand, string> = { V: "#0B8A3E", A: "#F5A800", L: "#C62828", O: "#7A8480", R: "#7A8480" };

const MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const DIA = 86_400_000;
const aFecha = (t?: string) => {
  if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const [y, m, d] = t.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const ddmmaa = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

export default function CpmGantt({ phases, hoy, boardId }: { phases: StatusPhase[]; hoy: string; boardId?: string }) {
  const filas = phases.filter((p) => p.indent < 2);
  if (!filas.length) return <p className={s.vacio}>Sin cronograma cargado.</p>;

  const tHoy = aFecha(hoy) ?? new Date(new Date().setHours(0, 0, 0, 0));
  const fechas = filas.flatMap((f) => [aFecha(f.start), aFecha(f.due), aFecha(f.milestone)])
    .filter((d): d is Date => d !== null).concat([tHoy]).map((d) => d.getTime());
  const ini = new Date(Math.min(...fechas)); ini.setDate(1);
  const fin = new Date(Math.max(...fechas)); fin.setMonth(fin.getMonth() + 1, 1);
  const total = fin.getTime() - ini.getTime();
  const pos = (d: Date | number) => `${(((+d) - ini.getTime()) / total * 100).toFixed(2)}%`;

  const meses: Date[] = [];
  for (const d = new Date(ini); d < fin; d.setMonth(d.getMonth() + 1)) meses.push(new Date(d));
  const paso = Math.ceil(meses.length / 8);

  const lineas = (cab: boolean) => (
    <>
      {meses.map((m, k) => (
        <span key={m.getTime()} className={s.mes} style={{ left: pos(m) }}>
          {cab && k % paso === 0 && (m.getTime() - ini.getTime()) / total < 0.9 ? `${MES[m.getMonth()]} ${String(m.getFullYear()).slice(2)}` : ""}
        </span>
      ))}
      <span className={s.hoy} style={{ left: pos(tHoy) }} />
    </>
  );

  return (
    <div className={s.cpm}>
      <div className={`${s.fila} ${s.cab}`}><div /><div /><div className={s.pista}>{lineas(true)}</div></div>
      {filas.map((f, n) => {
        const ent = f.indent === 1;
        const i = aFecha(f.start ?? f.milestone);
        const t = aFecha(f.due ?? f.milestone);
        const e: EstadoCpm = i && t ? DE_STATUS[f.status] : "sinfecha";
        const avance = Math.round(Math.min(1, Math.max(0, f.progress ?? (f.status === "done" ? 1 : 0))) * 100);
        return (
          <div key={`${f.name}-${n}`} className={`${s.fila} ${ent ? s.ent : ""}`}>
            <div className={s.nom} title={f.name}>
              {!ent && <span className={s.dot} style={{ background: (f.band && COLOR_FASE[f.band]) || "#7A8480" }} />}
              <span className={s.nomTexto}>{f.name}</span>
            </div>
            <span className={`${s.etq} ${CLASE_ETQ[e]}`}>{ETQ[e]}</span>
            <div className={s.pista}>
              {lineas(false)}
              {i && t && (
                <span
                  className={`${s.barra} ${CLASE_BARRA[e]}`}
                  style={{ left: pos(i), width: `calc(${pos(t.getTime() + DIA)} - ${pos(i)})` }}
                  title={`${f.name}: ${ddmmaa(i)} a ${ddmmaa(t)} · ${f.state} · avance ${avance}%`}
                >
                  <span style={{ width: `${avance}%` }} />
                </span>
              )}
            </div>
          </div>
        );
      })}
      <div className={s.ley}>
        <span>Barra oscura = avance real · clara = pendiente</span>
        <span>Línea negra = hoy</span>
        {boardId && <EnlaceStatusCard boardId={boardId}>Ver Status Card →</EnlaceStatusCard>}
      </div>
    </div>
  );
}
