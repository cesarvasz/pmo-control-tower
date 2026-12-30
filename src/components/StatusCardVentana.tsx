"use client";

// Ventana del CPM de UN proyecto (hasta el 2026-12-30 se llamaba «Status Card»; es el «Status Ejecutivo PMO», ver
// components/StatusReport.tsx y la skill /status-pdf). Se abre desde el tablero del proyecto (botón «CPM»), desde Players y
// Prioridades, y con ?statusCard=<id> en cualquier página (el enlace del bot de Google Chat; ver StatusCardDesdeUrl).
// Reemplaza a la página /resumen-ejecutivo. Desde el 2026-12-29 es solo lectura: el CPM simplificado (encabezado + línea de
// tiempo) ya no lleva Alcance ni Causas de atraso, que eran lo que se editaba aquí. Desde el 2026-12-30 lleva la columna
// Responsible, con los CKU resaltados (los nombres del Directorio cuyo Role incluye CKU).

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { splitBoardName } from "@/lib/proj";
import { GRID } from "@/lib/reportTheme";
import { buildStatusReportDataForBoard } from "@/lib/statusReportData";
import { actividadesComoFases } from "@/lib/statusActividades";
import { nombresCku } from "@/lib/responsablesCku";
import StatusReport from "@/components/StatusReport";
import StatusReportPantalla from "@/components/StatusReportPantalla";
import Modal from "@/components/Modal";
import { Loader } from "@/components/ui";

const sinSuscripcion = () => () => {};

const botonCls = "rounded-lg border px-3 py-1.5 text-[0.78rem] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-60";

export default function StatusCardVentana({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const { data, refreshBoard, refreshingBoards } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  const [now] = useState(() => Date.now());
  const [errorActualizar, setErrorActualizar] = useState(false);

  // Al abrirse trae de nuevo ese proyecto, para no mostrar lo que había antes de un cambio hecho en su tablero.
  useEffect(() => { refreshBoard(boardId).catch(() => {}); }, [boardId, refreshBoard]);

  const board = data?.projBoards.find((b) => b.id === boardId) ?? null;
  const items = useMemo(() => (data && board ? data.proj.filter((r) => r.boardId === board.id) : []), [data, board]);
  // Los CKU del Directorio: su nombre sale resaltado en la columna «Responsible».
  const ckus = useMemo(() => nombresCku(data?.directorio ?? []), [data]);
  const reporte = useMemo(() => (data && board ? buildStatusReportDataForBoard({
    board, items, baselines: data.projItemBaselines, atrasoDetalles: data.atrasoDetalles,
    alcance: data.boardAlcance[board.id]?.alcance ?? "", now, ckus,
  }) : null), [data, board, items, now, ckus]);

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
  const titulo = board ? (code ? `${code} · ${name}` : name) : "CPM";

  return (
    <Modal open onClose={onClose} width={1500} label={`CPM de ${titulo}`}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-3" style={{ borderColor: "var(--border)" }}>
        <div className="min-w-0">
          <div className="text-[0.68rem] font-bold uppercase tracking-wide text-[var(--text-muted)]">CPM</div>
          <div className="truncate text-[0.95rem] font-semibold text-[var(--text-primary)]">{titulo}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            Este proyecto no tiene CPM: no está en el portafolio (puede estar en On Hold).
          </p>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-[0.85rem] text-[var(--text-secondary)]">Este proyecto todavía no tiene entregables.</p>
        ) : (
          <StatusReportPantalla
            data={reporte} maxScale={1.5} borderColor={GRID}
            actividadesDe={(id) => actividadesComoFases(items.find((p) => p.id === id), now, ckus)}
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
