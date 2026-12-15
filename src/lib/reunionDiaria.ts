// src/lib/reunionDiaria.ts
// Reunión Diaria PMO (/reunion-diaria): arma el informe del día con lo que ya tiene la app.
//  · Quién informa — quien tiene la semana en la rotación de Buenas noticias (lib/buenasNoticias.ts); un día
//    puede cubrirlo un backup (se guarda por día en reunion_diaria.informa).
//  · Indicadores críticos — los MISMOS números y colores que las tarjetas del Control Tower (ver
//    lib/controlTower.ts): EVM · PMO, Calidad de Entregas, Cumplimiento de Entrega, NPS, Beneficio
//    confirmado (ROI) y VPA Actions atrasadas. El Estado dice Cumplido / Incumplido contra la meta.
//  · Prioridades (2026-12-03) — cada una se enlaza a un Proyecto o PML: PM = el de ese proyecto; % Avance sale de
//    los datos si no se escribe; Estado = el que elige quien la agrega (el de la PRIORIDAD, no la salud del
//    proyecto); Plan de Acción a mano. Debajo del título, los entregables atrasados del proyecto (2026-12-04).
//  · Atascos — Proyecto · Días · Atasco · Plan de Acción (2026-12-04). Los automáticos salen del Radar de Atascos
//    (entregables de Fase 3 atrasados, ver buildDelayRadar): Atasco = el motivo de Causas de atraso y Proyecto = el
//    entregable con su ID del tablero; su Plan de Acción lo sugiere la app y el PMO lo puede reescribir (se guarda
//    por proyecto en reunion_planes_atasco). Se suman los que el PMO agrega a mano.
// Las filas escritas a mano siguen de un día al otro hasta «Completarlas» (desde ese día ya no salen; los días
// anteriores las siguen mostrando). «Eliminar» las borra del todo (para lo que se agregó por error).
// Al «Cerrar reunión» se guarda el informe completo (InformeReunion) como foto del día.
// Módulo PURO (cliente/servidor); la persistencia está en lib/store.ts y /api/reunion-diaria.

import type { DashboardData, ProjItem, ReqItem } from "@/types";
import { businessDays, fmtMoney, mondayOfWeek, parseYMD, today, ymd } from "@/lib/business";
import { calcEntregaStatsRaw, calcReprocesoStatsRaw } from "@/lib/dashboard";
import {
  avanceRoi, conteoVpaActions, evmDelEquipo, evmQueAfectan, META_CONFIRMACION_ROI_ANUAL, metaRoiALaFecha, tonoAvanceRoi, tonoEntregas,
  UMBRAL_ENTREGAS, vpaActionsVisibles, type EvmQueAfecta,
} from "@/lib/controlTower";
import { FUENTES_EVM, healthStatusFromIndex, VEM_THRESHOLDS, type HealthStatus } from "@/lib/health";
import { npsCfg } from "@/lib/nps";
import { isHoliday } from "@/lib/holidays";
import { buildDelayRadar, buildPortfolioRows, type DelayRadarRow } from "@/lib/portfolioSummary";
import { buildProjectSummary } from "@/lib/projSummary";
import { splitBoardName } from "@/lib/proj";

// ── Filas que escribe el PMO (tabla reunion_items) ─────────────────────────

/** «Necesito ayuda» se quitó del informe (2026-11-30): las filas viejas de ese tipo se ignoran. */
export type TipoItem = "prioridad" | "atasco";
export const TIPOS_ITEM: readonly TipoItem[] = ["prioridad", "atasco"];

export interface EnlacePrioridad { tipo: "proyecto" | "pml"; id: string }

export interface DatosPrioridad {
  titulo: string;
  /** El PM del Proyecto/PML enlazado al guardarla. En pantalla manda el PM de hoy del enlace; este solo se usa si
   *  el enlace ya no existe. */
  owner: string;
  /** Proyecto (board) o PML al que apunta (obligatorio desde 2026-12-03); de ahí salen el Owner y el % Avance. */
  enlace: EnlacePrioridad | null;
  /** El Estado de la PRIORIDAD (no la salud del proyecto): siempre a mano. */
  estado: string;
  /** Escrito a mano: si viene, manda sobre el % del enlace; vacío (null), se usa el automático. */
  avance: number | null;
  /** «Plan de Acción». */
  detalle: string;
}

/** Los estados que se eligen para una prioridad (a mano: es el estado de la prioridad, no el del proyecto). */
export const ESTADOS_PRIORIDAD = ["On Track", "At Risk", "Off Track", "En curso", "Bloqueado", "Completado"] as const;

export interface DatosAtasco {
  atasco: string;
  proyecto: string;
  /** El entregable atascado (texto libre; con su ID del tablero si se conoce). */
  entregable: string;
  /** «YYYY-MM-DD» o "" — de aquí salen los Días (ya no es columna del informe). */
  desde: string;
  accion: string;
}

export interface DatosPorTipo { prioridad: DatosPrioridad; atasco: DatosAtasco }

export interface ReunionItem<T extends TipoItem = TipoItem> {
  id: string;
  tipo: T;
  datos: DatosPorTipo[T];
  orden: number;
  /** ISO de cuándo se marcó «Completada»; null = sigue en la lista. */
  cerradoAt: string | null;
  /** Quién la completó (correo). */
  cerradoPor: string | null;
  creadoAt: string;
}

/** Un día de reunión (tabla reunion_diaria). */
export interface ReunionDia {
  fecha: string;
  /** Backup de ese día: quien informa en lugar del que tiene la semana; "" = el de la semana. */
  informa: string;
  buenasNoticias: string;
  /** Foto del informe al cerrar la reunión; null = aún no se cierra. */
  informe: InformeReunion | null;
  cerradaAt: string | null;
  cerradaPor: string | null;
}

const LARGO = { corto: 120, medio: 300, largo: 2000 } as const;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

const texto = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const fecha = (v: unknown): string => (typeof v === "string" && FECHA_RE.test(v) && parseYMD(v) ? v : "");
const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function enlace(v: unknown): EnlacePrioridad | null {
  const o = objeto(v);
  const id = texto(o.id, LARGO.corto);
  return (o.tipo === "proyecto" || o.tipo === "pml") && id ? { tipo: o.tipo, id } : null;
}

function avance(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : null;
}

/** Datos de una fila tal como vienen (de la base o del cliente), con cada campo en su tipo y largo máximo.
 *  No exige nada: lo que falta queda vacío. Ver validarDatos para lo que pide la API al guardar. */
export function normalizarDatos<T extends TipoItem>(tipo: T, raw: unknown): DatosPorTipo[T] {
  const o = objeto(raw);
  if (tipo === "prioridad") {
    const d: DatosPrioridad = {
      titulo: texto(o.titulo, LARGO.medio), owner: texto(o.owner, LARGO.corto), enlace: enlace(o.enlace),
      estado: texto(o.estado, LARGO.corto), avance: avance(o.avance), detalle: texto(o.detalle, LARGO.largo),
    };
    return d as DatosPorTipo[T];
  }
  const d: DatosAtasco = {
    atasco: texto(o.atasco, LARGO.medio), proyecto: texto(o.proyecto, LARGO.corto), entregable: texto(o.entregable, LARGO.medio),
    desde: fecha(o.desde), accion: texto(o.accion, LARGO.largo),
  };
  return d as DatosPorTipo[T];
}

/** ¿La fila ya tiene lo que se necesita para guardarse? Prioridad: título y Proyecto/PML enlazado; atasco: el atasco. */
export function tieneDatoPrincipal(tipo: TipoItem, d: DatosPrioridad | DatosAtasco): boolean {
  return tipo === "prioridad" ? !!(d as DatosPrioridad).titulo && !!(d as DatosPrioridad).enlace : !!(d as DatosAtasco).atasco;
}

/** Como normalizarDatos, pero exige el dato principal de cada tipo (ver tieneDatoPrincipal).
 *  Lanza "reunion-diaria-datos-invalidos" si falta. */
export function validarDatos<T extends TipoItem>(tipo: T, raw: unknown): DatosPorTipo[T] {
  const d = normalizarDatos(tipo, raw);
  if (!tieneDatoPrincipal(tipo, d)) throw new Error("reunion-diaria-datos-invalidos");
  return d;
}

/** ¿La fila se muestra en la reunión de `dia` («YYYY-MM-DD»)? Si ya existía ese día y no se había completado:
 *  completada, desaparece desde el día en que se completó (los días anteriores la siguen mostrando). */
export function itemVisibleEl(item: Pick<ReunionItem, "cerradoAt" | "creadoAt">, dia: string): boolean {
  if (ymd(new Date(item.creadoAt)) > dia) return false;
  return !item.cerradoAt || ymd(new Date(item.cerradoAt)) > dia;
}

/** El texto principal de una fila (título de la prioridad / el atasco). */
export function principalDe(item: ReunionItem): string {
  return item.tipo === "prioridad" ? (item.datos as DatosPrioridad).titulo : (item.datos as DatosAtasco).atasco;
}

// ── Quién informa ──────────────────────────────────────────────────────────

/** Quién informa un día: el backup de ese día si lo hay (y no es el mismo titular); si no, quien tiene la
 *  semana. `cubreA` = el titular al que cubre el backup ("" si informa el titular). */
export function quienInforma(titular: string, backup: string): { nombre: string; cubreA: string } {
  const b = backup.trim();
  return b && b !== titular ? { nombre: b, cubreA: titular } : { nombre: titular, cubreA: "" };
}

/** Los días hábiles (lunes a viernes) de la semana de `hoy`, con su «YYYY-MM-DD» y si es asueto. */
export function diasDeLaSemana(hoy: Date): { fecha: string; dia: Date; asueto: boolean }[] {
  const lunes = mondayOfWeek(hoy);
  return Array.from({ length: 5 }, (_, i) => {
    const dia = new Date(lunes); dia.setDate(dia.getDate() + i);
    return { fecha: ymd(dia), dia, asueto: isHoliday(dia) };
  });
}

// ── Indicadores críticos (Control Tower) ───────────────────────────────────

/** El color del Estado (el de la tarjeta del Control Tower): verde / amarillo / rojo. */
export type EstadoIndicador = "en-meta" | "en-riesgo" | "fuera-de-meta";

export type ClaveIndicador = "evm" | "calidad" | "cumplimiento" | "nps" | "beneficio" | "vpa";

export interface IndicadorFila {
  clave: ClaveIndicador;
  nombre: string;
  sentido: "↑" | "↓";
  /** Texto de la meta (el umbral verde del Control Tower; en el ROI, la meta a la fecha de la tarjeta Pipeline). */
  meta: string;
  actual: string;
  /** El COLOR del Estado (semáforo de la tarjeta del Control Tower); null = sin dato. */
  estado: EstadoIndicador | null;
  /** El TEXTO del Estado: ¿el actual llega a la meta (según el sentido)? Cumplido / Incumplido; null = sin dato.
   *  Opcional: las fotos anteriores no lo tienen (ver textoEstado). */
  cumple?: boolean | null;
  detalle: string;
  /** Solo EVM: los Proyectos, PML e Iniciativas que no están On Track, con su PM y los puntos que le restan. */
  afectan?: EvmQueAfecta[];
  /** Solo EVM: los puntos que restan los demás (On Track por debajo del 100 %). */
  restanOtros?: number;
}

/** «Cumplido» / «Incumplido» (las fotos viejas, sin `cumple`, lo toman del color: verde = cumplido). */
export function textoEstado(f: Pick<IndicadorFila, "estado" | "cumple">): string | null {
  const cumple = f.cumple !== undefined ? f.cumple : f.estado === null ? null : f.estado === "en-meta";
  return cumple === null ? null : cumple ? "Cumplido" : "Incumplido";
}

/** El número que trae un texto de indicador («85%», «$12,345», «-5», «3»); null si no hay dato («—»). */
export function valorDeTexto(t: string): number | null {
  const limpio = t.replace(/[^0-9.\-]/g, "");
  if (!/\d/.test(limpio)) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

/** El indicador contra su valor en la reunión cerrada anterior. */
export interface Tendencia {
  dir: "sube" | "baja" | "igual";
  /** ¿El cambio es para bien? Según el sentido del indicador (en VPA atrasadas, bajar es bueno). null si no cambió. */
  favorable: boolean | null;
  /** El valor de la reunión anterior, tal como se mostró. */
  previo: string;
}

/** Tendencia de un indicador; null si no hay valor previo o alguno de los dos no es un número. */
export function tendenciaDe(f: Pick<IndicadorFila, "actual" | "sentido">, previo: string | undefined): Tendencia | null {
  if (previo === undefined) return null;
  const a = valorDeTexto(f.actual), p = valorDeTexto(previo);
  if (a === null || p === null) return null;
  if (a === p) return { dir: "igual", favorable: null, previo };
  const sube = a > p;
  return { dir: sube ? "sube" : "baja", favorable: sube === (f.sentido === "↑"), previo };
}

/** NPS desde el que la tarjeta se pinta en verde («PMO Gobernanza», ver NPS_RANGES) — y desde el que el
 *  componente NPS del KPI da el 100 %. */
export const NPS_META = 50;

const ESTADO_DE_SALUD: Record<HealthStatus, EstadoIndicador> = {
  "on-track": "en-meta", "in-risk": "en-riesgo", "off-track": "fuera-de-meta",
};
const ESTADO_DE_TONO = { ok: "en-meta", warn: "en-riesgo", bad: "fuera-de-meta" } as const;

/** Estado del NPS con los colores de su tarjeta: verde (≥ 50) en meta; amarillo/naranja (0–49) en riesgo;
 *  rojo (negativo) fuera de meta. */
export function estadoNps(nps: number | null): EstadoIndicador | null {
  if (nps === null) return null;
  return nps >= NPS_META ? "en-meta" : nps >= 0 ? "en-riesgo" : "fuera-de-meta";
}

const pctTxt = (n: number | null) => (n === null ? "—" : `${n}%`);
/** ¿El actual llega a la meta? Con sentido ↑, si es mayor o igual; con ↓, si es menor o igual. null sin dato. */
const alcanza = (actual: number | null, meta: number, sentido: "↑" | "↓"): boolean | null =>
  actual === null ? null : sentido === "↑" ? actual >= meta : actual <= meta;

/** Las 6 filas de «Indicadores críticos PMO». `confirmacionRoi`: el Confirmado vía ROI del portafolio
 *  (/api/dashboard/confirmacion-roi); null mientras carga o si falló. `hoy` fija la meta a la fecha del ROI. */
export function indicadoresCriticos(data: DashboardData, confirmacionRoi: number | null, hoy: Date = today()): IndicadorFila[] {
  const { ini, req, proj, nps, reprocesoAttributions: reproceso } = data;

  const { teamPartes, teamVem } = evmDelEquipo(data);
  const evm = teamVem !== null ? Math.round(teamVem * 100) : null;
  const evmSalud = healthStatusFromIndex(teamVem);
  // Lo que le baja la nota: lo que no está On Track; el resto (On Track bajo el 100 %) se resume en un número.
  const desglose = teamVem !== null ? evmQueAfectan(data) : [];
  const afectan = desglose.filter((x) => x.estado !== "on-track");
  const restanOtros = teamVem !== null ? Math.max(0, (1 - teamVem) * 100 - afectan.reduce((s, x) => s + x.resta, 0)) : 0;

  const cal = calcReprocesoStatsRaw(req, proj, reproceso, ini);
  const tonoCal = tonoEntregas(cal.pct);
  const ent = calcEntregaStatsRaw(req, proj, ini);
  const tonoEnt = tonoEntregas(ent.pct);

  // Confirmación (ROI): la meta a la fecha y el semáforo de la tarjeta «Pipeline» del Control Tower.
  const { meses: mesesRoi, meta: metaRoi } = metaRoiALaFecha(hoy);
  const vpa = conteoVpaActions(vpaActionsVisibles(proj, req));

  return [
    {
      clave: "evm", nombre: "EVM · PMO (avance ponderado)", sentido: "↑", meta: `${VEM_THRESHOLDS.onTrack}%`, actual: pctTxt(evm),
      estado: evmSalud ? ESTADO_DE_SALUD[evmSalud] : null, cumple: alcanza(evm, VEM_THRESHOLDS.onTrack, "↑"),
      detalle: FUENTES_EVM.filter((f) => teamPartes[f] !== null)
        .map((f) => `${f === "ini" ? "INI" : f} ${Math.round((teamPartes[f] as number) * 100)}%`).join(" · "),
      afectan, restanOtros,
    },
    {
      clave: "calidad", nombre: "Calidad de entregas (sin reproceso)", sentido: "↑", meta: `${UMBRAL_ENTREGAS.ok}%`, actual: pctTxt(cal.pct),
      estado: tonoCal ? ESTADO_DE_TONO[tonoCal] : null, cumple: alcanza(cal.pct, UMBRAL_ENTREGAS.ok, "↑"),
      detalle: `${cal.limpias} sin reproceso · ${cal.conReproceso} con reproceso · ${cal.total} entregados`,
    },
    {
      clave: "cumplimiento", nombre: "Cumplimiento de entrega a tiempo", sentido: "↑", meta: `${UMBRAL_ENTREGAS.ok}%`, actual: pctTxt(ent.pct),
      estado: tonoEnt ? ESTADO_DE_TONO[tonoEnt] : null, cumple: alcanza(ent.pct, UMBRAL_ENTREGAS.ok, "↑"),
      detalle: `${ent.onTime} a tiempo · ${ent.late} con atraso · ${ent.total} entregas`,
    },
    {
      clave: "nps", nombre: `NPS${npsCfg(nps.nps) ? ` · ${npsCfg(nps.nps)!.label}` : ""}`, sentido: "↑", meta: String(NPS_META),
      actual: nps.nps === null ? "—" : String(nps.nps), estado: estadoNps(nps.nps), cumple: alcanza(nps.nps, NPS_META, "↑"),
      detalle: `${nps.promoters} promotores · ${nps.detractors} detractores · ${nps.total} respuestas`,
    },
    {
      clave: "beneficio", nombre: "Beneficio confirmado (ROI)", sentido: "↑", meta: fmtMoney(metaRoi),
      actual: confirmacionRoi === null ? "—" : fmtMoney(confirmacionRoi),
      estado: confirmacionRoi === null ? null : ESTADO_DE_TONO[tonoAvanceRoi(avanceRoi(confirmacionRoi, metaRoi))],
      cumple: alcanza(confirmacionRoi, metaRoi, "↑"),
      detalle: `ROI confirmado · Meta a la fecha (${mesesRoi} ${mesesRoi === 1 ? "mes" : "meses"}) ${fmtMoney(metaRoi)} · Meta anual ${fmtMoney(META_CONFIRMACION_ROI_ANUAL)}`,
    },
    {
      clave: "vpa", nombre: "VPA Actions atrasadas", sentido: "↓", meta: "0", actual: String(vpa.atrasado),
      estado: vpa.atrasado === 0 ? "en-meta" : "fuera-de-meta", cumple: alcanza(vpa.atrasado, 0, "↓"),
      detalle: `${vpa.enTiempo} en tiempo · ${vpa.hoy} hoy`,
    },
  ];
}

// ── Prioridades ────────────────────────────────────────────────────────────

export interface PrioridadFila {
  id: string;
  titulo: string;
  /** El PM del Proyecto/PML enlazado (el guardado, si el enlace ya no existe). */
  owner: string;
  avance: number | null;
  /** El Estado de la prioridad, escrito a mano ("" = sin elegir). */
  estado: string;
  /** «Plan de Acción». */
  detalle: string;
  /** Enlazada a un Proyecto/PML que existe → Owner y (si no se escribió) % Avance salen de los datos. */
  automatica: boolean;
  /** El % sale del enlace (no se escribió a mano). */
  avanceAuto: boolean;
  /** Sin enlace (filas viejas) o el Proyecto/PML ya no aparece (cerrado, On Hold o borrado): se muestran los guardados. */
  enlaceRoto: boolean;
  /** Proyecto enlazado: sus entregables de Fase 3 atrasados (los del Radar de Atascos), el de más días primero, con su
   *  ID del tablero. Vacío si no tiene o si es un PML. Ausente en las fotos de antes del 2026-12-04. */
  atrasados?: { codigo: string; nombre: string }[];
  /** El Proyecto/PML enlazado («PM-022 · Legacy - Prov», «PML · …»), para mostrarlo bajo el título aunque se haya escrito otro texto en él (2026-12-15).
   *  null si el título ya lo dice, o si no hay enlace vigente. Ausente en las fotos de antes de esa fecha. */
  proyecto?: string | null;
}

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** El Proyecto/PML enlazado a mostrar bajo el título de una necesidad de ayuda: null si el título ya lo nombra (su código o, sin código, su nombre),
 *  para no repetirlo; si no, la etiqueta («PM-022 · Legacy - Prov»). */
export function proyectoBajoTitulo(titulo: string, etiqueta: string, clave: string): string | null {
  const t = sinTildes(titulo), c = sinTildes(clave).trim();
  return !etiqueta.trim() || (c && t.includes(c)) ? null : etiqueta;
}

/** dd/mm/aaaa (el formato del informe). */
export const fmtDiaMesAnio = (d: Date | null): string =>
  d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "";

/** % de avance de un Proyecto (el de su resumen: entregables hechos). */
export function avanceDeProyecto(items: ProjItem[]): number | null {
  return buildProjectSummary(items).progress.pct;
}

/** % de avance de un PML: fases cerradas (100 si el PML está cerrado). */
export function avanceDePml(r: ReqItem): number | null {
  if (r.grupo === "Cerrados") return 100;
  const fases = r.phases ?? [];
  return fases.length > 0 ? Math.round((fases.filter((p) => p.done).length / fases.length) * 100) : null;
}

/** Resuelve las prioridades del día: PM (Owner) = el PM de HOY del Proyecto/PML enlazado; % Avance el de los datos salvo
 *  que se haya escrito a mano; Estado y Plan de Acción, los escritos. Si es un Proyecto, debajo del título van sus
 *  entregables atrasados (los mismos del Radar de Atascos; `radar` para no calcularlo dos veces). */
export function resolverPrioridades(
  items: ReunionItem<"prioridad">[], data: DashboardData, radar: DelayRadarRow[] = radarDeAtascos(data),
): PrioridadFila[] {
  const reqPorId = new Map(data.req.map((r) => [r.id, r]));
  const boardsPorId = new Map(data.projBoards.map((b) => [b.id, b]));
  const radarPorBoard = new Map(radar.map((r) => [r.boardId, r]));
  return items.map((it) => {
    const d = it.datos;
    const base = { id: it.id, titulo: d.titulo, estado: d.estado, detalle: d.detalle };
    let auto: { pm: string; avance: number | null; atrasados: PrioridadFila["atrasados"]; proyecto: string | null } | null = null;
    const board = d.enlace?.tipo === "proyecto" ? boardsPorId.get(d.enlace.id) : undefined;
    const r = d.enlace?.tipo === "pml" ? reqPorId.get(d.enlace.id) : undefined;
    if (board) {
      auto = {
        pm: board.pm, avance: avanceDeProyecto(data.proj.filter((p) => p.boardId === board.id)),
        atrasados: (radarPorBoard.get(board.id)?.atrasados ?? []).map(({ codigo, nombre }) => ({ codigo, nombre })),
        proyecto: (() => { const { code, name } = splitBoardName(board.name); return proyectoBajoTitulo(d.titulo, code ? `${code} · ${name}` : name, code || name); })(),
      };
    } else if (r) auto = { pm: r.pm, avance: avanceDePml(r), atrasados: [], proyecto: proyectoBajoTitulo(d.titulo, `PML · ${r.name}`, r.name) };
    if (!auto) return { ...base, owner: d.owner, avance: d.avance, automatica: false, avanceAuto: false, enlaceRoto: true, atrasados: [], proyecto: null };
    return {
      ...base, owner: auto.pm || d.owner, avance: d.avance ?? auto.avance, avanceAuto: d.avance === null,
      automatica: true, enlaceRoto: false, atrasados: auto.atrasados, proyecto: auto.proyecto,
    };
  });
}

/** Opciones para enlazar una prioridad: los Proyectos (boards) y los PML que no están cerrados. */
export function opcionesDeEnlace(data: DashboardData): { tipo: "proyecto" | "pml"; id: string; etiqueta: string; pm: string }[] {
  const proyectos = data.projBoards
    .map((b) => { const { code, name } = splitBoardName(b.name); return { tipo: "proyecto" as const, id: b.id, etiqueta: code ? `${code} · ${name}` : name, pm: b.pm }; })
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es", { numeric: true }));
  const pml = data.req
    .filter((r) => r.grupo !== "Cerrados")
    .map((r) => ({ tipo: "pml" as const, id: r.id, etiqueta: `PML · ${r.name}`, pm: r.pm }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es"));
  return [...proyectos, ...pml];
}

// ── Atascos ────────────────────────────────────────────────────────────────

export interface AtascoFila {
  id: string;
  /** "auto" = Radar de Atascos: el motivo se documenta en Causas de atraso; aquí solo se reescribe su Plan de Acción. */
  origen: "auto" | "manual";
  /** Automático: el motivo de Causas de atraso del Status Card (o el aviso de que falta). */
  atasco: string;
  proyecto: string;
  /** El entregable atascado (automático: el de más atraso del proyecto). Ausente en las fotos de antes del 2026-12-03. */
  entregable?: string;
  /** Su «ID» propio del tablero (PM-003-027); "" si no tiene. */
  entregableId?: string;
  /** Automático: cuántos entregables MÁS del proyecto están atrasados. */
  otrosAtrasos?: number;
  dias: number | null;
  /** «Plan de Acción». Automático: el que escribió el PMO o, si no hay, el que sugiere la app (accionAuto). */
  accion: string;
  /** Automático: la acción que sugiere la app (la que se muestra mientras no se escriba un Plan de Acción). */
  accionAuto?: string;
}

/** Id de la fila de un atasco automático (uno por proyecto) y, de vuelta, su proyecto (board). */
export const idAtascoAuto = (boardId: string) => `auto:${boardId}`;
export const boardDeAtascoAuto = (id: string): string | null => (id.startsWith("auto:") && id.length > 5 ? id.slice(5) : null);

/** Planes de Acción escritos para los atascos automáticos: { boardId: plan } (tabla reunion_planes_atasco). */
export type PlanesAtasco = Record<string, string>;

/** El Plan de Acción tal como se guarda: recortado y con su largo máximo; "" = vuelve a la acción que sugiere la app. */
export const normalizarPlanAtasco = (v: unknown): string => texto(v, LARGO.largo);

/** El Atasco de un automático cuando su entregable no tiene motivo en Causas de atraso. */
export const ATASCO_SIN_MOTIVO = "Sin motivo en Causas de atraso";

/** Días hábiles (sin asuetos) desde `desde` hasta `hoy` — mismo conteo que el atraso de un entregable. */
export function diasDesde(desde: Date | null, hoy: Date): number | null {
  if (!desde) return null;
  return desde.getTime() >= hoy.getTime() ? 0 : businessDays(desde, hoy, true);
}

/** Atascos automáticos: un renglón por proyecto con entregables de Fase 3 atrasados (Radar de Atascos).
 *  · Atasco = el motivo que se escribió en Causas de atraso del Status Card para el entregable de más atraso.
 *  · Proyecto = el código del proyecto + ese entregable con su ID del tablero (y cuántos más están atrasados).
 *  · Plan de Acción = el que escribió el PMO para ese proyecto (planes); si no hay, el que sugiere la app: quitar el
 *    atasco · el «Responsable» (rol) de ese entregable en Causas de atraso, o sin motivo, la Acción de siempre (quitar
 *    el atasco con quien lo tiene a cargo). */
export function atascosAutomaticos(
  data: DashboardData, hoy: Date, radar: DelayRadarRow[] = radarDeAtascos(data), planes: PlanesAtasco = {},
): AtascoFila[] {
  return radar.map((r) => {
    const accionAuto = r.motivo ? `Quitar el atasco · ${r.rolesEntregable.join(" / ") || "Sin asignar"}` : r.actionItem;
    return {
      id: idAtascoAuto(r.boardId),
      origen: "auto",
      atasco: r.motivo || ATASCO_SIN_MOTIVO,
      proyecto: r.code || r.name,
      entregable: r.entregable,
      entregableId: r.entregableId,
      otrosAtrasos: Math.max(0, r.nAtrasos - 1),
      dias: r.desde ? diasDesde(r.desde, hoy) : r.diasAtraso,
      accion: normalizarPlanAtasco(planes[r.boardId]) || accionAuto,
      accionAuto,
    };
  });
}

/** El Radar de Atascos de toda la cartera (proyectos con entregables de Fase 3 atrasados). */
export function radarDeAtascos(data: DashboardData): DelayRadarRow[] {
  const filas = buildPortfolioRows(data.projBoards, data.proj, data.projItemBaselines);
  return buildDelayRadar(filas, data.projBoards, data.proj, data.atrasoDetalles);
}

/** Atascos del día: los automáticos primero (más días arriba) y luego los agregados a mano. */
export function atascosDelDia(
  data: DashboardData, manuales: ReunionItem<"atasco">[], hoy: Date, radar: DelayRadarRow[] = radarDeAtascos(data),
  planes: PlanesAtasco = {},
): AtascoFila[] {
  const manual = manuales.map((it): AtascoFila => ({
    id: it.id, origen: "manual", atasco: it.datos.atasco, proyecto: it.datos.proyecto, entregable: it.datos.entregable,
    dias: diasDesde(parseYMD(it.datos.desde), hoy), accion: it.datos.accion,
  }));
  return [...atascosAutomaticos(data, hoy, radar, planes), ...manual];
}

// ── El informe completo (lo que se ve, se imprime y se congela al cerrar) ──────

export interface InformeReunion {
  version: 1;
  /** «YYYY-MM-DD». */
  fecha: string;
  /** Quién informa (ver quienInforma): el backup del día o quien tiene la semana. */
  informa: string;
  /** El titular de la semana cuando ese día lo cubre un backup; "" o ausente si informa el titular. */
  informaCubreA?: string;
  buenasNoticias: string;
  indicadores: IndicadorFila[];
  prioridades: PrioridadFila[];
  atascos: AtascoFila[];
  /** ISO — cuándo se armó (al cerrar: el momento del cierre). */
  generadoAt: string;
}

export interface ArmarInformeInput {
  data: DashboardData;
  confirmacionRoi: number | null;
  fecha: string;
  informa: string;
  informaCubreA?: string;
  buenasNoticias: string;
  /** Todas las filas guardadas; aquí se filtran las visibles el día `fecha`. */
  items: ReunionItem[];
  /** Planes de Acción escritos para los atascos automáticos. */
  planesAtasco?: PlanesAtasco;
  hoy: Date;
  ahora?: Date;
}

const delTipo = <T extends TipoItem>(items: ReunionItem[], tipo: T, dia: string) =>
  (items.filter((i) => i.tipo === tipo && itemVisibleEl(i, dia)) as ReunionItem<T>[])
    .sort((a, b) => a.orden - b.orden || a.creadoAt.localeCompare(b.creadoAt));

export function armarInforme({
  data, confirmacionRoi, fecha, informa, informaCubreA = "", buenasNoticias, items, planesAtasco = {}, hoy, ahora,
}: ArmarInformeInput): InformeReunion {
  const radar = radarDeAtascos(data);
  return {
    version: 1, fecha, informa, informaCubreA, buenasNoticias,
    indicadores: indicadoresCriticos(data, confirmacionRoi, hoy),
    // Lo completado ese día ya no se lista (itemVisibleEl).
    prioridades: resolverPrioridades(delTipo(items, "prioridad", fecha), data, radar),
    atascos: atascosDelDia(data, delTipo(items, "atasco", fecha), hoy, radar, planesAtasco),
    generadoAt: (ahora ?? new Date()).toISOString(),
  };
}

/** Chequeo de forma (no de contenido) de un informe que manda el cliente al cerrar la reunión. */
export function esInformeValido(x: unknown, fechaEsperada: string): x is InformeReunion {
  const o = objeto(x);
  return o.version === 1 && o.fecha === fechaEsperada && typeof o.informa === "string" && typeof o.buenasNoticias === "string"
    && Array.isArray(o.indicadores) && Array.isArray(o.prioridades) && Array.isArray(o.atascos)
    && typeof o.generadoAt === "string";
}
