"use client";

import { useCallback, useEffect, useState } from "react";
import { authedFetch, type ActividadPeticion } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import { useMe } from "@/context/PermissionsContext";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { esRolCku, hasAction } from "@/lib/permissions";
import type { SurveyDoc } from "@/lib/survey";
import { listPMs } from "@/lib/players";
import { calcNpsFromRecords, npsCfg } from "@/lib/nps";
import SurveyResultModal from "@/components/SurveyResultModal";
import EncuestasCkuPanel from "@/components/EncuestasCkuPanel";
import NpsCommentsReport from "@/components/NpsCommentsReport";
import NpsDimensionsChart from "@/components/NpsDimensionsChart";
import EncuestasPorEnviar from "@/components/EncuestasPorEnviar";
import { EmptyRow, ErrorBox, Loader, SectionHeader, StatCard } from "@/components/ui";

/** Las encuestas NPS de PM, de la más nueva a la más vieja. */
async function leerEncuestas(actividad?: ActividadPeticion): Promise<SurveyDoc[]> {
  const res = await authedFetch("/api/surveys", { actividad });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  const list = (await res.json()) as SurveyDoc[];
  list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  return list;
}

export default function EncuestasPage() {
  const [surveys, setSurveys] = useState<SurveyDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultToken, setResultToken] = useState<string | null>(null);
  const [onlyAnswered, setOnlyAnswered] = useState(false);
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [tab, setTab] = useState<"enviadas" | "porEnviar" | "comentarios" | "dimensiones">("enviadas");
  const [pmFilter, setPmFilter] = useState(""); // "" = todos los PM
  // Encuestas de PM o de CKU (dos vistas separadas, cada una con su color). Un CKU solo ve las suyas.
  const [vista, setVista] = useState<"pm" | "cku">("pm");

  const { me } = useMe();
  const isAdmin = hasAction(me?.permissions, "manage_roles");
  const esCku = esRolCku(me?.roleName);
  const { data } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  const allPMs = data ? listPMs(data.ini, data.req) : [];
  const npsFiltered = data ? calcNpsFromRecords(data.npsRecords, pmFilter || undefined) : null;
  const npsColor = npsCfg(npsFiltered?.nps ?? null)?.color ?? "var(--card-value-total)";

  const load = useCallback(async () => {
    setError(null);
    try {
      setSurveys(await leerEncuestas());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar encuestas");
    }
  }, []);

  // A un CKU no se le cargan las encuestas de PM: solo ve las suyas (ver EncuestasCkuPanel).
  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial (sistema externo)
  useEffect(() => { if (me && (!esCku || isAdmin)) load(); }, [load, me, esCku, isAdmin]);
  // En vivo: una respuesta que llega o una encuesta que otro envía, cancela o invalida se ve sin recargar.
  useRecargaEnVivo<SurveyDoc[]>({
    url: surveys && (!esCku || isAdmin) ? "/api/surveys" : null,
    cargar: () => leerEncuestas("silenciosa"),
    aplicar: (list) => { setSurveys(list); setError(null); },
  });

  const patch = async (token: string, body: { invalidated?: boolean; reopen?: boolean }) => {
    setBusyToken(token);
    try {
      const res = await authedFetch(`/api/surveys/${token}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (res.ok) await load();
    } catch { /* noop */ }
    setBusyToken(null);
  };
  const reopen = (token: string) => {
    if (window.confirm("Esto borrará la respuesta actual y permitirá volver a contestar el mismo enlace. ¿Continuar?")) {
      patch(token, { reopen: true });
    }
  };
  const cancel = async (token: string) => {
    if (!window.confirm("Se cancelará esta encuesta pendiente y el PML volverá a mostrar el botón Enviar. ¿Continuar?")) return;
    setBusyToken(token);
    try {
      const res = await authedFetch(`/api/surveys/${token}`, { method: "DELETE" });
      if (res.ok) await load();
    } catch { /* noop */ }
    setBusyToken(null);
  };

  const selector = (
    <div className="mb-6 inline-flex rounded-xl border p-1" style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}>
      {([["pm", "Encuestas PM", "var(--accent)"], ["cku", "Encuestas CKU", "var(--info)"]] as const).map(([key, label, color]) => (
        <button
          key={key} onClick={() => setVista(key)}
          className="rounded-lg px-4 py-1.5 text-[0.82rem] font-semibold transition-colors"
          style={vista === key ? { background: color, color: "#fff" } : { color: "var(--text-secondary)" }}
        >
          {label}
        </button>
      ))}
    </div>
  );
  // Un CKU: solo las suyas; las puede eliminar mientras no tengan respuestas. Invalidar respuestas y eliminar una con
  // respuestas es solo de un Admin (como en las de PM).
  // Un Admin: puede cambiar entre las de PM y las de CKU. Si es también CKU, manda Admin.
  if (isAdmin && vista === "cku") return <div>{selector}<EncuestasCkuPanel puedeGestionar esAdmin /></div>;
  if (esCku && !isAdmin) return <div><EncuestasCkuPanel puedeGestionar esAdmin={false} /></div>;

  if (error) return <ErrorBox msg={error} />;
  if (!surveys) return <Loader />;

  const byPm = pmFilter ? surveys.filter((s) => s.pm === pmFilter) : surveys;
  const total = byPm.length;
  const answered = byPm.filter((s) => s.answered).length;
  const pending = total - answered;
  const rows = onlyAnswered ? byPm.filter((s) => s.answered) : byPm;

  const fmt = (iso: string) => (iso ? new Date(iso).toLocaleDateString("es-GT", { day: "2-digit", month: "short", year: "numeric" }) : "—");

  // Nota NPS (0-10) de cada encuesta contestada — une por token con su NpsRecord
  // (ver surveys.ts:listNpsRecords, que ahora incluye `token`). Ausente = no
  // contestada o no se pudo parsear el puntaje.
  const npsScoreByToken = new Map<string, number>();
  for (const r of data?.npsRecords ?? []) {
    if (!r.token) continue;
    const raw = r.answers?.nps;
    const score = typeof raw === "number" ? raw : parseFloat(String(raw));
    if (Number.isFinite(score)) npsScoreByToken.set(r.token, score);
  }
  const npsScoreColor = (score: number) => (score >= 9 ? "#10b981" : score >= 7 ? "#f59e0b" : "#ef4444");

  return (
    <div>
      {isAdmin && selector}
      {/* Tabs: Enviadas (gestión de encuestas) · Comentarios (reporte NPS) */}
      <div className="mb-6 flex gap-1 border-b" style={{ borderColor: "var(--border)" }}>
        {([["enviadas", "Enviadas"], ["porEnviar", "Por enviar"], ["comentarios", "Comentarios NPS"], ["dimensiones", "Dimensiones"]] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className="rounded-t-lg px-4 py-2 text-[0.85rem] font-semibold transition-colors"
            style={tab === key
              ? { color: "var(--accent)", borderBottom: "2px solid var(--accent)" }
              : { color: "var(--text-muted)" }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "comentarios" ? (
        <NpsCommentsReport />
      ) : tab === "dimensiones" ? (
        <NpsDimensionsChart />
      ) : (
      <>
      {/* Filtro por PM — acota la tabla y las tarjetas de abajo, y recalcula
          el NPS (ver npsFiltered arriba, vía calcNpsFromRecords). También acota «Por enviar». */}
      <div className="mb-5 flex items-center gap-2">
        <label className="text-[0.78rem] font-semibold text-[var(--text-secondary)]">PM:</label>
        <select
          value={pmFilter}
          onChange={(e) => setPmFilter(e.target.value)}
          className="rounded-lg border px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          style={{ borderColor: "var(--border)", background: "var(--bg-base)" }}
        >
          <option value="">Todos los PM</option>
          {allPMs.map((pm) => <option key={pm} value={pm}>{pm}</option>)}
        </select>
      </div>

      {/* «Por enviar»: los entregables y PML que llevan encuesta (antes solo en /proyectos y /req). */}
      {tab === "porEnviar" ? (
        data ? (
          <EncuestasPorEnviar
            data={data}
            surveys={surveys}
            pmFilter={pmFilter}
            isAdmin={isAdmin}
            onSurveysChange={(reqId, list) => setSurveys((prev) => [...list, ...(prev ?? []).filter((s) => s.reqId !== reqId)])}
            onResult={setResultToken}
          />
        ) : <Loader />
      ) : (
      <>
      <div className="mb-7 grid grid-cols-4 gap-4 sm:max-w-2xl">
        <StatCard value={total} label="Enviadas" />
        <StatCard value={answered} label="Contestadas" color="#10b981" borderColor="#10b981" active={onlyAnswered} onClick={() => setOnlyAnswered((v) => !v)} />
        <StatCard value={pending} label="Pendientes" color="#f59e0b" borderColor="#f59e0b" />
        <StatCard value={npsFiltered?.nps ?? "—"} label={pmFilter ? `NPS · ${pmFilter}` : "NPS · Todos"} color={npsColor} borderColor={npsColor} />
      </div>

      <SectionHeader title="Encuestas enviadas" badge={`${rows.length} items`} />

      {rows.length === 0 ? (
        <EmptyRow />
      ) : (
        <div className="table-wrap">
          <table className="pmo">
            <thead>
              <tr>
                <th>ID</th><th>Name</th><th>PM</th><th>Destinatario</th>
                <th>Estado</th><th>NPS</th><th>Enviada</th><th>Contestada</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.token}>
                  <td className="ini-id">{s.reqCode || "—"}</td>
                  <td className="ini-name">{s.reqName || "—"}</td>
                  <td className="pm-name">{s.pm || "—"}</td>
                  <td style={{ fontSize: ".8rem", color: "var(--text-secondary)" }}>
                    {s.assignedName || "—"}
                    <div className="text-[0.68rem] text-[var(--text-muted)]">{s.assignedEmail}</div>
                  </td>
                  <td>
                    {s.invalidated
                      ? <span style={{ color: "#ef4444", fontWeight: 600, whiteSpace: "nowrap" }}>⊘ Invalidada</span>
                      : s.answered
                        ? <span style={{ color: "#10b981", fontWeight: 600, whiteSpace: "nowrap" }}>✓ Contestada</span>
                        : <span style={{ color: "#f59e0b", fontWeight: 600, whiteSpace: "nowrap" }}>⏳ Pendiente</span>}
                  </td>
                  <td>
                    {npsScoreByToken.has(s.token)
                      ? <span style={{ color: npsScoreColor(npsScoreByToken.get(s.token)!), fontWeight: 700 }}>{npsScoreByToken.get(s.token)}/10</span>
                      : <span style={{ color: "var(--text-muted)" }}>—</span>}
                  </td>
                  <td style={{ fontSize: ".78rem", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{fmt(s.createdAt)}</td>
                  <td style={{ fontSize: ".78rem", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{s.answeredAt ? fmt(s.answeredAt) : "—"}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      {s.answered ? (
                        <>
                          <button
                            onClick={() => setResultToken(s.token)}
                            className="rounded-md border px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap"
                            style={{ borderColor: "var(--border)", color: "var(--accent)" }}
                          >
                            Ver respuestas
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                onClick={() => patch(s.token, { invalidated: !s.invalidated })}
                                disabled={busyToken === s.token}
                                className="rounded-md border px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap disabled:opacity-50"
                                style={{ borderColor: "var(--border)", color: s.invalidated ? "#10b981" : "#ef4444" }}
                              >
                                {s.invalidated ? "Validar" : "Invalidar"}
                              </button>
                              <button
                                onClick={() => reopen(s.token)}
                                disabled={busyToken === s.token}
                                className="rounded-md border px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap disabled:opacity-50"
                                style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}
                              >
                                Volver a enviar
                              </button>
                            </>
                          )}
                        </>
                      ) : (
                        isAdmin && (
                          <button
                            onClick={() => cancel(s.token)}
                            disabled={busyToken === s.token}
                            className="rounded-md border px-2.5 py-1 text-[0.7rem] font-semibold whitespace-nowrap disabled:opacity-50"
                            style={{ borderColor: "var(--border)", color: "#ef4444" }}
                          >
                            Cancelar
                          </button>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </>
      )}
      </>
      )}

      {resultToken && <SurveyResultModal token={resultToken} onClose={() => setResultToken(null)} />}
    </div>
  );
}
