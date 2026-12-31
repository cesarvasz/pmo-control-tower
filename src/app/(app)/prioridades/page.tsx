"use client";

// /prioridades — Tablero de la reunión de los lunes con Gerencia General: una pestaña por prioridad del año, con el
// MISMO diseño que el HTML de la PMO (piezas en components/prioridades/Tablero.tsx, estilos en tablero.module.css).
// Las prioridades son los objetivos del tablero Estrategia con ese «Año»; lo que tiene ligado cada una (proyectos, PML e
// iniciativas) lo arma el servidor (features/tableros/dominio/prioridades.ts). Lo calculado sale de los mismos datos que el
// Control Tower y el Status Card (lib/prioridades.ts), así que los números coinciden con esas pantallas. Lo que está en On Hold
// no cuenta (`data` ya viene sin eso), y desde el 2026-12-30 solo cuentan los Proyectos de Clase A (cuentaEnPrioridad, pedido del
// usuario). El resumen de la semana (2026-12-30: actividades e hitos cerrados a tiempo, riesgos vencidos y cerrados a tiempo) y el
// Avance vs Plan (el del Status Card) se calculan. Las metas del año, del trimestre y el Beneficio $ son KPIs de negocio: por ahora
// datos fijos (ver METAS_KPI_PROVISIONALES). Los riesgos salen de la pestaña «Riesgos» de los tableros de los proyectos ligados (2026-12-29,
// /api/prioridades/riesgos, en todos sus estados). Los acuerdos se registran en la reunión y se guardan en la app
// (2026-12-29, /api/prioridades/acuerdos; reglas en features/tableros/dominio/acuerdos.ts). Cada Sponsor ve solo sus prioridades;
// todas, quien tiene la acción prioridades_ver_todas (Admin siempre). Lo filtra el servidor (2026-12-29).

import { useMemo, useState } from "react";
import { useDashboardEnVivo, useData } from "@/context/DataContext";
import { today } from "@/lib/business";
import { buildBoardMaps } from "@/lib/players";
import { elementosPortafolio, type ElementoPortafolio } from "@/lib/portafolio";
import { conNumero, numeroPrioridad, ordenarPorNumero, prioridadesConClaseA, sinAtrasosComoCien } from "@/lib/prioridades";
import {
  avanceVsPlanPrioridad, cerradosEnTiempoSemana, elementosDePrioridad, hitosPrioridad, metasKpiDe, pmsDePrioridad, riesgosSemana,
  saludPrioridad,
} from "@/lib/prioridades";
import { buildStatusReportDataForBoard } from "@/lib/statusReportData";
import { conActividad } from "@/lib/actividad";
import { enviar, useCarga } from "@/features/tableros/ui/comun";
import { EVENTO_ACUERDOS_CAMBIARON, type AcuerdosPrioridad, type CierreAcuerdo, type DatosAcuerdo } from "@/features/tableros/dominio/acuerdos";
import type { Prioridad, PrioridadesAnio } from "@/features/tableros/dominio/prioridades";
import type { RiesgoPrioridad } from "@/features/tableros/dominio/riesgos";
import { hoyLocal } from "@/features/tableros/dominio/formulas";
import CpmGantt from "@/components/prioridades/CpmGantt";
import {
  Acuerdos, ChipsProyectos, Marco, SinCronograma, SinPrioridades, trimestreDeMeta, VistaTablero,
} from "@/components/prioridades/Tablero";
import { ErrorBox, Loader } from "@/components/ui";
import type { DashboardData } from "@/types";

export default function PrioridadesPage() {
  const { data, loading, error } = useData();
  useDashboardEnVivo(); // al día con los cambios de otros usuarios (avisos en vivo)
  if (loading && !data) return <Loader />;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;
  return <Prioridades data={data} />;
}

/** ?prioridad=<id>: el enlace de la campanita (un acuerdo vencido) abre esa prioridad, en su año. Se lee una vez al abrir (sin
 *  useSearchParams, que obligaría a envolver la página en Suspense). Esta parte solo se monta en el navegador. */
const prioridadDeUrl = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("prioridad"));

function Prioridades({ data }: { data: DashboardData }) {
  const [desdeUrl] = useState(prioridadDeUrl);
  const [anio, setAnio] = useState<number | null>(null);
  const consulta = anio ? `?anio=${anio}` : desdeUrl ? `?prioridad=${encodeURIComponent(desdeUrl)}` : "";
  const { data: api, error } = useCarga<PrioridadesAnio>(`/api/prioridades${consulta}`);
  const [elegida, setElegida] = useState<string | null>(desdeUrl);
  const [hoy] = useState(today);

  // Salud y fase de cada Proyecto/PML: lo mismo que el Control Tower.
  const elementos = useMemo(() => {
    const { boardHealthMap } = buildBoardMaps(data.proj, data.projBoards, data.projItemBaselines);
    return sinAtrasosComoCien(elementosPortafolio(data, boardHealthMap), boardHealthMap, data.proj);
  }, [data]);

  if (error) return <ErrorBox msg={error} />;
  if (!api) return <Loader />;

  // Solo las prioridades con algún proyecto Clase A (2026-12-30, pedido del usuario), con el número de su proyecto delante y
  // ordenadas de menor a mayor por ese número (2026-12-31: «2701 - Simplificar Backoffice»).
  const numeroDe = (p: Prioridad) => numeroPrioridad(elementosDePrioridad(p, elementos).elementos);
  const visibles = ordenarPorNumero(prioridadesConClaseA(api.prioridades, elementos), numeroDe);
  const prioridad = visibles.find((p) => p.id === elegida) ?? visibles[0] ?? null;
  const pestanas = visibles.map((p) => ({ ...p, corto: conNumero(p.corto || p.nombre, numeroDe(p)), nombre: conNumero(p.nombre, numeroDe(p)) }));
  const anioTablero = api.anio ?? hoy.getFullYear();

  return (
    <Marco
      anio={anioTablero}
      titulo={prioridad ? conNumero(prioridad.nombre, numeroDe(prioridad)) : `Prioridades C807 ${anioTablero}`}
      pestanas={pestanas}
      elegida={prioridad?.id ?? null}
      onElegir={setElegida}
      anios={api.anios}
      onAnio={(a) => { setAnio(a); setElegida(null); }}
    >
      {prioridad
        ? <VistaPrioridad key={prioridad.id} p={prioridad} anio={anioTablero} data={data} elementos={elementos} hoy={hoy} />
        : <SinPrioridades anio={anioTablero} soloSponsor={api.soloSponsor} />}
    </Marco>
  );
}

function VistaPrioridad({ p, anio, data, elementos, hoy }: {
  p: Prioridad; anio: number; data: DashboardData; elementos: ElementoPortafolio[]; hoy: Date;
}) {
  const ligados = elementosDePrioridad(p, elementos);
  const proyectos = ligados.elementos.filter((e) => e.tipo === "proyecto");
  // Solo los riesgos de los proyectos que cuentan (Clase A).
  const codigos = proyectos.map((e) => e.codigo).join(",");
  const urlRiesgos = codigos ? `/api/prioridades/riesgos?proyectos=${encodeURIComponent(codigos)}` : "";
  const cargaRiesgos = useCarga<{ riesgos: RiesgoPrioridad[] }>(urlRiesgos);
  const riesgos = !urlRiesgos ? [] : cargaRiesgos.data?.riesgos ?? (cargaRiesgos.error ? [] : null);
  const [hoyIso] = useState(hoyLocal);
  const cargaAcuerdos = useCarga<AcuerdosPrioridad>(`/api/prioridades/acuerdos?prioridad=${encodeURIComponent(p.id)}`);
  // Guardar y volver a leer cuentan como UN guardado en el aviso de actividad. La campanita de esta ventana se entera por el
  // evento (los avisos en vivo no recargan la pestaña que hizo el cambio). Cada uno devuelve la nota de lo que pasó en el tablero
  // del proyecto (2026-12-30: el acuerdo también es un item «Acuerdo» de su tablero).
  const agregarAcuerdo = (d: DatosAcuerdo) => conActividad("guardado", async () => {
    const r = await enviar<{ nota?: string | null }>("/api/prioridades/acuerdos", "POST", { prioridadId: p.id, ...d }, { actividad: "silenciosa" });
    window.dispatchEvent(new Event(EVENTO_ACUERDOS_CAMBIARON));
    await cargaAcuerdos.recargar();
    return r.nota ?? null;
  });
  const cerrarAcuerdo = (id: string, estado: CierreAcuerdo) => conActividad("guardado", async () => {
    const r = await enviar<{ nota?: string | null }>("/api/prioridades/acuerdos", "PATCH", { id, estado }, { actividad: "silenciosa" });
    window.dispatchEvent(new Event(EVENTO_ACUERDOS_CAMBIARON));
    await cargaAcuerdos.recargar();
    return r.nota ?? null;
  });
  const { pms, deLoLigado } = pmsDePrioridad(p.pm, ligados.elementos);
  const hitos = hitosPrioridad(ligados.elementos, data.proj, hoy);
  const resumen = {
    cerradosEnTiempo: cerradosEnTiempoSemana(ligados.elementos, data.proj, hoy),
    riesgos: riesgos ? riesgosSemana(riesgos, hoyIso) : null,
  };
  const trimestre = trimestreDeMeta(anio, hoy);
  return (
    <VistaTablero
      sponsor={p.sponsor}
      pms={pms}
      pmDeLoLigado={deLoLigado}
      salud={saludPrioridad(ligados.elementos)}
      avance={avanceVsPlanPrioridad(ligados.elementos, data.proj)}
      resumen={resumen}
      metas={metasKpiDe(p.corto, anio)}
      anio={anio}
      trimestre={trimestre}
      hitos={hitos}
      riesgos={riesgos}
      hoyIso={hoyIso}
      acuerdos={
        <Acuerdos
          acuerdos={cargaAcuerdos.data?.acuerdos ?? null}
          error={cargaAcuerdos.error}
          responsables={cargaAcuerdos.data?.responsables ?? []}
          proyectos={proyectos}
          puedeEditar={!!cargaAcuerdos.data?.puedeEditar}
          hoyIso={hoyIso}
          onAgregar={agregarAcuerdo}
          onCerrar={cerrarAcuerdo}
        />
      }
      cpm={<Cpm proyectos={proyectos} data={data} />}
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
