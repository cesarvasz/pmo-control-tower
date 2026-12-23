"use client";

// Detalle de los PML: tarjetas, VEM del portafolio y de cada PM, tabla con el VEM de cada PML, cerrados y On Hold.
// Vive en /portafolio → «PML» (antes era la página /req, que mientras exista muestra esto mismo).

import { useCallback, useEffect, useState } from "react";
import { useData } from "@/context/DataContext";
import { useMe } from "@/context/PermissionsContext";
import { hasAction } from "@/lib/permissions";
import { authedFetch, pedirJson } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import { businessDays, fmtDate, fmtMoney, today } from "@/lib/business";
import { HEALTH_CFG, healthStatusFromIndex, vemCfg } from "@/lib/health";
import { REQ_ACTIVE_GRUPOS, REQ_GROUP_COLOR, REQ_PIPELINE } from "@/lib/req";
import { lateExcused, type DelayMap } from "@/lib/delay";
import type { ReqItem } from "@/types";
import type { SurveyDoc } from "@/lib/survey";
import ResponsibleSelect from "@/components/ResponsibleSelect";
import MultiSelect from "@/components/MultiSelect";
import ReqDetailModal from "@/components/ReqDetailModal";
import SurveySendModal from "@/components/SurveySendModal";
import SurveyResultModal from "@/components/SurveyResultModal";
import OnHoldButton, { OnHoldMotivo } from "@/components/OnHoldButton";
import { EmptyRow, ErrorBox, FilterReset, Loader, Pill, SectionHeader, StatCard } from "@/components/ui";

const isActive = (r: ReqItem) => REQ_ACTIVE_GRUPOS.has(r.grupo);

// Resumen "a tiempo" para el badge de la sección. Un atraso cuenta en el
// denominador salvo que se haya excusado (responsable distinto de PM).
const onTimeBadge = (rows: ReqItem[], delays: DelayMap): string => {
  let on = 0, late = 0;
  for (const r of rows) {
    if (r.onTime.verdict === "on-time") on++;
    else if (r.onTime.verdict === "late" && !lateExcused(r.id, delays)) late++;
  }
  const denom = on + late;
  if (!denom) return "";
  return ` · ${on}/${denom} a tiempo`;
};

// Badge de Benefit Type (heredado de la Iniciativa): HardSaving verde, SoftSaving violeta.
function benefitTypeBadge(bt: string) {
  if (!bt) return <span className="text-[var(--text-disabled)]">—</span>;
  const color = bt === "HardSaving" ? "#10b981" : "#8b5cf6";
  return <span className="pill" style={{ fontSize: ".66rem", color, background: color + "22", whiteSpace: "nowrap" }}>{bt}</span>;
}

/** Las encuestas agrupadas por PML (reqId), para los badges de la tabla. */
function porReq(lista: SurveyDoc[]): Map<string, SurveyDoc[]> {
  const byReq = new Map<string, SurveyDoc[]>();
  for (const s of lista) {
    const arr = byReq.get(s.reqId);
    if (arr) arr.push(s); else byReq.set(s.reqId, [s]);
  }
  return byReq;
}

export default function DetallePml({ pmInicial }: { pmInicial?: string }) {
  // `data` ya no trae los PML en On Hold (no cuentan en ninguna métrica); `enPausa` sí los
  // trae, para listarlos aparte y poder reactivarlos.
  const { data, enPausa, loading, error } = useData();
  const [pms, setPms] = useState<string[]>(() => (pmInicial ? [pmInicial] : []));
  const [statuses, setStatuses] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [estado, setEstado] = useState("");
  const [selected, setSelected] = useState<ReqItem | null>(null);

  // Encuestas por REQ (mapa reqId → lista de encuestas; una por destinatario).
  const [surveys, setSurveys] = useState<Map<string, SurveyDoc[]>>(new Map());
  const [sendTarget, setSendTarget] = useState<ReqItem | null>(null);
  const [resultToken, setResultToken] = useState<string | null>(null);

  const { me } = useMe();
  const isAdmin = hasAction(me?.permissions, "manage_roles");
  const puedeOnHold = hasAction(me?.permissions, "edit_on_hold");
  const delays: DelayMap = data?.delayAttributions ?? {};

  const loadSurveys = useCallback(async () => {
    try {
      const res = await authedFetch("/api/surveys");
      if (!res.ok) return;
      setSurveys(porReq((await res.json()) as SurveyDoc[]));
    } catch { /* silencioso: los badges simplemente no aparecen */ }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial de encuestas (sistema externo)
  useEffect(() => { loadSurveys(); }, [loadSurveys]);
  // En vivo: las encuestas que otro envía o contestan se reflejan en los badges sin recargar.
  useRecargaEnVivo<SurveyDoc[]>({
    url: "/api/surveys",
    cargar: () => pedirJson<SurveyDoc[]>("/api/surveys", "silenciosa"),
    aplicar: (lista) => setSurveys(porReq(lista)),
  });

  const reqData = data?.req ?? [];

  const getFiltered = (p: string[], s: string[], g: string[], est: string) =>
    reqData.filter((r) => {
      if (r.estado === "CERRADO") return false;
      if (r.estado === "EN_ESPERA") return false;
      if (p.length && !p.includes(r.pm)) return false;
      if (s.length && !s.includes(r.status)) return false;
      if (g.length && !g.includes(r.grupo)) return false;
      if (est && r.estado !== est) return false;
      return true;
    });

  const filtered = getFiltered(pms, statuses, groups, estado);

  // REQ cerrados (grupo "REQ Cerrados" → estado CERRADO): tabla aparte al fondo.
  // Respeta los filtros generales de PM y Status; ignora Fase/estado (que aplican al pipeline activo).
  const closed = reqData.filter(
    (r) =>
      r.estado === "CERRADO" &&
      (!pms.length || pms.includes(r.pm)) &&
      (!statuses.length || statuses.includes(r.status)),
  );

  // PML en On Hold: respetan el filtro de PM; el resto de filtros aplica al pipeline activo.
  const enOnHold = enPausa.pml.filter((r) => !pms.length || pms.includes(r.pm));

  if (loading && !data) return <Loader />;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;

  // ── Cards ──
  const base = getFiltered(pms, statuses, groups, "");
  const c = { ATRASADO: 0, "PARA HOY": 0, "EN TIEMPO": 0 } as Record<string, number>;
  base.forEach((r) => { if (c[r.estado] !== undefined) c[r.estado]++; });
  const enEspera = reqData.filter((r) => r.estado === "EN_ESPERA").length;
  const totalCost = filtered.reduce((s, r) => s + r.costRH + r.costSft, 0);
  const totalBenefit = filtered.reduce((s, r) => s + r.benefit, 0);

  const togglePm = (v: string, ch: boolean) => setPms((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)));
  const toggleSt = (v: string, ch: boolean) => setStatuses((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)));
  const toggleGrp = (v: string, ch: boolean) => setGroups((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)));
  const toggleEstado = (e: string) => setEstado((cur) => (cur === e ? "" : e));
  const reset = () => { setPms([]); setStatuses([]); setGroups([]); setEstado(""); };

  // ── Filtros (opciones con conteos) ──
  const allPMs = [...new Set(reqData.filter((r) => r.pm).map((r) => r.pm))].sort();
  const allSts = [...new Set(reqData.filter((r) => r.status).map((r) => r.status))].sort();
  const allGrps = REQ_PIPELINE.filter((g) => reqData.some((r) => r.grupo === g));
  const pmOpts = allPMs.map((pm) => ({ value: pm, label: pm, count: getFiltered([pm], statuses, groups, estado).length }));
  const stOpts = allSts.map((st) => ({ value: st, label: st, count: getFiltered(pms, [st], groups, estado).length }));
  const grpOpts = allGrps.map((g) => ({ value: g, label: g, count: getFiltered(pms, statuses, [g], estado).length }));
  const anyFilter = pms.length > 0 || statuses.length > 0 || groups.length > 0 || estado !== "";

  // ── VEM por PM ──
  const hpPMs = [...new Set(reqData.filter((r) => r.pm && isActive(r)).map((r) => r.pm))].sort();
  const allVEM = reqData.filter((r) => isActive(r) && r.vem != null);
  const portVEM = allVEM.length ? allVEM.reduce((s, r) => s + (r.vem as number), 0) / allVEM.length : null;

  return (
    <div>
      {/* Filtros */}
      <div className="mb-7 flex flex-wrap items-end gap-3.5">
        <MultiSelect label="PM" options={pmOpts} selected={pms} onToggle={togglePm} onToggleAll={() => setPms([])} />
        <MultiSelect label="Status" options={stOpts} selected={statuses} onToggle={toggleSt} onToggleAll={() => setStatuses([])} />
        <MultiSelect label="Fase" options={grpOpts} selected={groups} onToggle={toggleGrp} onToggleAll={() => setGroups([])} />
        {anyFilter && <FilterReset onClick={reset} />}
      </div>

      {/* Cards */}
      <div className="mb-7 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
        <StatCard value={c.ATRASADO + c["PARA HOY"] + c["EN TIEMPO"]} label="En Proceso" />
        <StatCard value={c.ATRASADO} label="Atrasados" color="#ef4444" borderColor="#ef4444" active={estado === "ATRASADO"} onClick={() => toggleEstado("ATRASADO")} />
        <StatCard value={c["PARA HOY"]} label="Para Hoy" color="#f59e0b" borderColor="#f59e0b" active={estado === "PARA HOY"} onClick={() => toggleEstado("PARA HOY")} />
        <StatCard value={c["EN TIEMPO"]} label="En Tiempo" color="#10b981" borderColor="#10b981" active={estado === "EN TIEMPO"} onClick={() => toggleEstado("EN TIEMPO")} />
        <StatCard value={enEspera} label="En Espera" color={REQ_GROUP_COLOR["En Espera"]} borderColor={REQ_GROUP_COLOR["En Espera"]} active={estado === "EN_ESPERA"} onClick={() => toggleEstado("EN_ESPERA")} />
        <StatCard value={fmtMoney(totalCost)} label="Costo Total" color="#ef4444" borderColor="#ef4444" valueSize="1.4rem" />
        <StatCard value={fmtMoney(totalBenefit)} label="Benefit Total" color="#10b981" borderColor="#10b981" valueSize="1.4rem" />
        <StatCard value={fmtMoney(totalBenefit - totalCost)} label="Beneficio Neto" color="#6c63ff" borderColor="#6c63ff" valueSize="1.4rem" />
      </div>

      {/* PM Health */}
      {portVEM !== null && (
        <div
          className="mb-3.5 flex flex-wrap items-center gap-5 rounded-xl border px-5 py-3.5"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border)", borderLeft: `4px solid ${vemCfg(portVEM).color}` }}
        >
          <div>
            <div className="mb-0.5 text-[0.72rem] text-[var(--text-muted)]">EVM · Portafolio PML</div>
            <div className="text-2xl font-extrabold leading-none" style={{ color: vemCfg(portVEM).color }}>{portVEM.toFixed(2)}</div>
          </div>
          <span className="rounded-full px-3 py-1 text-[0.8rem] font-bold" style={{ color: vemCfg(portVEM).color, background: vemCfg(portVEM).bg }}>
            {vemCfg(portVEM).icon} {vemCfg(portVEM).label}
          </span>
          <div className="ml-auto flex gap-4 text-[0.78rem]">
            <span style={{ color: "#10b981" }}>✓ {allVEM.filter((r) => healthStatusFromIndex(r.vem as number) === "on-track").length} On Track</span>
            <span style={{ color: "#f59e0b" }}>⚠ {allVEM.filter((r) => healthStatusFromIndex(r.vem as number) === "in-risk").length} At Risk</span>
            <span style={{ color: "#ef4444" }}>✕ {allVEM.filter((r) => healthStatusFromIndex(r.vem as number) === "off-track").length} Off Track</span>
          </div>
        </div>
      )}
      <div className="mb-7 flex flex-wrap gap-4">
        {hpPMs.map((pm) => {
          const items = reqData.filter((r) => r.pm === pm && isActive(r));
          const vemItems = items.filter((r) => r.vem != null);
          const avg = vemItems.length ? vemItems.reduce((s, r) => s + (r.vem as number), 0) / vemItems.length : null;
          const atrasados = items.filter((r) => r.estado === "ATRASADO").length;
          const paraHoy = items.filter((r) => r.estado === "PARA HOY").length;
          const enTiempo = items.filter((r) => r.estado === "EN TIEMPO").length;
          // El estado del PM es el peor de sus REQs: un Off Track → Off Track; si no, un At Risk → At Risk; si todos On Track → On Track.
          const sts = vemItems.map((r) => healthStatusFromIndex(r.vem as number));
          const worst = sts.includes("off-track") ? "off-track" : sts.includes("in-risk") ? "in-risk" : sts.length ? "on-track" : null;
          const cfg = worst ? HEALTH_CFG[worst] : { color: "#6b7280", bg: "var(--health-neutral-bg)", label: "Sin datos", icon: "—" };
          const isSel = pms.length === 1 && pms[0] === pm;
          return (
            <div
              key={pm}
              onClick={() => setPms(isSel ? [] : [pm])}
              className="flex min-w-[190px] flex-1 cursor-pointer flex-col gap-1.5 rounded-xl border-2 p-[18px] transition-transform hover:-translate-y-0.5"
              style={{ background: "var(--bg-surface)", borderColor: cfg.color, boxShadow: isSel ? "0 0 0 3px var(--accent)" : undefined }}
            >
              <div className="mb-1 flex items-start justify-between gap-2">
                <div className="text-[0.9rem] font-semibold text-[var(--text-primary)]">{pm}</div>
                <div className="text-right">
                  <div className="text-[1.4rem] font-bold leading-none text-[var(--text-primary)]">{items.length}</div>
                  <div className="text-[0.65rem] text-[var(--text-muted)]">total</div>
                </div>
              </div>
              <span className="w-fit rounded-full px-3 py-1 text-[0.78rem] font-bold" style={{ color: cfg.color, background: cfg.bg }}>{cfg.icon} {cfg.label}{avg !== null ? ` · ${Math.round(avg * 100)}%` : ""}</span>
              <div className="text-[0.75rem] text-[var(--text-muted)]">
                {enTiempo} en tiempo · {paraHoy} para hoy · {atrasados} atrasada{atrasados !== 1 ? "s" : ""}
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabla */}
      <SectionHeader title="Detalle de Requerimientos" badge={`${filtered.length} items${onTimeBadge(filtered, delays)}`} />
      <ReqTable
        rows={filtered}
        onRowClick={setSelected}
        surveys={surveys}
        onSend={setSendTarget}
        conOnHold={puedeOnHold}
      />

      {/* REQ Cerrados (tabla aparte al fondo) */}
      {closed.length > 0 && (
        <div className="mt-9">
          <SectionHeader title="PML Cerrados" badge={`${closed.length} items${onTimeBadge(closed, delays)}`} />
          <ReqTable
            rows={closed}
            onRowClick={setSelected}
            surveys={surveys}
            onSend={setSendTarget}
            conOnHold={puedeOnHold}
          />
        </div>
      )}

      {/* PML en On Hold: fuera de toda métrica (cards, EVM, entregas…); aquí solo se listan. */}
      {enOnHold.length > 0 && (
        <div className="mt-9">
          <SectionHeader title="PML en On Hold" badge={`${enOnHold.length} items · no cuentan en las métricas`} />
          <ReqOnHoldTable rows={enOnHold} onRowClick={setSelected} />
        </div>
      )}

      {/* Modal de detalle */}
      <ReqDetailModal req={selected} onClose={() => setSelected(null)} />

      {/* Encuestas */}
      {sendTarget && (
        <SurveySendModal
          target={{ reqId: sendTarget.id, reqCode: sendTarget.id, reqName: sendTarget.name, pm: sendTarget.pm }}
          existing={surveys.get(sendTarget.id) ?? []}
          directorio={data.directorio}
          isAdmin={isAdmin}
          onClose={() => setSendTarget(null)}
          onChange={(list) => setSurveys((m) => new Map(m).set(sendTarget.id, list))}
          onResult={(token) => { setSendTarget(null); setResultToken(token); }}
        />
      )}
      {resultToken && <SurveyResultModal token={resultToken} onClose={() => setResultToken(null)} />}
    </div>
  );
}

/** Los PML en On Hold: solo datos de identificación y el botón para reactivarlos. A propósito
 *  sin EVM, entrega ni reproceso — en On Hold no se miden. */
function ReqOnHoldTable({ rows, onRowClick }: { rows: ReqItem[]; onRowClick: (r: ReqItem) => void }) {
  const { dataTodo } = useData();
  const { me } = useMe();
  const puede = hasAction(me?.permissions, "edit_on_hold");
  return (
    <div className="table-wrap">
      <table className="pmo">
        <thead>
          <tr>
            <th>PML ID</th><th>Requerimiento</th><th>PM</th><th>Fase</th>
            <th style={{ textAlign: "right" }}>Costo</th><th style={{ textAlign: "right" }}>Benefit</th>
            <th>En On Hold desde</th><th>Motivo</th>{puede && <th />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const e = dataTodo?.onHold.pml[r.id];
            return (
              <tr key={r.id}>
                <td className="ini-id">{r.id}</td>
                <td className="ini-name" style={{ cursor: "pointer", color: "var(--accent)" }} onClick={() => onRowClick(r)}>{r.name}</td>
                <td className="pm-name">{r.pm || "—"}</td>
                <td><span style={{ fontSize: ".72rem", fontWeight: 600, color: REQ_GROUP_COLOR[r.grupo] || "var(--text-muted)" }}>{r.grupo}</span></td>
                <td style={{ textAlign: "right", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{r.costRH + r.costSft > 0 ? fmtMoney(r.costRH + r.costSft) : "—"}</td>
                <td style={{ textAlign: "right", fontWeight: 600, whiteSpace: "nowrap" }}>{r.benefit ? fmtMoney(r.benefit) : "—"}</td>
                <td style={{ fontSize: ".78rem", color: "var(--text-secondary)", whiteSpace: "nowrap" }} title={e?.by ? `Por ${e.by}` : undefined}>
                  {e?.at ? fmtDate(new Date(e.at)) : "—"}
                </td>
                <td>
                  <OnHoldMotivo tipo="pml" id={r.id} nombre={r.id || r.name} motivo={e?.motivo ?? ""} />
                </td>
                {puede && <td><OnHoldButton tipo="pml" id={r.id} nombre={r.id || r.name} activo /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ReqTable({ rows, onRowClick, surveys, onSend, conOnHold }: {
  rows: ReqItem[];
  onRowClick: (r: ReqItem) => void;
  surveys: Map<string, SurveyDoc[]>;
  onSend: (r: ReqItem) => void;
  /** Muestra la columna para poner el PML en On Hold (solo quien tiene la acción). */
  conOnHold: boolean;
}) {
  if (!rows.length) return <EmptyRow />;
  const t = today();
  const sorted = [...rows].sort((a, b) => REQ_PIPELINE.indexOf(a.grupo) - REQ_PIPELINE.indexOf(b.grupo));

  // Un REQ puede tener varios links (uno por persona). La celda resume el estado y
  // abre el modal para agregar destinatarios (＋), copiar enlaces o ver respuestas.
  const surveyCell = (r: ReqItem) => {
    const list = surveys.get(r.id) ?? [];
    if (list.length === 0) {
      return (
        <button onClick={() => onSend(r)} className="rounded-md border px-2 py-1 text-[0.68rem] font-semibold whitespace-nowrap" style={{ borderColor: "var(--border)", color: "var(--accent)" }}>
          ✉ Enviar
        </button>
      );
    }
    const total = list.length;
    const answered = list.filter((s) => s.answered && !s.invalidated).length;
    const invalid = list.filter((s) => s.invalidated).length;
    const pending = total - answered - invalid;
    const color = pending > 0 ? "#f59e0b" : "#10b981";
    const bg = pending > 0 ? "var(--health-in-risk-bg)" : "var(--health-on-track-bg)";
    const title = `${total} enviada${total !== 1 ? "s" : ""} · ${answered} contestada${answered !== 1 ? "s" : ""}`
      + (invalid ? ` · ${invalid} invalidada${invalid !== 1 ? "s" : ""}` : "")
      + " (clic para gestionar)";
    return (
      <button onClick={() => onSend(r)} className="rounded-md px-2 py-1 text-[0.68rem] font-semibold whitespace-nowrap" style={{ color, background: bg }} title={title}>
        👥 {answered}/{total}
      </button>
    );
  };

  const onTimeCell = (r: ReqItem) => {
    const ot = r.onTime;
    if (ot.verdict === "n/a") return <span className="text-[var(--text-disabled)]">—</span>;
    const late = ot.verdict === "late";
    const breakdown = ot.phases
      .filter((p) => p.actual || p.target)
      .map((p) => {
        const status = !p.actual || !p.target ? "s/dato" : p.late ? `atraso ${p.slipDays}d` : "✓";
        return `${p.name}: real ${fmtDate(p.actual)} / obj ${fmtDate(p.target)} · ${status}`;
      })
      .join("\n");
    const title = `Entrega evaluada: ${ot.deliveryPhase}\n\n${breakdown}`;
    // El responsable se muestra SIEMPRE (a tiempo o atrasado): el Admin lo asigna
    // con el dropdown y los no-admin lo ven como texto. Solo un atraso "penaliza"
    // el vacío (ámbar "Sin asignar"); a tiempo, vacío se muestra como "—".
    return (
      <div className="flex flex-col items-start gap-0.5">
        {late
          ? <Pill tone="bad" small title={title}>✕ +{ot.slipDays}d</Pill>
          : <Pill tone="ok" small title={title}>✓ A tiempo</Pill>}
        <ResponsibleSelect itemId={r.id} kind="delay" emptyPenalizes={late} />
      </div>
    );
  };

  const estadoCell = (r: ReqItem) => {
    const cfg: Record<string, { label: string; tone: "ok" | "warn" | "bad" }> = {
      ATRASADO: { label: "✕ Atrasado", tone: "bad" },
      "PARA HOY": { label: "⚠ Hoy", tone: "warn" },
      "EN TIEMPO": { label: "✓ En Tiempo", tone: "ok" },
    };
    const c = cfg[r.estado];
    if (!c) return <span className="text-[var(--text-disabled)]">—</span>;
    return <Pill tone={c.tone} small>{c.label}</Pill>;
  };
  const deadlineCell = (r: ReqItem) => {
    if (!r.deadline) return <span className="text-[var(--text-disabled)]">—</span>;
    const d = new Date(r.deadline); d.setHours(0, 0, 0, 0);
    const color = d < t ? "var(--bad)" : d.getTime() === t.getTime() ? "var(--warn)" : "var(--ok)";
    return <span style={{ color, fontWeight: 600, whiteSpace: "nowrap" }}>{fmtDate(r.deadline)}</span>;
  };
  const diffCell = (r: ReqItem) => {
    if (!r.deadline) return <span className="text-[var(--text-disabled)]">—</span>;
    const d = new Date(r.deadline); d.setHours(0, 0, 0, 0);
    if (d.getTime() === t.getTime()) return <span style={{ color: "var(--warn)", fontWeight: 600 }}>Hoy</span>;
    if (d > t) { const n = businessDays(t, d, true); return <span style={{ color: "var(--ok)", fontWeight: 600 }}>+{n} día{n !== 1 ? "s" : ""}</span>; }
    const n = businessDays(d, t, true); return <span style={{ color: "var(--bad)", fontWeight: 600 }}>-{n} día{n !== 1 ? "s" : ""}</span>;
  };
  return (
    <div className="table-wrap">
      <table className="pmo">
        <thead>
          <tr>
            <th>PML ID</th><th>Requerimiento</th><th>PM</th><th>Resp</th><th>Fase</th><th>Estado</th>
            <th style={{ textAlign: "right" }}>Costo</th><th style={{ textAlign: "right" }}>Benefit</th><th>Benefit Type</th>
            <th>Deadline</th><th>Diferencia</th><th>EVM</th><th>Entrega</th><th>Reproceso</th><th>Encuesta</th>
            {conOnHold && <th />}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            return (
              <tr key={r.id || r.name}>
                <td className="ini-id">{r.id || "—"}</td>
                <td className="ini-name" style={{ cursor: "pointer", color: "var(--accent)" }} onClick={() => onRowClick(r)}>{r.name}</td>
                <td className="pm-name">{r.pm || "—"}</td>
                <td style={{ fontSize: ".78rem", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{r.resp || "—"}</td>
                <td><span style={{ fontSize: ".72rem", fontWeight: 600, color: REQ_GROUP_COLOR[r.grupo] || "var(--text-muted)" }}>{r.grupo}</span></td>
                <td>{estadoCell(r)}</td>
                <td style={{ textAlign: "right", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{r.costRH + r.costSft > 0 ? fmtMoney(r.costRH + r.costSft) : "—"}</td>
                <td style={{ textAlign: "right", fontWeight: 600, color: "var(--ok)", whiteSpace: "nowrap" }}>{r.benefit ? fmtMoney(r.benefit) : "—"}</td>
                <td>{benefitTypeBadge(r.benefitType)}</td>
                <td>{deadlineCell(r)}</td>
                <td>{diffCell(r)}</td>
                <td>
                  {r.vem !== null
                    ? (() => { const cf = vemCfg(r.vem as number); return <span className="pill" style={{ fontSize: ".68rem", color: cf.color, background: cf.bg, border: `1px solid ${cf.color}44` }}>{cf.icon} {cf.label} · {Math.round((r.vem as number) * 100)}%</span>; })()
                    : <span className="pill pill-skip" style={{ fontSize: ".68rem" }}>— Sin datos</span>}
                </td>
                <td>{onTimeCell(r)}</td>
                <td><ResponsibleSelect itemId={r.id} kind="reproceso" emptyPenalizes={r.estado === "CERRADO"} /></td>
                <td>{surveyCell(r)}</td>
                {conOnHold && <td><OnHoldButton tipo="pml" id={r.id} nombre={r.id || r.name} activo={false} /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
