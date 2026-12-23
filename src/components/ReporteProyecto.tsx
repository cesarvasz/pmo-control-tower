"use client";

// Informe de un proyecto (ProjectReportModal) a partir de su id de board: lo abre /proyectos y el tablero del
// proyecto en /tableros. Los números salen de lib/reporteProyecto.ts. Al abrirse trae de nuevo ese proyecto
// (refreshBoard) para no mostrar lo que había antes de un cambio hecho en el tablero.

import { useEffect } from "react";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { datosReporteProyecto } from "@/lib/reporteProyecto";
import ProjectReportModal from "@/components/ProjectReportModal";
import Modal from "@/components/Modal";
import { Loader } from "@/components/ui";

export default function ReporteProyecto({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const { dataTodo, refreshBoard, refreshingBoards } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  useEffect(() => { refreshBoard(boardId).catch(() => {}); }, [boardId, refreshBoard]);

  const datos = dataTodo ? datosReporteProyecto(dataTodo, boardId) : null;
  if (datos) return <ProjectReportModal {...datos} onClose={onClose} />;

  const cargando = !dataTodo || refreshingBoards.has(boardId);
  return (
    <Modal open onClose={onClose} width={420}>
      <div className="px-6 py-6 text-center text-[0.85rem] text-[var(--text-secondary)]">
        {cargando ? <Loader /> : "Este proyecto todavía no tiene datos para el informe (no está en el dashboard o no tiene entregables)."}
        <div className="mt-4">
          <button onClick={onClose} className="rounded-lg border px-4 py-1.5 text-[0.8rem] font-semibold" style={{ borderColor: "var(--border)" }}>
            Cerrar
          </button>
        </div>
      </div>
    </Modal>
  );
}
