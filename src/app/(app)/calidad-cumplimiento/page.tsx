"use client";

// Auditoría cruzada de las dos métricas de "entregas" del KPI:
//   · Cumplimiento de Entrega (peso 10 PM): REQ + items/subitems de Proyecto con
//     veredicto on-time/late. Las Iniciativas no califican ni se listan por ahora (interruptor INI_INFORMATIVAS_ACTIVAS en lib/dashboard).
//   · Calidad de Entregas (peso 10 PM, "reproceso"): REQ CERRADOS + steps de
//     Proyecto (item padre = entregable) en "Done", limpias vs. con reproceso.
//   · Metodología (peso 15): nota 0-100 por persona y mes, ver MetodologiaTab.
//   · VPA: los indicadores de «Objetivos de Calidad» del VPA, calificados por un Admin cada mes, ver VpaTab.
//   · Clasificación: todos los Proyectos y PML con su ID, nombre, PM, CKU y Sponsor, su Clase (A/B/C) y todo
//     lo de On Hold (pausarlos y reactivarlos), ver ClasificacionTab.
// Objetivo: ver cuántos casos hay de cada tipo y QUIÉN ha sido el responsable
// asignado, para medir patrones y poder asignar responsables desde aquí mismo
// (reutiliza ResponsibleSelect — misma atribución que REQ/Proyectos).

import { Fragment, useMemo, useState } from "react";
import { useData } from "@/context/DataContext";
import { useMe } from "@/context/PermissionsContext";
import { fmtDate } from "@/lib/business";
import { buildEntregaRows, buildReprocesoRows, calidadProjectStatus, type FechasEntregable, type ReprocesoCascade, type CalidadProjectStatus, type PendingCalidadItem } from "@/lib/dashboard";
import { hasAction } from "@/lib/permissions";
import { splitBoardName } from "@/lib/proj";
import { DELAY_RESPONSIBLES, REPROCESO_RESPONSIBLES, RESPONSIBLE_COLOR, countByResponsible, type DelayMap } from "@/lib/delay";
import ResponsibleSelect from "@/components/ResponsibleSelect";
import MultiSelect, { type MSOption } from "@/components/MultiSelect";
import MetodologiaTab from "@/components/MetodologiaTab";
import VpaTab from "@/components/VpaTab";
import ClasificacionTab from "@/components/ClasificacionTab";
import AprobadasTab from "@/components/AprobadasTab";
import { listPMs } from "@/lib/players";
import { EmptyRow, ErrorBox, FilterReset, Loader, Pill, StatCard } from "@/components/ui";
import type { IniItem, ProjBoard, ProjItem, ReqItem } from "@/types";

const SIN_ASIGNAR = "Sin asignar";
const responsableOf = (id: string, map: DelayMap) => map[id]?.responsible || SIN_ASIGNAR;

export default function CalidadCumplimientoPage() {
  // `data` no trae lo que está en On Hold (no cuenta en ninguna métrica): las tres pestañas de
  // medición lo usan. La pestaña «Clasificación» necesita verlo todo para poder pausar y reactivar.
  const { data, dataTodo, loading, error } = useData();
  const { me } = useMe();
  const [tab, setTab] = useState<"entrega" | "reproceso" | "metodologia" | "vpa" | "clasificacion" | "aprobadas">("entrega");

  if (loading && !data) return <Loader />;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;

  const { ini, req, proj, projBoards, delayAttributions: delays, reprocesoAttributions: reproceso, metodologiaCalifs } = data;
  const canEditFilters = me && hasAction(me.permissions, "manage_roles");
  const porClasificar = ini.filter((i) => i.estado === "APROBADA" && !i.clase).length;

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-2.5">
        <h1 className="text-lg font-bold text-[var(--text-primary)]">Calidad &amp; Cumplimiento</h1>
      </div>
      <p className="mb-5 text-[0.82rem] text-[var(--text-muted)]">
        Quién ha sido responsable de los atrasos y los reprocesos, para medir patrones y asignar responsables.
      </p>

      {/* Tabs */}
      <div className="barra-pestanas mb-6 flex w-fit rounded-lg border p-0.5" style={{ borderColor: "var(--border)" }}>
        {([
          ["entrega", "Cumplimiento de Entrega"],
          ["reproceso", "Calidad de Entregas"],
          ["metodologia", "Metodología"],
          ["vpa", "VPA"],
          ["clasificacion", "Clasificación"],
          // Las iniciativas aprobadas que esperan su Clase (la asigna un Admin aquí): el número avisa que hay trabajo pendiente.
          ["aprobadas", `Aprobadas${porClasificar ? ` (${porClasificar})` : ""}`],
        ] as const).map(([v, label]) => (
          <button
            key={v}
            onClick={() => setTab(v)}
            className="rounded-md px-3.5 py-1.5 text-[0.82rem] font-bold transition-colors"
            style={tab === v ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "entrega"
        ? <EntregaTab req={req} proj={proj} projBoards={projBoards} delays={delays} canEditFilters={canEditFilters} ini={ini} />
        : tab === "metodologia"
        ? <MetodologiaTab pms={listPMs(ini, req)} califs={metodologiaCalifs} />
        : tab === "vpa"
        ? <VpaTab />
        : tab === "clasificacion"
        ? <ClasificacionTab data={dataTodo ?? data} />
        : tab === "aprobadas"
        ? <AprobadasTab ini={ini} />
        : <ReprocesoTab ini={ini} req={req} proj={proj} projBoards={projBoards} reproceso={reproceso} canEditFilters={canEditFilters} />}
    </div>
  );
}

// ── Barra horizontal por responsable (paleta categórica validada) ─────────
function ResponsibleBars({ counts, total }: { counts: Record<string, number>; total: number }) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  if (entries.length === 0) return <div className="py-6 text-center text-[0.8rem] text-[var(--text-disabled)]">Sin casos para los filtros seleccionados.</div>;
  return (
    <div className="viz-resp flex flex-col gap-2.5">
      {entries.map(([label, n]) => (
        <div key={label} className="flex items-center gap-3">
          <span className="w-28 shrink-0 truncate text-right text-[0.78rem] text-[var(--text-secondary)]" title={label}>{label}</span>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="viz-track" style={{ width: `${(n / max) * 100}%` }}>
              <div className="viz-seg viz-seg--only" style={{ width: "100%", background: RESPONSIBLE_COLOR[label] ?? RESPONSIBLE_COLOR[SIN_ASIGNAR] }} />
            </div>
            <span className="shrink-0 text-[0.82rem] font-semibold tabular-nums text-[var(--text-primary)]">
              {n} <span className="font-normal text-[var(--text-muted)]">· {total ? Math.round((n / total) * 100) : 0}%</span>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Filtros compartidos por ambas pestañas ─────────────────────────────────
function useRowFilters<T extends { pm: string; tipo?: "PM" | "PML" | "INI"; id?: string; source?: "REQ" | "Proyecto" | "Iniciativa"; projCode?: string }>(rows: T[], soloProblemaInicial = true, respsInicial: string[] = []) {
  const [pms, setPms] = useState<string[]>([]);
  const [tipos, setTipos] = useState<string[]>([]);
  const [resps, setResps] = useState<string[]>(respsInicial);
  const [pmlIds, setPmlIds] = useState<string[]>([]);
  const [projIds, setProjIds] = useState<string[]>([]);
  const [soloProblema, setSoloProblema] = useState(soloProblemaInicial);

  // Helper: aplicar todos los filtros EXCEPTO uno específico
  const getFilteredRows = (excludeFilter: 'pms' | 'tipos' | 'pmlIds' | 'projIds') => {
    return rows.filter((r) => {
      if (excludeFilter !== 'pms' && pms.length > 0 && !pms.includes(r.pm)) return false;
      if (excludeFilter !== 'tipos' && tipos.length > 0 && (r.tipo == null || !tipos.includes(r.tipo))) return false;
      if (excludeFilter !== 'pmlIds' && pmlIds.length > 0 && (r.source !== "REQ" || !pmlIds.includes(r.id ?? ""))) return false;
      if (excludeFilter !== 'projIds' && projIds.length > 0 && (r.source !== "Proyecto" || !projIds.includes(r.projCode ?? ""))) return false;
      return true;
    });
  };

  // Opciones dinámicas: cada filtro se calcula excluyéndose a sí mismo
  const pmOpts: MSOption[] = useMemo(() => {
    const filtered = getFilteredRows('pms');
    const allPMs = [...new Set(filtered.map((r) => r.pm).filter(Boolean))].sort();
    return allPMs.map((pm) => ({
      value: pm, label: pm, count: filtered.filter((r) => r.pm === pm).length,
    }));
  }, [rows, tipos, pmlIds, projIds]);

  const tipoOpts: MSOption[] = useMemo(() => {
    const filtered = getFilteredRows('tipos');
    const allTipos = [...new Set(filtered.map((r) => r.tipo).filter(Boolean) as string[])].sort();
    return allTipos.map((t) => ({
      value: t, label: t, count: filtered.filter((r) => r.tipo === t).length,
    }));
  }, [rows, pms, pmlIds, projIds]);

  const pmlOpts: MSOption[] = useMemo(() => {
    const filtered = getFilteredRows('pmlIds').filter((r) => r.source === "REQ");
    const allPmlIds = [...new Set(filtered.map((r) => r.id).filter(Boolean) as string[])].sort();
    return allPmlIds.map((id) => ({
      value: id, label: id, count: filtered.filter((r) => r.id === id).length,
    }));
  }, [rows, pms, tipos, projIds]);

  const projOpts: MSOption[] = useMemo(() => {
    const filtered = getFilteredRows('projIds').filter((r) => r.source === "Proyecto");
    const allProjIds = [...new Set(filtered.map((r) => r.projCode).filter(Boolean) as string[])].sort();
    return allProjIds.map((code) => ({
      value: code, label: code, count: filtered.filter((r) => r.projCode === code).length,
    }));
  }, [rows, pms, tipos, pmlIds]);

  const byPm = useMemo(
    () => rows.filter((r) =>
      (pms.length === 0 || pms.includes(r.pm)) &&
      (tipos.length === 0 || (r.tipo != null && tipos.includes(r.tipo))) &&
      (pmlIds.length === 0 || (r.source !== "REQ" || pmlIds.includes(r.id ?? ""))) &&
      (projIds.length === 0 || (r.source !== "Proyecto" || projIds.includes(r.projCode ?? "")))),
    [rows, pms, tipos, pmlIds, projIds],
  );

  const sameResps = resps.length === respsInicial.length && [...resps].sort().every((v, i) => v === [...respsInicial].sort()[i]);
  const anyFilter = pms.length > 0 || tipos.length > 0 || !sameResps || pmlIds.length > 0 || projIds.length > 0 || soloProblema !== soloProblemaInicial;
  const reset = () => { setPms([]); setTipos([]); setResps(respsInicial); setPmlIds([]); setProjIds([]); setSoloProblema(soloProblemaInicial); };

  return { pms, setPms, pmOpts, tipos, setTipos, tipoOpts, resps, setResps, pmlIds, setPmlIds, pmlOpts, projIds, setProjIds, projOpts, soloProblema, setSoloProblema, byPm, anyFilter, reset };
}

// ── Cumplimiento de Entrega ─────────────────────────────────────────────
// CPM planeado (inicio → fin) de una fila — reemplaza mostrar Inicio/Fin reales por
// separado: el rango ya trae ambas fechas planeadas en un solo vistazo. El cierre
// REAL va aparte, en la columna "End Date".
function cpmCell(start: Date | null, end: Date | null) {
  if (!start && !end) return <span className="text-[var(--text-disabled)]">—</span>;
  return <>{start ? fmtDate(start) : "—"} – {end ? fmtDate(end) : "—"}</>;
}

// Celda "Responsable" de una fila de Reproceso — SOLO se puede calificar (el otro
// 50% de la nota, ver calcItemNota) cuando el item de Proyecto ya cerró del todo
// (r.allDone: todos sus hitos Done). Mientras siga en curso, "recuperado" todavía
// puede cambiar (un hito pendiente puede reprogramarse fuera del CPM más adelante),
// así que calificar (o recalificar) antes sería prematuro. REQ (allDone siempre
// true) no se ve afectado — su regla de siempre sigue intacta. Si ya había un
// responsable asignado de antes, se sigue mostrando (de solo lectura) en vez de
// ocultarlo — el candado bloquea CAMBIARLO, no verlo.
function reprocesoResponsibleCell(r: { id: string; unitKind: "req" | "step" | "ini"; allDone: boolean; verdict: "clean" | "reproceso" }, reproceso: DelayMap) {
  const locked = r.unitKind === "step" && !r.allDone;
  if (locked && !reproceso[r.id]?.responsible) {
    return (
      <span
        className="inline-block text-[0.62rem] font-semibold text-[var(--text-disabled)]"
        title="Aún no se puede calificar: faltan hitos del item por cerrar. El CPM todavía se puede recuperar (o perder) mientras siga en curso."
      >
        🔒 Pendiente de cierre
      </span>
    );
  }
  return <ResponsibleSelect itemId={r.id} kind="reproceso" emptyPenalizes={r.verdict === "reproceso"} readOnly={locked} />;
}

// Medición por item: sin dropdown. El rol responsable del atraso se elige en el tablero del proyecto (detalle del elemento) o lo aprobó el Sponsor.
function CargoPorItem({ cargo }: { cargo: string | null }) {
  return cargo
    ? <span className="text-[0.74rem] text-[var(--text-secondary)]" title="Responsable del atraso: se elige en el tablero del proyecto (o lo aprobó el Sponsor con la New Limit Date)">Atraso de {cargo}</span>
    : <span className="text-[var(--text-disabled)]" title="Salió a tiempo">—</span>;
}

// Fechas de un entregable de Proyecto, en filas: Limit Date, New Limit Date (si tiene) y cierre real.
function FechasCell({ f }: { f: FechasEntregable }) {
  const linea = (label: string, d: Date | null) => (
    <div className="whitespace-nowrap">
      <span className="text-[var(--text-muted)]">{label}:</span> {d ? fmtDate(d) : <span className="text-[var(--text-disabled)]">—</span>}
    </div>
  );
  return (
    <div className="text-[0.72rem] leading-snug text-[var(--text-secondary)]">
      {linea("Limit Date", f.limite)}
      {f.nuevaFecha && linea("New Limit Date", f.nuevaFecha)}
      {linea("Done", f.cierre)}
    </div>
  );
}

// Responsable de una fila. El dropdown escribe siempre en el id de la unidad; si la unidad no tiene uno propio y
// aplica el heredado (de su fase en Cumplimiento, o de su step padre en Calidad), se avisa debajo.
function ResponsableCell({ id, atribId, kind, penaliza, map, de }: {
  id: string; atribId: string; kind: "delay" | "reproceso"; penaliza: boolean; map: DelayMap; de: string;
}) {
  const heredado = atribId !== id ? map[atribId]?.responsible : undefined;
  return (
    <div>
      <ResponsibleSelect itemId={id} kind={kind} emptyPenalizes={penaliza && !heredado} />
      {heredado && (
        <div className="mt-0.5 text-[0.62rem] text-[var(--text-muted)]" title={`Este entregable no tiene responsable propio: aplica el de ${de}.`}>
          Heredado de {de}: {heredado}
        </div>
      )}
    </div>
  );
}

function ReqPhaseAccordion({ phases }: { phases: { name: string; target: Date | null; actual: Date | null; late: boolean; slipDays: number }[] }) {
  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: "var(--border)" }}>
      <table className="w-full text-left text-[0.76rem]">
        <thead>
          <tr style={{ background: "var(--bg-hover)" }}>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Fase</th>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Deadline planeado</th>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Fecha real</th>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Estado</th>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Atraso</th>
          </tr>
        </thead>
        <tbody>
          {phases.map((phase, i) => (
            <tr key={i} className="border-t" style={{ borderColor: "var(--border)" }}>
              <td className="px-3 py-1.5 text-[var(--text-primary)]">{phase.name}</td>
              <td className="px-3 py-1.5 whitespace-nowrap text-[var(--text-secondary)]">{phase.target ? fmtDate(phase.target) : <span className="text-[var(--text-disabled)]">—</span>}</td>
              <td className="px-3 py-1.5 whitespace-nowrap text-[var(--text-secondary)]">{phase.actual ? fmtDate(phase.actual) : <span className="text-[var(--text-disabled)]">—</span>}</td>
              <td className="px-3 py-1.5">
                {phase.late ? <Pill tone="bad" small>✕ Atrasado</Pill> : <Pill tone="ok" small>✓ A tiempo</Pill>}
              </td>
              <td className="px-3 py-1.5 whitespace-nowrap text-[var(--text-secondary)] tabular-nums">{phase.late && phase.slipDays > 0 ? `${phase.slipDays}d` : <span className="text-[var(--text-disabled)]">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EntregaTab({ req, proj, projBoards, delays, canEditFilters, ini }: {
  req: ReqItem[]; proj: ProjItem[]; projBoards: ProjBoard[]; delays: DelayMap; canEditFilters: boolean | null; ini: IniItem[];
}) {
  // Proyectos: un renglón por ENTREGABLE de la Fase 3 ya evaluado (ver buildEntregaRows).
  const rows = useMemo(() => buildEntregaRows(req, proj, projBoards, ini, delays), [req, proj, projBoards, ini, delays]);
  // Por default solo se ven los atrasos SIN responsable asignado — el filtro de
  // Responsable (abajo) ya trae "Sin asignar" marcado; desmarcarlo o elegir otros
  // responsables ahí mismo muestra también los que ya están calificados.
  const { pms, setPms, pmOpts, tipos, setTipos, tipoOpts, resps, setResps, pmlIds, setPmlIds, pmlOpts, projIds, setProjIds, projOpts, soloProblema, setSoloProblema, byPm, anyFilter, reset } = useRowFilters(rows, true, [SIN_ASIGNAR]);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const toggleAbierta = (id: string) => setAbiertas((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  // Las Iniciativas aprobadas desde el 1-nov son informativas: se listan pero no cuentan en estos números.
  const puntuables = byPm.filter((r) => !r.informativa);
  const late = puntuables.filter((r) => r.verdict === "late");
  const onTimeCount = puntuables.length - late.length;
  const pct = puntuables.length ? Math.round((onTimeCount / puntuables.length) * 100) : null;
  const pctColor = pct === null ? "#6b7280" : pct >= 90 ? "var(--ok)" : pct >= 75 ? "var(--warn)" : "var(--bad)";

  const respCounts = countByResponsible(late.map((r) => r.atribId), delays);
  const respOpts: MSOption[] = [...DELAY_RESPONSIBLES, SIN_ASIGNAR].map((r) => ({ value: r, label: r, count: respCounts[r] ?? 0 }));

  const tableRows = byPm
    .filter((r) => resps.length === 0 || resps.includes(responsableOf(r.atribId, delays)))
    .filter((r) => !soloProblema || r.verdict === "late")
    .sort((a, b) => (a.verdict === b.verdict ? a.pm.localeCompare(b.pm) || a.name.localeCompare(b.name) : a.verdict === "late" ? -1 : 1));

  // Agrupa por PROYECTO (código+nombre) — cada fila es UN ENTREGABLE de la Fase 3, con su
  // propia calificación (Responsable); el proyecto es solo la agrupación visual
  // (mismo patrón que ReprocesoTab). REQ e Iniciativas no cuelgan de un proyecto,
  // así que van en sus propias secciones aparte, al final.
  const REQ_GROUP_KEY = "__REQ__";
  const INI_GROUP_KEY = "__INI__";
  const grupos = (() => {
    const map = new Map<string, { key: string; label: string; code: string; rows: typeof tableRows }>();
    for (const r of tableRows) {
      const key = r.source === "REQ" ? REQ_GROUP_KEY : r.source === "Iniciativa" ? INI_GROUP_KEY
        : (r.projCode ? `${r.projCode}|${r.projName}` : r.projName || "Sin proyecto");
      let g = map.get(key);
      if (!g) {
        const label = r.source === "REQ" ? "PML" : r.source === "Iniciativa" ? "Iniciativas (informativas)" : (r.projName || "Sin proyecto");
        g = { key, label, code: r.source === "Proyecto" ? r.projCode : "", rows: [] };
        map.set(key, g);
      }
      g.rows.push(r);
    }
    // Proyectos por código, y al final las dos secciones sin proyecto: Iniciativas y luego PML.
    const rank = (k: string) => (k === INI_GROUP_KEY ? 1 : k === REQ_GROUP_KEY ? 2 : 0);
    return Array.from(map.values()).sort((a, b) =>
      rank(a.key) - rank(b.key) || (a.code || a.label).localeCompare(b.code || b.label));
  })();
  // Las secciones (proyecto / Iniciativas / PML) arrancan abiertas; se guardan las que se colapsan.
  const [closedProjects, setClosedProjects] = useState<Set<string>>(new Set());
  const toggleProject = (key: string) => setClosedProjects((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });

  return (
    <div>
      {/* Stats */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard value={puntuables.length} label="Total entregas" />
        <StatCard value={onTimeCount} label="A tiempo" color="var(--ok)" borderColor="var(--ok)" />
        <StatCard value={late.length} label="Con atraso" color="var(--bad)" borderColor="var(--bad)" />
        <StatCard value={pct !== null ? `${pct}%` : "—"} label="% a tiempo" color={pctColor} borderColor={pctColor} />
      </div>

      {/* Gráfica por responsable */}
      <div className="mb-6 rounded-xl border p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
        <div className="mb-4 text-[0.82rem] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          Responsable de los atrasos {pms.length > 0 && <span className="font-normal normal-case text-[var(--text-muted)]">· {pms.join(", ")}</span>}
        </div>
        <ResponsibleBars counts={respCounts} total={late.length} />
      </div>

      {/* Filtros */}
      <div className="mb-4 flex flex-wrap items-end gap-3.5">
        <MultiSelect label="Tipo" options={tipoOpts} selected={tipos} disabled={!canEditFilters} onToggle={(v, ch) => setTipos((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setTipos([])} />
        <MultiSelect label="PM" options={pmOpts} selected={pms} disabled={!canEditFilters} onToggle={(v, ch) => setPms((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setPms([])} />
        <MultiSelect label="PML ID" options={pmlOpts} selected={pmlIds} disabled={!canEditFilters} onToggle={(v, ch) => setPmlIds((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setPmlIds([])} />
        <MultiSelect label="Proyecto" options={projOpts} selected={projIds} disabled={!canEditFilters} onToggle={(v, ch) => setProjIds((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setProjIds([])} />
        <MultiSelect label="Responsable" options={respOpts} selected={resps} disabled={!canEditFilters} onToggle={(v, ch) => setResps((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setResps([])} />
        <button
          onClick={() => setSoloProblema((v) => !v)}
          disabled={!canEditFilters}
          className="self-end whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          style={soloProblema
            ? { borderColor: "var(--bad)", color: "var(--bad)", background: "var(--bad-bg)" }
            : { borderColor: "var(--border)", color: "var(--text-muted)" }}
        >
          {soloProblema ? "✓ Solo con atraso" : "Solo con atraso"}
        </button>
        {anyFilter && canEditFilters && <FilterReset onClick={reset} />}
      </div>

      {/* Detalle, agrupado por PROYECTO (cada fila sigue siendo UNA FASE con su
          propia calificación) + Iniciativas y PML aparte, al final. */}
      {tableRows.length === 0 ? <EmptyRow /> : (
        <div className="table-wrap">
          <table className="pmo">
            <thead>
              <tr>
                <th style={{ width: 28 }}></th>
                <th>Tipo</th><th>ID / Entregable</th><th>Fase</th><th>Fechas</th><th>PM</th><th>Estado</th><th>Responsable</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const gLate = g.rows.filter((r) => r.verdict === "late").length;
                const gPct = g.rows.length ? Math.round(((g.rows.length - gLate) / g.rows.length) * 100) : null;
                const gPctColor = gPct === null ? "#6b7280" : gPct >= 90 ? "var(--ok)" : gPct >= 75 ? "var(--warn)" : "var(--bad)";
                const gOpen = !closedProjects.has(g.key);
                return (
                  <Fragment key={g.key}>
                    {/* ── Encabezado de grupo (proyecto, Iniciativas o PML) ── */}
                    <tr onClick={() => toggleProject(g.key)} className="cursor-pointer select-none">
                      <td colSpan={8} style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
                        <div className="flex items-center gap-2 px-4 py-2" style={{ background: "var(--bg-hover)", borderLeft: "3px solid var(--accent)" }}>
                          <span
                            className="text-[0.58rem]"
                            style={{ display: "inline-block", transition: "transform 0.15s", transform: gOpen ? "rotate(90deg)" : undefined, color: "var(--accent)" }}
                          >▶</span>
                          {g.code && <span className="ini-id" style={{ marginRight: 2 }}>{g.code}</span>}
                          <span className="text-[0.78rem] font-bold" style={{ color: "var(--text-primary)" }}>{g.label}</span>
                          <span className="ml-auto flex items-center gap-2">
                            {gLate > 0 && <span style={{ color: "var(--bad)", fontSize: ".72rem", fontWeight: 600 }}>{gLate} con atraso</span>}
                            <span
                              className="rounded-full px-2 py-px text-[0.63rem] font-semibold"
                              style={{ background: "var(--bg-surface)", color: gPctColor, border: "1px solid var(--border)" }}
                            >
                              {gPct !== null ? `${gPct}%` : "—"} · {g.rows.length}
                            </span>
                          </span>
                        </div>
                      </td>
                    </tr>
                    {gOpen && g.rows.map((r) => {
                      const expandible = !!(r.source === "REQ" && r.phaseDetails && r.phaseDetails.some((p) => p.late));
                      const abierta = expandible && abiertas.has(r.id);
                      return (
                        <Fragment key={r.id}>
                          <tr className={expandible ? "cursor-pointer" : undefined} onClick={() => expandible && toggleAbierta(r.id)}>
                            <td>
                              {expandible && (
                                <span
                                  className="ml-4 inline-block text-[0.6rem] text-[var(--accent)]"
                                  style={{ transition: "transform 0.15s", transform: abierta ? "rotate(90deg)" : undefined }}
                                >▶</span>
                              )}
                            </td>
                            <td style={{ whiteSpace: "nowrap" }}>
                              <Pill tone={r.tipo === "PM" ? "info" : "neutral"}>{r.tipo}</Pill>
                            </td>
                            {/* El proyecto ya se ve en el encabezado del grupo — en una fila de
                                Proyecto va solo el entregable; REQ/Iniciativa muestran su id+nombre. */}
                            <td>
                              {r.source === "Proyecto" ? (
                                <div className="ini-name" style={{ color: "var(--text-secondary)" }}>{r.name}</div>
                              ) : (
                                <div className="leading-tight">
                                  <div className="ini-id">{r.id}</div>
                                  <div className="ini-name" style={{ color: "var(--text-secondary)" }}>{r.name}</div>
                                </div>
                              )}
                            </td>
                            <td style={{ color: "var(--text-secondary)" }}>{r.fase || <span className="text-[var(--text-disabled)]">—</span>}</td>
                            <td>
                              {r.fechas ? <FechasCell f={r.fechas} /> : <span className="text-[var(--text-disabled)]">—</span>}
                            </td>
                            <td className="pm-name">{r.pm || <span className="text-[var(--text-disabled)]">—</span>}</td>
                            <td>
                              {r.informativa ? <Pill tone="neutral" title="Iniciativa aprobada: solo informativa, no cuenta en la calificación">{r.verdict === "late" ? "Atrasada" : "A tiempo"} · informativa</Pill>
                                : r.verdict === "late" ? <Pill tone="bad">✕ Atrasado</Pill>
                                : <Pill tone="ok" title={r.porNuevaFecha ? "Cerró después del Limit Date, pero dentro de su New Limit Date" : undefined}>✓ A tiempo</Pill>}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {r.informativa ? <span className="text-[var(--text-disabled)]" title="No califica">—</span>
                                : r.porItem ? <CargoPorItem cargo={r.porItem.cargo} />
                                : <ResponsableCell id={r.id} atribId={r.atribId} kind="delay" penaliza={r.verdict === "late"} map={delays} de="su fase" />}
                            </td>
                          </tr>
                          {abierta && (
                            <tr>
                              <td></td>
                              <td colSpan={7} className="pb-3">
                                {r.phaseDetails && <ReqPhaseAccordion phases={r.phaseDetails} />}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Calidad de Entregas (Reproceso) ─────────────────────────────────────
function ReprocesoTab({ ini, req, proj, projBoards, reproceso, canEditFilters }: {
  ini: IniItem[]; req: ReqItem[]; proj: ProjItem[]; projBoards: ProjBoard[]; reproceso: DelayMap; canEditFilters: boolean | null;
}) {
  // Excluye las unidades "🔒 Pendiente de cierre" (step sin todos sus hitos Done,
  // y sin responsable ya asignado de antes) — aún no se pueden calificar, ver
  // reprocesoResponsibleCell más abajo; mostrarlas aquí no deja nada por hacer.
  const rows = useMemo(
    () => buildReprocesoRows(req, proj, projBoards, reproceso, ini)
      .filter((r) => !(r.unitKind === "step" && !r.allDone && !reproceso[r.id]?.responsible)),
    [req, proj, projBoards, reproceso, ini],
  );
  // Trayectoria de Calidad por proyecto (Done + pendiente, a día de hoy) — ver
  // calidadProjectStatus en lib/dashboard. Se busca por código de proyecto (PM-XXX),
  // la misma clave que ya usan los grupos de esta tabla.
  const projectStatusByCode = useMemo(() => {
    const m = new Map<string, CalidadProjectStatus>();
    for (const s of calidadProjectStatus(proj)) {
      const { code } = splitBoardName(s.boardName);
      if (code) m.set(code, s);
    }
    return m;
  }, [proj]);
  const { pms, setPms, pmOpts, tipos, setTipos, tipoOpts, resps, setResps, pmlIds, setPmlIds, pmlOpts, projIds, setProjIds, projOpts, soloProblema, setSoloProblema, byPm, anyFilter, reset } = useRowFilters(rows, false, [SIN_ASIGNAR]);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const toggleAbierta = (id: string) => setAbiertas((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  // Las Iniciativas aprobadas desde el 1-nov son informativas: se listan pero no cuentan en estos números.
  const puntuables = byPm.filter((r) => !r.informativa);
  const conReproceso = puntuables.filter((r) => r.verdict === "reproceso");
  const limpias = puntuables.length - conReproceso.length;
  const pct = puntuables.length ? Math.round((limpias / puntuables.length) * 100) : null;
  const pctColor = pct === null ? "#6b7280" : pct >= 90 ? "var(--ok)" : pct >= 75 ? "var(--warn)" : "var(--bad)";

  const respCounts = countByResponsible(conReproceso.map((r) => r.id), reproceso);
  const respOpts: MSOption[] = [...REPROCESO_RESPONSIBLES, SIN_ASIGNAR].map((r) => ({ value: r, label: r, count: respCounts[r] ?? 0 }));

  const tableRows = byPm
    .filter((r) => resps.length === 0 || resps.includes(responsableOf(r.id, reproceso)))
    .filter((r) => !soloProblema || r.verdict === "reproceso")
    .sort((a, b) => (a.verdict === b.verdict ? a.pm.localeCompare(b.pm) || a.name.localeCompare(b.name) : a.verdict === "reproceso" ? -1 : 1));

  // Agrupa por PROYECTO (código+nombre) — todas sus unidades de Fase 3 (steps o hitos
  // de "Desarrollo por iteraciones...", según la plantilla) quedan juntas. REQ no
  // cuelga de un proyecto, así que va en su propia sección aparte, al final.
  const REQ_GROUP_KEY = "__REQ__";
  const INI_GROUP_KEY = "__INI__";
  const grupos = (() => {
    const map = new Map<string, { key: string; label: string; code: string; rows: typeof tableRows }>();
    for (const r of tableRows) {
      const key = r.source === "REQ" ? REQ_GROUP_KEY : r.source === "Iniciativa" ? INI_GROUP_KEY
        : (r.projCode ? `${r.projCode}|${r.projName}` : r.projName || "Sin proyecto");
      let g = map.get(key);
      if (!g) {
        const label = r.source === "REQ" ? "PML" : r.source === "Iniciativa" ? "Iniciativas (informativas)" : (r.projName || "Sin proyecto");
        g = { key, label, code: r.source === "Proyecto" ? r.projCode : "", rows: [] };
        map.set(key, g);
      }
      g.rows.push(r);
    }
    // Proyectos por código, y al final las dos secciones sin proyecto: Iniciativas y luego PML.
    const rank = (k: string) => (k === INI_GROUP_KEY ? 1 : k === REQ_GROUP_KEY ? 2 : 0);
    return Array.from(map.values()).sort((a, b) =>
      rank(a.key) - rank(b.key) || (a.code || a.label).localeCompare(b.code || b.label));
  })();
  // Las secciones (proyecto / Iniciativas / PML) arrancan abiertas; se guardan las que se colapsan.
  const [closedProjects, setClosedProjects] = useState<Set<string>>(new Set());
  const toggleProject = (key: string) => setClosedProjects((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });

  return (
    <div>
      {/* Stats */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard value={puntuables.length} label="Total unidades" />
        <StatCard value={limpias} label="Limpias" color="var(--ok)" borderColor="var(--ok)" />
        <StatCard value={conReproceso.length} label="Con reproceso" color="var(--bad)" borderColor="var(--bad)" />
        <StatCard value={pct !== null ? `${pct}%` : "—"} label="% limpias" color={pctColor} borderColor={pctColor} />
      </div>

      {/* Gráfica por responsable */}
      <div className="mb-6 rounded-xl border p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}>
        <div className="mb-4 text-[0.82rem] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          Responsable de los reprocesos {pms.length > 0 && <span className="font-normal normal-case text-[var(--text-muted)]">· {pms.join(", ")}</span>}
        </div>
        <ResponsibleBars counts={respCounts} total={conReproceso.length} />
      </div>

      {/* Filtros */}
      <div className="mb-4 flex flex-wrap items-end gap-3.5">
        <MultiSelect label="Tipo" options={tipoOpts} selected={tipos} disabled={!canEditFilters} onToggle={(v, ch) => setTipos((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setTipos([])} />
        <MultiSelect label="PM" options={pmOpts} selected={pms} disabled={!canEditFilters} onToggle={(v, ch) => setPms((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setPms([])} />
        <MultiSelect label="PML ID" options={pmlOpts} selected={pmlIds} disabled={!canEditFilters} onToggle={(v, ch) => setPmlIds((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setPmlIds([])} />
        <MultiSelect label="Proyecto" options={projOpts} selected={projIds} disabled={!canEditFilters} onToggle={(v, ch) => setProjIds((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setProjIds([])} />
        <MultiSelect label="Responsable" options={respOpts} selected={resps} disabled={!canEditFilters} onToggle={(v, ch) => setResps((x) => (ch ? [...x.filter((y) => y !== v), v] : x.filter((y) => y !== v)))} onToggleAll={() => setResps([])} />
        <button
          onClick={() => setSoloProblema((v) => !v)}
          disabled={!canEditFilters}
          className="self-end whitespace-nowrap rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          style={soloProblema
            ? { borderColor: "var(--bad)", color: "var(--bad)", background: "var(--bad-bg)" }
            : { borderColor: "var(--border)", color: "var(--text-muted)" }}
        >
          {soloProblema ? "✓ Solo con reproceso" : "Solo con reproceso"}
        </button>
        {anyFilter && canEditFilters && <FilterReset onClick={reset} />}
      </div>

      {/* Detalle */}
      {tableRows.length === 0 ? <EmptyRow /> : (
        <div className="table-wrap">
          <table className="pmo">
            <thead>
              <tr>
                <th style={{ width: 28 }}></th>
                <th>Tipo</th><th>ID / Proyecto</th><th>Fase</th><th>CPM</th><th>End Date</th><th>Status</th><th>Hitos</th><th>PM</th><th>Estado</th><th>Responsable</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const gConReproceso = g.rows.filter((r) => r.verdict === "reproceso").length;
                const gPct = g.rows.length ? Math.round(((g.rows.length - gConReproceso) / g.rows.length) * 100) : null;
                const gPctColor = gPct === null ? "#6b7280" : gPct >= 90 ? "var(--ok)" : gPct >= 75 ? "var(--warn)" : "var(--bad)";
                const gOpen = !closedProjects.has(g.key);
                const gStatus = projectStatusByCode.get(g.code);
                return (
                  <Fragment key={g.key}>
                    {/* ── Encabezado de grupo (proyecto o REQ) ── */}
                    <tr onClick={() => toggleProject(g.key)} className="cursor-pointer select-none">
                      <td colSpan={11} style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
                        <div className="flex items-center gap-2 px-4 py-2" style={{ background: "var(--bg-hover)", borderLeft: "3px solid var(--accent)" }}>
                          <span
                            className="text-[0.58rem]"
                            style={{ display: "inline-block", transition: "transform 0.15s", transform: gOpen ? "rotate(90deg)" : undefined, color: "var(--accent)" }}
                          >▶</span>
                          {g.code && <span className="ini-id" style={{ marginRight: 2 }}>{g.code}</span>}
                          <span className="text-[0.78rem] font-bold" style={{ color: "var(--text-primary)" }}>{g.label}</span>
                          {gStatus && <TrayectoriaBadge status={gStatus} />}
                          <span className="ml-auto flex items-center gap-2">
                            {gConReproceso > 0 && (
                              <span style={{ color: "var(--bad)", fontSize: ".72rem", fontWeight: 600 }}>{gConReproceso} con reproceso</span>
                            )}
                            <span
                              className="rounded-full px-2 py-px text-[0.63rem] font-semibold"
                              style={{ background: "var(--bg-surface)", color: gPctColor, border: "1px solid var(--border)" }}
                            >
                              {gPct !== null ? `${gPct}%` : "—"} · {g.rows.length}
                            </span>
                          </span>
                        </div>
                      </td>
                    </tr>
                    {gOpen && g.rows.map((r) => {
                      const hasLatePhaseReq = r.source === "REQ" && r.phaseDetails && r.phaseDetails.some((p) => p.late);
                      // Expandible si el item tiene algo que desglosar: hitos ya Done, o
                      // pendientes que ya vencieron su propio CPM (marcado antes de cerrar).
                      const expandible = (r.source === "Proyecto" && (r.totalDone > 0 || r.pendingAtrasados.length > 0)) || hasLatePhaseReq;
                      const abierta = expandible && abiertas.has(r.id);
                      return (
                        <Fragment key={r.id}>
                          <tr className={expandible ? "cursor-pointer" : undefined} onClick={() => expandible && toggleAbierta(r.id)}>
                            <td>
                              {expandible && (
                                <span
                                  className="ml-4 inline-block text-[0.6rem] text-[var(--accent)]"
                                  style={{ transition: "transform 0.15s", transform: abierta ? "rotate(90deg)" : undefined }}
                                >▶</span>
                              )}
                            </td>
                            <td style={{ whiteSpace: "nowrap" }}>
                              <Pill tone={r.tipo === "PM" ? "info" : "neutral"}>{r.tipo}</Pill>
                            </td>
                            <td>
                              {r.source === "Proyecto" ? (
                                // El proyecto ya se ve en el encabezado del grupo — acá solo el entregable/hito.
                                <div className="ini-name" style={{ color: "var(--text-secondary)" }}>{r.name}</div>
                              ) : (
                                <div className="leading-tight">
                                  <div className="ini-id">{r.id}</div>
                                  <div className="ini-name" style={{ color: "var(--text-secondary)" }}>{r.name}</div>
                                </div>
                              )}
                            </td>
                            <td style={{ color: "var(--text-secondary)" }}>
                              {r.fase || <span className="text-[var(--text-disabled)]">—</span>}
                            </td>
                            <td style={{ whiteSpace: "nowrap", color: "var(--text-secondary)" }}>{cpmCell(r.startDate, r.deadline)}</td>
                            <td style={{ whiteSpace: "nowrap", color: "var(--text-secondary)" }}>
                              {r.actualEnd ? fmtDate(r.actualEnd) : <span className="text-[var(--text-disabled)]">—</span>}
                            </td>
                            <td style={{ fontSize: ".75rem", color: "var(--text-secondary)" }}>{r.status || <span className="text-[var(--text-disabled)]">—</span>}</td>
                            <td className="tabular-nums" style={{ color: "var(--text-secondary)" }}>
                              {r.unitKind === "step" ? r.totalDone : <span className="text-[var(--text-disabled)]">—</span>}
                            </td>
                            <td className="pm-name">{r.pm || <span className="text-[var(--text-disabled)]">—</span>}</td>
                            <td>
                              {r.informativa ? <Pill tone="neutral" title="Iniciativa aprobada: solo informativa, no cuenta en la calificación">{r.nota === 100 ? "Limpia" : "Con reproceso"} · informativa</Pill>
                                : r.nota === 100 ? <Pill tone="ok">✓ {r.nota}%</Pill>
                                : r.nota === 0 ? <Pill tone="bad">✕ {r.nota}%</Pill>
                                : <Pill tone="warn">⚠ {r.nota}%</Pill>}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>{r.informativa ? <span className="text-[var(--text-disabled)]" title="No califica">—</span> : r.porItem ? <CargoPorItem cargo={r.porItem.cargo} /> : reprocesoResponsibleCell(r, reproceso)}</td>
                          </tr>
                          {abierta && (
                            <tr>
                              <td></td>
                              <td colSpan={10} className="pb-3">
                                {r.source === "REQ" && r.phaseDetails ? (
                                  <ReqPhaseAccordion phases={r.phaseDetails} />
                                ) : r.cascade ? (
                                  <ReprocesoHitosAccordion cascade={r.cascade} recuperado={r.recuperado} pendingAtrasados={r.pendingAtrasados} fueraDeCpm={r.fueraDeCpm} />
                                ) : null}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// Trayectoria de Calidad del proyecto en Fase 3, a día de hoy — combina lo YA
// cerrado (Done) con lo que sigue pendiente (Working on it / Future Steps), ver
// calidadProjectStatus en lib/dashboard. "sin-atrasos" no se muestra (nada que
// señalar); "atrasado" pesa más que "recuperado" aunque hubo un historial limpio.
// "atrasado" combina DOS motivos (misma fuente que la nota del item): un pendiente
// ya vencido HOY, y/o un hito reprogramado fuera del CPM de su item — un mismo hito
// puede tener ambos motivos, se deduplica por id para no contarlo dos veces.
function TrayectoriaBadge({ status }: { status: CalidadProjectStatus }) {
  if (status.trayectoria === "sin-atrasos") return null;
  if (status.trayectoria === "atrasado") {
    const motivos = new Map<string, { name: string; stepName: string; reasons: string[] }>();
    for (const p of status.pendingAtrasados) {
      const e = motivos.get(p.id) ?? { name: p.name, stepName: p.stepName, reasons: [] };
      e.reasons.push("vencido hoy");
      motivos.set(p.id, e);
    }
    for (const p of status.fueraDeCpm) {
      const e = motivos.get(p.id) ?? { name: p.name, stepName: p.stepName, reasons: [] };
      e.reasons.push("fuera del CPM de su item");
      motivos.set(p.id, e);
    }
    const n = motivos.size;
    const detalle = [...motivos.values()]
      .map((e) => `${e.stepName ? `${e.name} (${e.stepName})` : e.name} — ${e.reasons.join(" + ")}`)
      .join("\n");
    return (
      <Pill tone="bad" small title={`Aún no se recupera:\n${detalle}`}>
        ⚠ {n} sin recuperar
      </Pill>
    );
  }
  return (
    <Pill tone="ok" small title="Tuvo atrasos en Fase 3, pero hoy no hay nada vencido ni ningún hito quedó fuera del CPM de su item.">
      ↩ PM recuperado
    </Pill>
  );
}

// Detalle de hitos del ITEM + diagnóstico de recuperación: "recuperado" YA NO
// depende de si un hito se completó tarde — compara el Limit Date de cada hito
// contra el FIN del CPM del item (deadline, ver hitosFueraDeCpm en lib/dashboard).
// Solo se verifica el fin, no el inicio (ver el comentario de hitosFueraDeCpm: la
// columna "Start Date" no es un arranque fijo, se corre conforme avanza el
// trabajo — usarla producía falsos positivos). La tabla de hitos abajo sigue
// mostrando su entrega histórica (informativo); lo que resalta y arma el resumen
// es `fueraDeCpm`.
function ReprocesoHitosAccordion({ cascade, recuperado, pendingAtrasados, fueraDeCpm }: { cascade: ReprocesoCascade; recuperado: boolean | null; pendingAtrasados: PendingCalidadItem[]; fueraDeCpm: PendingCalidadItem[] }) {
  const { hitos } = cascade;
  const fueraDeCpmIds = new Set(fueraDeCpm.map((h) => h.id));
  const resumen = recuperado
    ? "↩ Recuperado: ningún hito tiene Limit Date después del fin del CPM del item."
    : fueraDeCpm.length > 0
      ? `🔁 No se recuperó: ${fueraDeCpm.map((h) => `"${h.name}"`).join(", ")} qued${fueraDeCpm.length > 1 ? "aron" : "ó"} con Limit Date después del fin del CPM del item.`
      : "🔁 No se recuperó: falta el fin del CPM propio del item para poder verificarlo.";
  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: "var(--border)" }}>
      <div
        className="px-3 py-1.5 text-[0.76rem] font-semibold"
        style={{ background: "var(--bg-hover)", color: recuperado ? "var(--ok)" : "var(--bad)" }}
      >
        {resumen}
      </div>
      <table className="w-full text-left text-[0.76rem]">
        <thead>
          <tr style={{ background: "var(--bg-hover)" }}>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Hito</th>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Status</th>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Deadline</th>
            <th className="px-3 py-1.5 font-bold text-[var(--text-secondary)]">Entrega</th>
          </tr>
        </thead>
        <tbody>
          {hitos.length === 0 ? (
            <tr><td colSpan={4} className="px-3 py-1.5 text-[var(--text-disabled)]">Sin hitos en este item.</td></tr>
          ) : hitos.map((h) => (
            <tr key={h.id} className="border-t" style={{ borderColor: "var(--border)", background: fueraDeCpmIds.has(h.id) ? "var(--bad-bg)" : undefined }}>
              <td className="px-3 py-1.5 text-[var(--text-primary)]">{h.name}</td>
              <td className="px-3 py-1.5 text-[var(--text-secondary)]">{h.status || <span className="text-[var(--text-disabled)]">—</span>}</td>
              <td className="px-3 py-1.5 whitespace-nowrap text-[var(--text-secondary)]">{fmtDate(h.deadline)}</td>
              <td className="px-3 py-1.5">
                {h.entrega === "late" ? <Pill tone="bad" small>✕ Atraso</Pill>
                  : h.entrega === "on-time" ? <Pill tone="ok" small>✓ A tiempo</Pill>
                  : <span className="text-[var(--text-disabled)]">— pendiente</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {pendingAtrasados.length > 0 && (
        <>
          <div className="px-3 py-1.5 text-[0.72rem] font-bold uppercase tracking-wide" style={{ background: "var(--bg-hover)", color: "var(--bad)", borderTop: "1px solid var(--border)" }}>
            Pendientes ya vencidos (aún no Done)
          </div>
          <table className="w-full text-left text-[0.76rem]">
            <tbody>
              {pendingAtrasados.map((p) => (
                <tr key={p.id} className="border-t" style={{ borderColor: "var(--border)" }}>
                  <td className="px-3 py-1.5 text-[var(--text-primary)]">{p.name}</td>
                  <td className="px-3 py-1.5 whitespace-nowrap text-[var(--text-secondary)]">{fmtDate(p.deadline)}</td>
                  <td className="px-3 py-1.5"><Pill tone="bad" small>✕ Vencido</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
