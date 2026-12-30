"use client";

// Pestaña "CPM" de ProjectReportModal — el MISMO Status Ejecutivo PMO que la ventana del CPM (antes «Status Card»; StatusReport +
// buildStatusReportDataForBoard), acá en modo solo lectura.

import { useMemo, useState } from "react";
import { useData } from "@/context/DataContext";
import { actividadesComoFases } from "@/lib/statusActividades";
import { nombresCku } from "@/lib/responsablesCku";
import StatusReportPantalla from "@/components/StatusReportPantalla";
import { buildStatusReportDataForBoard } from "@/lib/statusReportData";
import type { ProjBoard, ProjItem } from "@/types";

export default function StatusCardTab({ board, items }: { board: ProjBoard; items: ProjItem[] }) {
  const { data } = useData();
  const [now] = useState(() => Date.now());
  // Los CKU del Directorio: su nombre sale resaltado en la columna «Responsible».
  const ckus = useMemo(() => nombresCku(data?.directorio ?? []), [data]);

  const reportData = buildStatusReportDataForBoard({
    board, items,
    baselines: data?.projItemBaselines,
    atrasoDetalles: data?.atrasoDetalles,
    alcance: data?.boardAlcance[board.id]?.alcance ?? "",
    now,
    ckus,
  });

  return (
    <div>
      <p className="mb-3 text-[0.78rem] text-[var(--text-muted)]">
        El mismo CPM del botón «🗂 CPM» del tablero, acá en solo lectura.
      </p>
      <StatusReportPantalla data={reportData} actividadesDe={(id) => actividadesComoFases(items.find((p) => p.id === id), now, ckus)} />
    </div>
  );
}
