"use client";

// /cpm — el Status Card (encabezado y línea de tiempo) de los proyectos que el usuario puede ver (2026-12-29). Qué ve cada quien lo
// decide el servidor (/api/cpm, features/tableros/datos/cpm.ts): Admin, todos; Sponsor, los proyectos de sus prioridades completos;
// CKU, solo los entregables donde es el Responsable. Aquí solo se elige el proyecto y se dibuja el mismo Status Card de la ventana
// (solo lectura), con los items que le toquen. Los datos del dashboard vienen completos para cualquier sesión (como en Players): el
// recorte es de pantalla, no una barrera de datos. Se usa `dataCompleto` (sin el recorte del rol Sponsor de DataContext): qué
// proyectos ve lo decide el servidor, y un Sponsor que además es Responsable de entregables de otros proyectos debe verlos.
// Donde ve solo sus entregables, la Fase 3 se abre aunque tenga uno solo (siempreEntregables): si no, no se ve el entregable.

import { useMemo, useState } from "react";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { splitBoardName } from "@/lib/proj";
import { GRID } from "@/lib/reportTheme";
import { buildStatusReportDataForBoard } from "@/lib/statusReportData";
import { actividadesComoFases } from "@/lib/statusActividades";
import { nombresCku } from "@/lib/responsablesCku";
import StatusReportPantalla from "@/components/StatusReportPantalla";
import { ErrorBox, Loader } from "@/components/ui";
import { useCarga } from "@/features/tableros/ui/comun";
import { itemsVisiblesCpm, type AlcanceCpm } from "@/features/tableros/dominio/cpm-vista";

export default function CpmPage() {
  const { dataCompleto: data } = useData();
  useDashboardEnVivo();
  const { data: alcance, error } = useCarga<AlcanceCpm>("/api/cpm");
  const [elegido, setElegido] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  // Los proyectos que ve, en el orden del dashboard; los que están On Hold no vienen en `data`.
  const lista = useMemo(() => {
    if (!data || !alcance) return [];
    const por = new Map(alcance.proyectos.map((p) => [p.boardId, p]));
    return data.projBoards
      .filter((b) => alcance.todas || por.has(b.id))
      .map((b) => ({ board: b, permiso: por.get(b.id) ?? { boardId: b.id, codigo: "", completo: true, entregables: [] }, ...splitBoardName(b.name) }));
  }, [data, alcance]);

  const actual = lista.find((x) => x.board.id === elegido) ?? lista[0] ?? null;
  const items = useMemo(
    () => (data && actual ? itemsVisiblesCpm(data.proj.filter((it) => it.boardId === actual.board.id), actual.permiso) : []),
    [data, actual],
  );
  // Los CKU del Directorio: su nombre sale resaltado en la columna «Responsible».
  const ckus = useMemo(() => nombresCku(data?.directorio ?? []), [data]);
  const reporte = useMemo(() => (data && actual ? buildStatusReportDataForBoard({
    board: actual.board, items, baselines: data.projItemBaselines, atrasoDetalles: data.atrasoDetalles,
    alcance: data.boardAlcance[actual.board.id]?.alcance ?? "", now, siempreEntregables: !actual.permiso.completo, ckus,
  }) : null), [data, actual, items, now, ckus]);

  if (error) return <ErrorBox msg={error} />;
  if (!data || !alcance) return <Loader />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-[var(--text-primary)]">CPM</h1>
        <p className="text-[0.8rem] text-[var(--text-muted)]">
          {alcance.todas ? "Todos los proyectos."
            : "Tus proyectos: los de tus prioridades completos y, en los demás, solo los entregables que tienes a tu cargo."}
        </p>
      </div>

      {lista.length === 0 ? (
        <p className="py-10 text-center text-[0.85rem] text-[var(--text-secondary)]">
          No tienes proyectos ni entregables a tu cargo por ahora.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {lista.map((x) => {
              const on = x.board.id === actual?.board.id;
              return (
                <button key={x.board.id} type="button" aria-pressed={on} title={x.name} onClick={() => setElegido(x.board.id)}
                  className="rounded-full border px-3 py-1 text-[0.78rem] font-semibold transition-colors"
                  style={{ borderColor: on ? "var(--accent)" : "var(--border)", background: on ? "var(--bg-accent-soft)" : undefined, color: on ? "var(--accent-light)" : "var(--text-secondary)" }}>
                  {x.code || x.name}
                  {!x.permiso.completo && <span className="ml-1.5 text-[0.7rem] font-normal">· {x.permiso.entregables.length > 1 ? "mis entregables" : "mi entregable"}</span>}
                </button>
              );
            })}
          </div>

          {actual && (
            <div className="text-[0.9rem] font-semibold text-[var(--text-primary)]">
              {actual.code ? `${actual.code} · ${actual.name}` : actual.name}
            </div>
          )}

          {!reporte || items.length === 0 ? (
            <p className="py-10 text-center text-[0.85rem] text-[var(--text-secondary)]">Este proyecto no tiene entregables para mostrar.</p>
          ) : (
            <StatusReportPantalla data={reporte} maxScale={1.5} borderColor={GRID}
              actividadesDe={(id) => actividadesComoFases(items.find((p) => p.id === id), now, ckus)} />
          )}
        </>
      )}
    </div>
  );
}
