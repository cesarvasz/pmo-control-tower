"use client";

// /prioridades — Tablero de la reunión de los lunes con Gerencia General: una pestaña por prioridad del año, con el
// MISMO diseño que el HTML de la PMO (piezas en components/prioridades/Tablero.tsx, estilos en tablero.module.css).
// Las prioridades son los objetivos del tablero Estrategia con ese «Año»; lo que tiene ligado cada una (proyectos, PML e
// iniciativas) lo arma el servidor (features/tableros/dominio/prioridades.ts). Lo calculado sale de los mismos datos que el
// Control Tower y el Status Card (lib/prioridades.ts), así que los números coinciden con esas pantallas. Lo que está en On Hold
// no cuenta (`data` ya viene sin eso). El resumen de la semana (actividades cerradas y avance real) y las metas (año, trimestre y
// semana: actividades planeadas a la fecha vs cerradas) se calculan. Los riesgos salen de la pestaña «Riesgos» de los tableros de
// los proyectos ligados (2026-12-29, /api/prioridades/riesgos). Los acuerdos todavía no tienen dónde guardarse: se muestran vacíos
// en su lugar del diseño hasta su paso.

import { useMemo, useState } from "react";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { today } from "@/lib/business";
import { buildBoardMaps } from "@/lib/players";
import { elementosPortafolio, type ElementoPortafolio } from "@/lib/portafolio";
import {
  avancePrioridad, completadasSemana, elementosDePrioridad, hitosPrioridad, metaAnual, metaSemana, metaTrimestre, pmsDePrioridad,
  resumenSemana, saludPrioridad,
} from "@/lib/prioridades";
import { buildStatusReportDataForBoard } from "@/lib/statusReportData";
import { splitBoardName } from "@/lib/proj";
import { useCarga } from "@/features/tableros/ui/comun";
import type { Prioridad, PrioridadesAnio } from "@/features/tableros/dominio/prioridades";
import type { RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";
import { hoyLocal } from "@/features/tableros/dominio/formulas";
import CpmGantt from "@/components/prioridades/CpmGantt";
import {
  ChipsProyectos, Detalle, Marco, SinCronograma, SinPrioridades, trimestreDeMeta, VistaTablero,
} from "@/components/prioridades/Tablero";
import { ErrorBox, Loader } from "@/components/ui";
import type { DashboardData } from "@/types";
import type { EnOnHold } from "@/lib/onHold";

export default function PrioridadesPage() {
  const { data, enPausa, loading, error } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  if (loading && !data) return <Loader />;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;
  return <Prioridades data={data} enPausa={enPausa} />;
}

function Prioridades({ data, enPausa }: { data: DashboardData; enPausa: EnOnHold }) {
  const [anio, setAnio] = useState<number | null>(null);
  const { data: api, error } = useCarga<PrioridadesAnio>(`/api/prioridades${anio ? `?anio=${anio}` : ""}`);
  const [elegida, setElegida] = useState<string | null>(null);
  const [hoy] = useState(today);

  // Salud y fase de cada Proyecto/PML: lo mismo que el Control Tower.
  const elementos = useMemo(() => {
    const { boardHealthMap } = buildBoardMaps(data.proj, data.projBoards, data.projItemBaselines);
    return elementosPortafolio(data, boardHealthMap);
  }, [data]);

  if (error) return <ErrorBox msg={error} />;
  if (!api) return <Loader />;

  const prioridad = api.prioridades.find((p) => p.id === elegida) ?? api.prioridades[0] ?? null;
  const anioTablero = api.anio ?? hoy.getFullYear();
  const enOnHold = new Set([
    ...enPausa.proyectos.map((b) => splitBoardName(b.name).code.toUpperCase()).filter(Boolean),
    ...enPausa.pml.map((r) => r.id),
  ]);

  return (
    <Marco
      anio={anioTablero}
      titulo={prioridad?.nombre ?? `Prioridades GG ${anioTablero}`}
      pestanas={api.prioridades}
      elegida={prioridad?.id ?? null}
      onElegir={setElegida}
      anios={api.anios}
      onAnio={(a) => { setAnio(a); setElegida(null); }}
      corte={new Date(data.fetchedAt)}
    >
      {prioridad
        ? <VistaPrioridad key={prioridad.id} p={prioridad} anio={anioTablero} data={data} elementos={elementos} enOnHold={enOnHold} hoy={hoy} />
        : <SinPrioridades anio={anioTablero} />}
    </Marco>
  );
}

function VistaPrioridad({ p, anio, data, elementos, enOnHold, hoy }: {
  p: Prioridad; anio: number; data: DashboardData; elementos: ElementoPortafolio[]; enOnHold: Set<string>; hoy: Date;
}) {
  const ligados = elementosDePrioridad(p, elementos);
  const urlRiesgos = p.proyectos.length ? `/api/prioridades/riesgos?proyectos=${encodeURIComponent(p.proyectos.join(","))}` : "";
  const cargaRiesgos = useCarga<{ riesgos: RiesgoPrioridad[] }>(urlRiesgos);
  const riesgos = !urlRiesgos ? [] : cargaRiesgos.data?.riesgos ?? (cargaRiesgos.error ? [] : null);
  const [hoyIso] = useState(hoyLocal);
  const { pms, deLoLigado } = pmsDePrioridad(p.pm, ligados.elementos);
  const hitos = hitosPrioridad(ligados.elementos, data.proj, hoy);
  const resumen = resumenSemana(completadasSemana(ligados.elementos, data.proj, hoy), avancePrioridad(ligados.elementos, data.proj, hoy));
  const trimestre = trimestreDeMeta(anio, hoy);
  const metas = {
    anual: metaAnual(ligados.elementos, data.proj, anio, hoy),
    trimestre: metaTrimestre(ligados.elementos, data.proj, anio, trimestre, hoy),
    semana: metaSemana(ligados.elementos, data.proj, hoy),
  };
  return (
    <VistaTablero
      sponsor={p.sponsor}
      pms={pms}
      pmDeLoLigado={deLoLigado}
      salud={saludPrioridad(ligados.elementos)}
      resumen={resumen}
      metas={metas}
      anio={anio}
      trimestre={trimestre}
      hitos={hitos}
      riesgos={riesgos}
      hoyIso={hoyIso}
      cpm={<Cpm proyectos={ligados.elementos.filter((e) => e.tipo === "proyecto")} data={data} />}
      detalle={(
        <Detalle
          proyectos={p.proyectos} pml={p.pml} iniciativasSinProyecto={p.iniciativasSinProyecto}
          elementos={ligados.elementos} faltantes={ligados.faltantes} enOnHold={enOnHold}
        />
      )}
    />
  );
}

/** CPM del proyecto elegido: el mismo cronograma del Status Card. Con varios proyectos ligados, se elige con chips. */
function Cpm({ proyectos, data }: { proyectos: ElementoPortafolio[]; data: DashboardData }) {
  const [elegido, setElegido] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const e = proyectos.find((x) => x.id === elegido) ?? proyectos[0] ?? null;
  const board = e ? data.projBoards.find((b) => b.id === e.id) : undefined;

  const reporte = useMemo(() => (board ? buildStatusReportDataForBoard({
    board, items: data.proj.filter((it) => it.boardId === board.id),
    baselines: data.projItemBaselines, atrasoDetalles: data.atrasoDetalles,
    alcance: data.boardAlcance[board.id]?.alcance ?? "", now,
  }) : null), [board, data, now]);

  if (!e || !reporte) return <SinCronograma />;
  return (
    <>
      <ChipsProyectos proyectos={proyectos} elegido={e.id} onElegir={setElegido} />
      <CpmGantt phases={reporte.phases} hoy={reporte.today} boardId={e.id} />
    </>
  );
}
