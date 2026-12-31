// SOLO SERVIDOR. Datos de la vista PÚBLICA de una prioridad (/prioridad/<nombre>, 2026-12-29, decisión del usuario: otra plataforma
// la enlaza por el nombre y se abre sin sesión). Son los MISMOS cálculos que /prioridades (lib/prioridades.ts y el cronograma del
// Status Card), hechos aquí con el dashboard que arma el servidor, para que el navegador reciba solo esa prioridad (unos KB) en
// vez del portafolio completo (~4 MB). Se ven TODAS las prioridades (no hay usuario): el enlace es la llave. Aquí solo se lee; los
// acuerdos se registran y cierran por /api/prioridad-publica/acuerdos.
//
// El dashboard se arma como /api/dashboard (la copia del Single Fetch + lo guardado en Supabase + On Hold fuera), sin sincronizar
// bases (eso lo sigue haciendo /api/dashboard cuando alguien abre la app) y sin lo que esta vista no usa (NPS, atribuciones,
// Metodología). Las cuentas usan la fecha de Guatemala aunque el servidor corra en UTC (ver ahoraGuatemalaLocal).

import { conCache, MINUTO } from "@/lib/cacheServidor";
import { fetchDashboardRaw } from "@/lib/fuentes";
import { getAtrasoDetalles, getBoardAlcances, getClases, getOnHold, getProjItemBaselines, getReqBaselines } from "@/lib/store";
import { buildDashboardData } from "@/lib/dashboardData";
import { aplicarOnHold } from "@/lib/onHold";
import { buildBoardMaps } from "@/lib/players";
import { elementosPortafolio } from "@/lib/portafolio";
import {
  avanceVsPlanPrioridad, cerradosEnTiempoSemana, elementosDePrioridad, hitosPrioridad, metasKpiDe, pmsDePrioridad, prioridadesConClaseA, riesgosDeLigados,
  riesgosSemana, saludPrioridad, sinAtrasosComoCien,
} from "@/lib/prioridades";
import { buildStatusReportDataForBoard } from "@/lib/statusReportData";
import { leerPrioridades } from "@/features/tableros/datos/prioridades";
import { riesgosDeProyectos } from "@/features/tableros/datos/riesgos";
import { listarAcuerdos } from "@/features/tableros/datos/acuerdos";
import { VER_TODAS, type Prioridad, type PrioridadesAnio } from "@/features/tableros/dominio/prioridades";
import {
  ahoraGuatemalaLocal, buscarPrioridadPorNombre, fechasAGuatemala, isoLocal, slugPrioridad,
  type CpmPublico, type ResultadoVistaPublica, type VistaPublica,
} from "@/lib/prioridadPublica";
import type { DashboardData } from "@/types";

/** Copias en memoria: hasta 1 min se entregan tal cual; hasta 10 min, al instante y se renuevan en segundo plano. Así abrir una
 *  prioridad (o pasar de una a otra en la reunión) es inmediato, y un enlace muy visitado no rearma nada más de una vez por minuto. */
const COPIA = { frescoMs: MINUTO, vigenteMs: 10 * MINUTO } as const;

async function armarDashboard(): Promise<DashboardData> {
  const [raw, baselines, projItemBaselines, atrasoDetalles, boardAlcance, onHold, clases] = await Promise.all([
    fetchDashboardRaw(), getReqBaselines(), getProjItemBaselines(), getAtrasoDetalles(), getBoardAlcances(), getOnHold(), getClases(),
  ]);
  return aplicarOnHold(buildDashboardData({ ...raw, baselines, projItemBaselines, atrasoDetalles, boardAlcance, onHold, clases }));
}

const dashboard = () => conCache({ clave: "prioridad-publica:dashboard", ...COPIA, traer: armarDashboard });

/** Las prioridades de un año (null = el año por defecto), todas: la vista pública no tiene usuario. */
const prioridadesDe = (anio: number | null) =>
  conCache<PrioridadesAnio>({ clave: `prioridad-publica:prioridades:${anio ?? "defecto"}`, ...COPIA, traer: () => leerPrioridades(anio, null, VER_TODAS) });

/** Salud y fase de cada Proyecto/PML: lo mismo que el Control Tower (y que /prioridades). */
function elementosDe(data: DashboardData) {
  const { boardHealthMap } = buildBoardMaps(data.proj, data.projBoards, data.projItemBaselines);
  return sinAtrasosComoCien(elementosPortafolio(data, boardHealthMap), boardHealthMap, data.proj);
}

/** Las prioridades de un año que se muestran: solo las que tienen algún proyecto Clase A (2026-12-30, como en /prioridades). */
async function prioridadesVisiblesDe(anio: number | null): Promise<PrioridadesAnio> {
  const [lista, data] = await Promise.all([prioridadesDe(anio), dashboard()]);
  return { ...lista, prioridades: prioridadesConClaseA(lista.prioridades, elementosDe(data)) };
}

/** Lo que pinta la vista, con las mismas cuentas que VistaPrioridad de /prioridades. */
async function armarVista(p: Prioridad): Promise<VistaPublica> {
  // Los riesgos se piden a la vez que el dashboard, de todos los proyectos ligados; después quedan solo los de los que cuentan.
  const [data, riesgosLigados] = await Promise.all([dashboard(), riesgosDeProyectos(p.proyectos)]);
  const ahora = ahoraGuatemalaLocal();
  const hoy = new Date(ahora);
  hoy.setHours(0, 0, 0, 0);

  const elementos = elementosDe(data);
  const ligados = elementosDePrioridad(p, elementos).elementos;
  const riesgos = riesgosDeLigados(riesgosLigados, ligados);
  const { pms, deLoLigado } = pmsDePrioridad(p.pm, ligados);

  // El CPM de cada proyecto ligado: el cronograma del Status Card, solo fases y entregables (lo que dibuja CpmGantt).
  const cpm: CpmPublico[] = ligados.filter((e) => e.tipo === "proyecto").flatMap((e) => {
    const board = data.projBoards.find((b) => b.id === e.id);
    if (!board) return [];
    const reporte = buildStatusReportDataForBoard({
      board, items: data.proj.filter((it) => it.boardId === board.id),
      baselines: data.projItemBaselines, atrasoDetalles: data.atrasoDetalles,
      alcance: data.boardAlcance[board.id]?.alcance ?? "", now: ahora.getTime(),
    });
    return [{ id: e.id, codigo: e.codigo, nombre: e.nombre, phases: reporte.phases.filter((f) => f.indent < 2), hoy: reporte.today }];
  });

  return fechasAGuatemala({
    prioridad: { id: p.id, nombre: p.nombre, corto: p.corto, anio: p.anio },
    sponsor: p.sponsor,
    pms,
    pmDeLoLigado: deLoLigado,
    salud: saludPrioridad(ligados),
    ligados: ligados.map((e) => ({
      tipo: e.tipo, codigo: e.codigo, nombre: e.nombre, pm: e.pm, clase: e.clase, evm: e.healthIndex, fase: e.fase, completo: e.completo,
    })),
    avance: avanceVsPlanPrioridad(ligados, data.proj),
    resumen: { cerradosEnTiempo: cerradosEnTiempoSemana(ligados, data.proj, hoy), riesgos: riesgosSemana(riesgos, isoLocal(hoy)) },
    metas: metasKpiDe(p.corto, p.anio),
    hitos: hitosPrioridad(ligados, data.proj, hoy),
    riesgos,
    hoyIso: isoLocal(hoy),
    cpm,
    generadoAt: new Date().toISOString(),
  });
}

/** La vista de la prioridad que nombra el enlace. Sin `anio`, se busca en el año por defecto y, si no está, en los demás (del más
 *  nuevo al más viejo): así el mismo enlace sigue sirviendo al cambiar de año si la prioridad conserva su nombre. */
export async function vistaPublicaDePrioridad(texto: string, anio: number | null): Promise<ResultadoVistaPublica> {
  // El dashboard es lo más lento: se empieza a armar ya, a la vez que se busca la prioridad (la copia une las dos llamadas).
  dashboard().catch(() => { /* el error, si lo hay, sale al armar la vista */ });

  const lista = await prioridadesVisiblesDe(anio);
  let busqueda = buscarPrioridadPorNombre(lista.prioridades, texto);
  if (!busqueda.prioridad && busqueda.motivo === "no-existe" && anio === null) {
    for (const otro of lista.anios.filter((a) => a !== lista.anio)) {
      const enOtro = buscarPrioridadPorNombre((await prioridadesVisiblesDe(otro)).prioridades, texto);
      if (enOtro.prioridad) { busqueda = enOtro; break; }
    }
  }

  if (!busqueda.prioridad) {
    return {
      tipo: "no-encontrada", texto, motivo: busqueda.motivo, anio: lista.anio,
      opciones: busqueda.opciones.map((p) => ({ nombre: p.nombre, corto: p.corto, slug: slugPrioridad(p.corto || p.nombre) })),
    };
  }
  const p = busqueda.prioridad;
  // Los acuerdos se editan desde la vista: siempre de la base (una consulta), nunca de la copia de la vista. La clave lleva la
  // versión de la forma de VistaPublica (2 = con metaSemana; 3 = resumen en números y solo Clase A, 2026-12-30; 4–6 = metas «numero» y «monto» y sus datos, 2026-12-31): una copia vieja
  // en memoria no llega a la página nueva.
  const [vista, acuerdos] = await Promise.all([
    conCache({ clave: `prioridad-publica:vista:v7:${p.id}`, ...COPIA, traer: () => armarVista(p) }),
    listarAcuerdos(p.id),
  ]);
  return { tipo: "ok", vista, acuerdos };
}
