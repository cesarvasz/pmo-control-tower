"use client";

// Ventana del Status Card de UN proyecto (el «Status Ejecutivo PMO», ver components/StatusReport.tsx y la skill /status-pdf). Se
// abre desde el tablero del proyecto (botón «Status Card»), desde Players, Portafolio y Prioridades GG, y con ?statusCard=<id> en
// cualquier página (el enlace del bot de Google Chat; ver StatusCardDesdeUrl). Reemplaza a la página /resumen-ejecutivo.
// Alcance, responsable y motivo de cada atraso se editan aquí solo si quien la abre puede «Editar valores» en el tablero del
// proyecto (Admin, su PM y el backup del PM: /api/status-card/permiso); los demás la ven en solo lectura.

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { authedFetch } from "@/lib/api";
import { splitBoardName } from "@/lib/proj";
import { GRID } from "@/lib/reportTheme";
import { buildStatusReportDataForBoard } from "@/lib/statusReportData";
import { actividadesComoFases } from "@/lib/statusActividades";
import StatusReport from "@/components/StatusReport";
import StatusReportPantalla from "@/components/StatusReportPantalla";
import { AtrasoMotivoInput, AtrasoRespReparto } from "@/components/AtrasoInlineEdit";
import { AlcanceInput } from "@/components/AlcanceInlineEdit";
import Modal from "@/components/Modal";
import { Loader } from "@/components/ui";

/** ¿Puede editar el Status Card de este proyecto? null mientras pregunta (se muestra en solo lectura). */
function usePuedeEditar(boardId: string): boolean | null {
  const [r, setR] = useState<{ boardId: string; editar: boolean } | null>(null);
  useEffect(() => {
    let vivo = true;
    authedFetch(`/api/status-card/permiso?board=${encodeURIComponent(boardId)}`, { actividad: "silenciosa" })
      .then((res) => (res.ok ? res.json() : { editar: false }))
      .then((j: { editar?: boolean }) => { if (vivo) setR({ boardId, editar: !!j.editar }); })
      .catch(() => { if (vivo) setR({ boardId, editar: false }); });
    return () => { vivo = false; };
  }, [boardId]);
  return r?.boardId === boardId ? r.editar : null;
}

const sinSuscripcion = () => () => {};

const botonCls = "rounded-lg border px-3 py-1.5 text-[0.78rem] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-60";

export default function StatusCardVentana({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const { data, refreshBoard, refreshingBoards } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  const [now] = useState(() => Date.now());
  const [errorActualizar, setErrorActualizar] = useState(false);
  const editar = usePuedeEditar(boardId);

  // Al abrirse trae de nuevo ese proyecto, para no mostrar lo que había antes de un cambio hecho en su tablero.
  useEffect(() => { refreshBoard(boardId).catch(() => {}); }, [boardId, refreshBoard]);

  const board = data?.projBoards.find((b) => b.id === boardId) ?? null;
  const items = useMemo(() => (data && board ? data.proj.filter((r) => r.boardId === board.id) : []), [data, board]);
  const reporte = useMemo(() => (data && board ? buildStatusReportDataForBoard({
    board, items, baselines: data.projItemBaselines, atrasoDetalles: data.atrasoDetalles,
    alcance: data.boardAlcance[board.id]?.alcance ?? "", now,
  }) : null), [data, board, items, now]);

  // Imprimir / PDF: no se rasteriza. Una copia 1:1 del reporte (sin los campos editables) va directo en <body>
  // (.status-print-portal); con la clase print-status-report en <html>, globals.css oculta todo lo demás y la deja como una
  // hoja A4 horizontal.
  const enNavegador = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  useEffect(() => {
    document.documentElement.classList.add("print-status-report");
    return () => document.documentElement.classList.remove("print-status-report");
  }, []);

  const actualizando = refreshingBoards.has(boardId);
  const actualizar = async () => {
    if (actualizando) return;
    setErrorActualizar(false);
    try { await refreshBoard(boardId); } catch { setErrorActualizar(true); setTimeout(() => setErrorActualizar(false), 3000); }
  };

  const { code, name } = splitBoardName(board?.name ?? "");
  const titulo = board ? (code ? `${code} · ${name}` : name) : "Status Card";

  return (
    <Modal open onClose={onClose} width={1500} label={`Status Card de ${titulo}`}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <div className="min-w-0">
          <div className="text-[0.68rem] font-bold uppercase tracking-wide text-[var(--text-muted)]">Status Card</div>
          <div className="truncate text-[0.95rem] font-semibold text-[var(--text-primary)]">{titulo}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editar === false && board && <span className="text-[0.72rem] text-[var(--text-muted)]">Solo lectura</span>}
          <button type="button" onClick={actualizar} disabled={actualizando || !board} className={botonCls}
            title="Trae de nuevo solo este proyecto" style={{ borderColor: errorActualizar ? "var(--bad)" : "var(--border)", color: errorActualizar ? "var(--bad)" : undefined }}>
            {actualizando ? "…" : errorActualizar ? "✕ Error" : "↻ Actualizar"}
          </button>
          <button type="button" onClick={() => window.print()} disabled={!reporte || items.length === 0} className={botonCls} style={{ borderColor: "var(--border)" }}>
            🖨 Imprimir / PDF
          </button>
          <button type="button" onClick={onClose} className={botonCls} style={{ borderColor: "var(--border)" }}>Cerrar</button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {!data || (!board && actualizando) ? (
          <Loader />
        ) : !board || !reporte ? (
          <p className="py-10 text-center text-[0.85rem] text-[var(--text-secondary)]">
            Este proyecto no tiene Status Card: no está en el portafolio (puede estar en On Hold).
          </p>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-[0.85rem] text-[var(--text-secondary)]">Este proyecto todavía no tiene entregables.</p>
        ) : (
          <StatusReportPantalla
            data={reporte} maxScale={1.5} borderColor={GRID}
            renderAlcance={editar ? () => <AlcanceInput boardId={board.id} /> : undefined}
            renderResp={editar ? (a) => <AtrasoRespReparto boardId={board.id} itemId={a.id} totalDias={a.diasNum} /> : undefined}
            renderMotivo={editar ? (a) => <AtrasoMotivoInput boardId={board.id} itemId={a.id} totalDias={a.diasNum} /> : undefined}
            actividadesDe={(id) => actividadesComoFases(items.find((p) => p.id === id), now)}
          />
        )}
      </div>

      {enNavegador && reporte && items.length > 0 && createPortal(
        <div className="status-print-portal"><div className="status-print-sheet" aria-hidden><StatusReport data={reporte} /></div></div>,
        document.body,
      )}
    </Modal>
  );
}
