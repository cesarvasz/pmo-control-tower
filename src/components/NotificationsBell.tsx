"use client";

// Campanita de notificaciones del Topbar: "qué hay que hacer hoy", por PM,
// usando las fechas límite de los 3 boards (Iniciativas, PML, Proyectos —
// ver src/lib/notifications.ts, función pura que hace todo el cálculo).
// 3 pestañas: hace 3 días, hoy y próximos 3 días — SOLO lo pendiente; lo ya
// Done/Cerrado nunca aparece aquí (pedido explícito del usuario).
// 2026-12-29: 4.ª pestaña «Riesgos», solo cuando hay alguno: los riesgos con la mitigación vencida (pasó la fecha planificada y no
// hay fecha real) de los que eres responsable o de los proyectos donde eres el PM (regla del PMIS; /api/tableros/riesgos/alertas).
// Suman al número rojo.
// 2026-12-29: pestaña «Acuerdos», solo cuando hay alguno: los acuerdos de Prioridades GG vencidos (en curso con la fecha ya pasada)
// de los que eres el responsable (/api/prioridades/acuerdos/alertas). También suman al número rojo.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/context/DataContext";
import { useMe } from "@/context/PermissionsContext";
import { fmtDate } from "@/lib/business";
import { buildTodoNotifications, type TodoNotification } from "@/lib/notifications";
import { hoyLocal } from "@/features/tableros/dominio/formulas";
import { EVENTO_RIESGOS_CAMBIARON, type AlertaRiesgo, type NivelCriticidad } from "@/features/tableros/dominio/riesgos";
import { enlacePrioridad, EVENTO_ACUERDOS_CAMBIARON, type AlertaAcuerdo } from "@/features/tableros/dominio/acuerdos";
import { useCarga } from "@/features/tableros/ui/comun";

type TabKey = "atras" | "hoy" | "adelante" | "riesgos" | "acuerdos";
const TABS: { key: Exclude<TabKey, "riesgos" | "acuerdos">; label: string }[] = [
  { key: "atras", label: "Hace 3 días" },
  { key: "hoy", label: "Hoy" },
  { key: "adelante", label: "Próximos 3 días" },
];

const COLOR_NIVEL: Record<NivelCriticidad, string> = { Alta: "var(--bad)", Media: "var(--warn)", Baja: "var(--ok)" };
const COMO: Record<string, string> = { responsable: "Eres el responsable", pm: "Eres el PM", "responsable,pm": "Eres el responsable y el PM" };
const fechaDe = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };

/** Un riesgo vencido: abre la pestaña Riesgos de su tablero. Si ya estás en /tableros, la página no vuelve a leer la URL al
 *  navegar dentro de ella: ahí se carga de nuevo. */
function FilaRiesgo({ a, onClick }: { a: AlertaRiesgo; onClick: () => void }) {
  const href = `/tableros?abrir=${a.tableroId}&vista=riesgos`;
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick();
        if (window.location.pathname === "/tableros") { e.preventDefault(); window.location.assign(href); }
      }}
      className="flex flex-col gap-1 border-b px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-[var(--bg-hover)]"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="flex items-center gap-2">
        <span className="text-[0.6rem] font-bold uppercase tracking-wide" style={{ color: "var(--bad)" }}>⚠ Mitigación vencida</span>
        <span className="ml-auto text-[0.66rem] text-[var(--text-muted)]">Plan: {fmtDate(fechaDe(a.fechaPlan))}</span>
      </div>
      <div className="text-[0.82rem] font-medium leading-snug text-[var(--text-primary)]">{a.titulo}</div>
      {a.proyecto && <div className="truncate text-[0.72rem] text-[var(--text-muted)]">{a.proyecto}</div>}
      <div className="mt-0.5 flex items-center gap-2 text-[0.66rem]">
        <span className="flex items-center gap-1 font-bold text-[var(--text-secondary)]">
          <span className="h-2 w-2 rounded-full" style={{ background: COLOR_NIVEL[a.nivel] }} aria-hidden />
          Criticidad {a.nivel}
        </span>
        <span className="text-[var(--text-muted)]">· {COMO[a.como.join(",")] ?? ""}</span>
      </div>
    </Link>
  );
}

/** Un acuerdo vencido: abre Prioridades GG en su prioridad. Si ya estás en /prioridades, la página no vuelve a leer la URL al
 *  navegar dentro de ella: ahí se carga de nuevo. Si esa prioridad no es de las que ves (no eres su Sponsor), sin enlace. */
function FilaAcuerdo({ a, onClick }: { a: AlertaAcuerdo; onClick: () => void }) {
  const href = enlacePrioridad(a.prioridadId);
  const clase = "flex flex-col gap-1 border-b px-3.5 py-2.5 text-left transition-colors last:border-b-0";
  const contenido = (
    <>
      <div className="flex items-center gap-2">
        <span className="text-[0.6rem] font-bold uppercase tracking-wide" style={{ color: "var(--bad)" }}>⚠ Acuerdo vencido</span>
        <span className="ml-auto text-[0.66rem] text-[var(--text-muted)]">Fecha: {fmtDate(fechaDe(a.fecha))}</span>
      </div>
      <div className="text-[0.82rem] font-medium leading-snug text-[var(--text-primary)]">{a.acuerdo}</div>
      <div className="truncate text-[0.72rem] text-[var(--text-muted)]">Prioridades C807 · {a.prioridad} · Eres el responsable</div>
      {!a.puedeAbrir && (
        <div className="text-[0.66rem] text-[var(--text-muted)]">Cuando esté listo, avísale al Sponsor o a la PMO para marcarlo cumplido.</div>
      )}
    </>
  );
  if (!a.puedeAbrir) return <div className={clase} style={{ borderColor: "var(--border)" }}>{contenido}</div>;
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick();
        if (window.location.pathname === "/prioridades") { e.preventDefault(); window.location.assign(href); }
      }}
      className={`${clase} hover:bg-[var(--bg-hover)]`}
      style={{ borderColor: "var(--border)" }}
    >
      {contenido}
    </Link>
  );
}

const BOARD_COLOR: Record<TodoNotification["board"], string> = {
  Iniciativas: "var(--accent-light)",
  PML: "#a78bfa",
  Proyectos: "#38bdf8",
};

function Row({ n, tab, onClick }: { n: TodoNotification; tab: TabKey; onClick: () => void }) {
  const statusColor = tab === "atras" ? "var(--bad, #ef4444)" : "var(--text-secondary)";
  return (
    <Link
      href={n.href}
      onClick={onClick}
      className="flex flex-col gap-1 border-b px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-[var(--bg-hover)]"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="flex items-center gap-2">
        <span className="text-[0.6rem] font-bold uppercase tracking-wide" style={{ color: BOARD_COLOR[n.board] }}>
          {n.board}
        </span>
        <span className="ml-auto text-[0.66rem] text-[var(--text-muted)]">{fmtDate(n.date)}</span>
      </div>
      <div className="text-[0.82rem] font-medium leading-snug text-[var(--text-primary)]">{n.name}</div>
      {n.context && <div className="truncate text-[0.72rem] text-[var(--text-muted)]">{n.context}</div>}
      <span
        className="mt-0.5 w-fit whitespace-nowrap rounded-full px-2 py-0.5 text-[0.66rem] font-bold"
        style={{ color: statusColor, background: `${statusColor}18` }}
      >
        {n.status || "—"}
      </span>
    </Link>
  );
}

export default function NotificationsBell() {
  const { data } = useData();
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabKey>("hoy");
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open]);

  const buckets = useMemo(() => {
    if (!data || !me) return { atras: [], hoy: [], adelante: [] };
    return buildTodoNotifications(data, { email: me.email, displayName: me.displayName });
  }, [data, me]);

  // Riesgos vencidos: se piden aparte (no vienen en el dashboard) y se mantienen al día con los avisos en vivo de la tabla riesgos;
  // al abrir la campanita y al guardar en la pestaña Riesgos de esta misma ventana se vuelven a pedir.
  const [hoy] = useState(hoyLocal);
  const riesgos = useCarga<{ alertas: AlertaRiesgo[] }>(me ? `/api/tableros/riesgos/alertas?hoy=${hoy}` : "", { actividad: "silenciosa" });
  const alertas = riesgos.data?.alertas ?? [];
  const recargarRiesgos = riesgos.recargar;
  useEffect(() => {
    if (!me) return;
    const alCambiar = () => { void recargarRiesgos().catch(() => {}); };
    window.addEventListener(EVENTO_RIESGOS_CAMBIARON, alCambiar);
    return () => window.removeEventListener(EVENTO_RIESGOS_CAMBIARON, alCambiar);
  }, [me, recargarRiesgos]);

  // Acuerdos vencidos de Prioridades GG: igual que los riesgos (aparte, en vivo, y de nuevo al abrir o al guardar uno aquí).
  const acuerdos = useCarga<{ alertas: AlertaAcuerdo[] }>(me ? `/api/prioridades/acuerdos/alertas?hoy=${hoy}` : "", { actividad: "silenciosa" });
  const vencidos = acuerdos.data?.alertas ?? [];
  const recargarAcuerdos = acuerdos.recargar;
  useEffect(() => {
    if (!me) return;
    const alCambiar = () => { void recargarAcuerdos().catch(() => {}); };
    window.addEventListener(EVENTO_ACUERDOS_CAMBIARON, alCambiar);
    return () => window.removeEventListener(EVENTO_ACUERDOS_CAMBIARON, alCambiar);
  }, [me, recargarAcuerdos]);

  const badgeCount = buckets.hoy.length + alertas.length + vencidos.length;
  const tabActual: TabKey = (tab === "riesgos" && !alertas.length) || (tab === "acuerdos" && !vencidos.length) ? "hoy" : tab;
  const rows = tabActual === "riesgos" || tabActual === "acuerdos" ? [] : buckets[tabActual];
  const titulo = ["Qué hay que hacer hoy",
    alertas.length ? `${alertas.length} ${alertas.length === 1 ? "riesgo vencido" : "riesgos vencidos"}` : null,
    vencidos.length ? `${vencidos.length} ${vencidos.length === 1 ? "acuerdo vencido" : "acuerdos vencidos"}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!open && me) { void recargarRiesgos(); void recargarAcuerdos(); }
          setOpen(!open);
        }}
        title={titulo}
        className="relative flex h-8 w-8 items-center justify-center rounded-lg border bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
        style={{ borderColor: "var(--border)" }}
      >
        🔔
        {badgeCount > 0 && (
          <span
            className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[0.6rem] font-bold text-white"
            style={{ background: "var(--bad, #ef4444)" }}
          >
            {badgeCount > 9 ? "9+" : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 top-[calc(100%+8px)] z-[300] flex max-h-[70vh] w-[340px] flex-col overflow-hidden rounded-xl border shadow-lg sm:w-[380px]"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border)" }}
        >
          <div className="flex border-b" style={{ borderColor: "var(--border)" }}>
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className="flex-1 px-2 py-2.5 text-center text-[0.72rem] font-semibold transition-colors"
                style={{
                  color: tabActual === t.key ? "var(--accent-light)" : "var(--text-muted)",
                  borderBottom: tabActual === t.key ? "2px solid var(--accent)" : "2px solid transparent",
                }}
              >
                {t.label}
                {buckets[t.key].length > 0 && <span className="ml-1 opacity-70">({buckets[t.key].length})</span>}
              </button>
            ))}
            {alertas.length > 0 && (
              <button
                type="button"
                onClick={() => setTab("riesgos")}
                title="Riesgos con la mitigación vencida"
                className="flex-1 px-2 py-2.5 text-center text-[0.72rem] font-semibold transition-colors"
                style={{
                  color: tabActual === "riesgos" ? "var(--bad)" : "var(--text-muted)",
                  borderBottom: tabActual === "riesgos" ? "2px solid var(--bad)" : "2px solid transparent",
                }}
              >
                ⚠ Riesgos <span className="opacity-70">({alertas.length})</span>
              </button>
            )}
            {vencidos.length > 0 && (
              <button
                type="button"
                onClick={() => setTab("acuerdos")}
                title="Acuerdos de Prioridades C807 vencidos de los que eres el responsable"
                className="flex-1 px-2 py-2.5 text-center text-[0.72rem] font-semibold transition-colors"
                style={{
                  color: tabActual === "acuerdos" ? "var(--bad)" : "var(--text-muted)",
                  borderBottom: tabActual === "acuerdos" ? "2px solid var(--bad)" : "2px solid transparent",
                }}
              >
                ⚠ Acuerdos <span className="opacity-70">({vencidos.length})</span>
              </button>
            )}
          </div>
          <div className="overflow-y-auto">
            {tabActual === "riesgos" ? (
              alertas.map((a) => <FilaRiesgo key={a.id} a={a} onClick={() => setOpen(false)} />)
            ) : tabActual === "acuerdos" ? (
              vencidos.map((a) => <FilaAcuerdo key={a.id} a={a} onClick={() => setOpen(false)} />)
            ) : rows.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[0.8rem] text-[var(--text-muted)]">
                Nada por aquí.
              </p>
            ) : (
              rows.map((n) => <Row key={n.key} n={n} tab={tabActual} onClick={() => setOpen(false)} />)
            )}
          </div>
        </div>
      )}
    </div>
  );
}
