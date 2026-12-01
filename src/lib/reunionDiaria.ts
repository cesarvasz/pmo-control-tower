// src/lib/reunionDiaria.ts
// Reunión Diaria PMO (/reunion-diaria): arma el informe del día con lo que ya tiene la app.
//  · Quién informa — quien tiene la semana en la rotación de Buenas noticias (lib/buenasNoticias.ts); un día
//    puede cubrirlo un backup (se guarda por día en reunion_diaria.informa).
//  · Indicadores críticos — los MISMOS números y colores que las tarjetas del Control Tower (ver
//    lib/controlTower.ts): EVM · PMO, Calidad de Entregas, Cumplimiento de Entrega, NPS, Beneficio
//    confirmado (ROI) y VPA Actions atrasadas. El Estado dice Cumplido / Incumplió contra la meta.
//  · Prioridades — filas que escribe el PMO; si se enlazan a un Proyecto o PML, Estado, % Avance y
//    Próximo hito se llenan solos (el Estado y el % que se escriban a mano mandan sobre los automáticos).
//  · Atascos — los automáticos salen del Radar de Atascos (entregables de Fase 3 atrasados, ver
//    buildDelayRadar) y se suman los que el PMO agrega a mano.
// Las filas escritas a mano siguen de un día al otro hasta «Completarlas»: desde ese día ya no salen, pero
// quedan como historial (desde cuándo estuvieron y cuándo se completaron, ver historialCompletados).
// «Eliminar» las borra del todo (para lo que se agregó por error).
// Al «Cerrar reunión» se guarda el informe completo (InformeReunion) como foto del día.
// Módulo PURO (cliente/servidor); la persistencia está en lib/store.ts y /api/reunion-diaria.

import type { DashboardData, ProjItem, ReqItem } from "@/types";
import { businessDays, fmtMoney, mondayOfWeek, parseYMD, today, ymd } from "@/lib/business";
import { calcEntregaStatsRaw, calcReprocesoStatsRaw } from "@/lib/dashboard";
import {
  avanceRoi, conteoVpaActions, evmDelEquipo, evmQueAfectan, META_CONFIRMACION_ROI_ANUAL, metaRoiALaFecha, tonoAvanceRoi, tonoEntregas,
  UMBRAL_ENTREGAS, vpaActionsVisibles, type EvmQueAfecta,
} from "@/lib/controlTower";
import { FUENTES_EVM, HEALTH_CFG, healthStatusFromIndex, VEM_THRESHOLDS, type HealthStatus } from "@/lib/health";
import { npsCfg } from "@/lib/nps";
import { isHoliday } from "@/lib/holidays";
import { buildDelayRadar, buildPortfolioRows } from "@/lib/portfolioSummary";
import { buildProjectSummary } from "@/lib/projSummary";
import { estaFueraDeMedicion, splitBoardName } from "@/lib/proj";

// ── Filas que escribe el PMO (tabla reunion_items) ─────────────────────────

/** «Necesito ayuda» se quitó del informe (2026-11-30): las filas viejas de ese tipo se ignoran. */
export type TipoItem = "prioridad" | "atasco";
export const TIPOS_ITEM: readonly TipoItem[] = ["prioridad", "atasco"];

export interface EnlacePrioridad { tipo: "proyecto" | "pml"; id: string }

export interface DatosPrioridad {
  titulo: string;
  owner: string;
  /** Proyecto (board) o PML al que apunta; con enlace, Estado / % Avance / Próximo hito salen de los datos. */
  enlace: EnlacePrioridad | null;
  /** Escritos a mano: si vienen, mandan sobre los del enlace; vacíos (""/null), se usan los automáticos. */
  estado: string;
  avance: number | null;
  detalle: string;
}

/** Los estados que se eligen para una prioridad (el del enlace sale de la salud EVM: On Track / At Risk / Off Track). */
export const ESTADOS_PRIORIDAD = ["On Track", "At Risk", "Off Track", "En curso", "Bloqueado", "Completado"] as const;

export interface DatosAtasco {
  atasco: string;
  proyecto: string;
  owner: string;
  /** «YYYY-MM-DD» o "" — de aquí salen los Días. */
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
    atasco: texto(o.atasco, LARGO.medio), proyecto: texto(o.proyecto, LARGO.corto), owner: texto(o.owner, LARGO.corto),
    desde: fecha(o.desde), accion: texto(o.accion, LARGO.largo),
  };
  return d as DatosPorTipo[T];
}

/** Como normalizarDatos, pero exige el campo principal de cada tipo (título / atasco).
 *  Lanza "reunion-diaria-datos-invalidos" si falta. */
export function validarDatos<T extends TipoItem>(tipo: T, raw: unknown): DatosPorTipo[T] {
  const d = normalizarDatos(tipo, raw);
  const principal = tipo === "prioridad" ? (d as DatosPrioridad).titulo : (d as DatosAtasco).atasco;
  if (!principal) throw new Error("reunion-diaria-datos-invalidos");
  return d;
}

/** ¿La fila se muestra en la reunión de `dia` («YYYY-MM-DD»)? Si ya existía ese día y no se había completado:
 *  completada, desaparece desde el día en que se completó (los días anteriores la siguen mostrando). */
export function itemVisibleEl(item: Pick<ReunionItem, "cerradoAt" | "creadoAt">, dia: string): boolean {
  if (ymd(new Date(item.creadoAt)) > dia) return false;
  return !item.cerradoAt || ymd(new Date(item.cerradoAt)) > dia;
}

const NOMBRE_TIPO: Record<TipoItem, string> = { prioridad: "Prioridad", atasco: "Atasco" };

/** El texto principal de una fila (título de la prioridad / el atasco). */
export function principalDe(item: ReunionItem): string {
  return item.tipo === "prioridad" ? (item.datos as DatosPrioridad).titulo : (item.datos as DatosAtasco).atasco;
}

export interface CompletadoFila {
  id: string;
  tipo: TipoItem;
  tipoTxt: string;
  texto: string;
  /** Proyecto / owner — para reconocer la fila. */
  contexto: string;
  /** dd/mm/aaaa: el día en que se agregó y el día en que se completó. */
  agregado: string;
  completado: string;
  /** Días hábiles (sin asuetos) en que estuvo en la lista, contando el de alta y el de cierre. */
  diasEnLista: number;
  cerradoPor: string;
}

/** El historial de lo completado (lo más reciente arriba): cada fila con los días en que estuvo en la lista. */
export function historialCompletados(items: ReunionItem[]): CompletadoFila[] {
  return items
    .filter((i) => i.cerradoAt)
    .sort((a, b) => b.cerradoAt!.localeCompare(a.cerradoAt!))
    .map((i) => {
      const alta = new Date(i.creadoAt); alta.setHours(0, 0, 0, 0);
      const cierre = new Date(i.cerradoAt!); cierre.setHours(0, 0, 0, 0);
      const antesDeAlta = new Date(alta); antesDeAlta.setDate(antesDeAlta.getDate() - 1);
      const contexto = i.tipo === "prioridad" ? (i.datos as DatosPrioridad).owner
        : [(i.datos as DatosAtasco).proyecto, (i.datos as DatosAtasco).owner].filter(Boolean).join(" · ");
      return {
        id: i.id, tipo: i.tipo, tipoTxt: NOMBRE_TIPO[i.tipo], texto: principalDe(i), contexto,
        agregado: fmtDiaMesAnio(alta), completado: fmtDiaMesAnio(cierre),
        diasEnLista: cierre < alta ? 0 : businessDays(antesDeAlta, cierre, true),
        cerradoPor: i.cerradoPor ?? "",
      };
    });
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
  /** El TEXTO del Estado: ¿el actual llega a la meta (según el sentido)? Cumplido / Incumplió; null = sin dato.
   *  Opcional: las fotos anteriores no lo tienen (ver textoEstado). */
  cumple?: boolean | null;
  detalle: string;
  /** Solo EVM: los Proyectos, PML e Iniciativas que no están On Track, con su PM y los puntos que le restan. */
  afectan?: EvmQueAfecta[];
  /** Solo EVM: los puntos que restan los demás (On Track por debajo del 100 %). */
  restanOtros?: number;
}

/** «Cumplido» / «Incumplió» (las fotos viejas, sin `cumple`, lo toman del color: verde = cumplido). */
export function textoEstado(f: Pick<IndicadorFila, "estado" | "cumple">): string | null {
  const cumple = f.cumple !== undefined ? f.cumple : f.estado === null ? null : f.estado === "en-meta";
  return cumple === null ? null : cumple ? "Cumplido" : "Incumplió";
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
  owner: string;
  estado: string;
  avance: number | null;
  proximoHito: string;
  detalle: string;
  /** Enlazada a un Proyecto/PML que existe → Próximo hito (y Estado / % Avance si no se escribieron) vienen de los datos. */
  automatica: boolean;
  /** El Estado / el % salen del enlace (no se escribieron a mano). */
  estadoAuto: boolean;
  avanceAuto: boolean;
  /** Tenía enlace pero el Proyecto/PML ya no aparece (cerrado, On Hold o borrado): se muestran los manuales. */
  enlaceRoto: boolean;
}

/** dd/mm/aaaa (el formato del informe). */
export const fmtDiaMesAnio = (d: Date | null): string =>
  d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "";
const fmtDiaMes = (d: Date | null): string =>
  d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}` : "";

/** Lo automático de un Proyecto: salud EVM, % de avance y el próximo hito sin cerrar (el de Limit Date más cercano). */
export function datosDeProyecto(items: ProjItem[], salud: HealthStatus | null, completo: boolean) {
  const summary = buildProjectSummary(items);
  const pendientes = summary.units
    .filter((u) => u.status !== "Done" && !estaFueraDeMedicion(u.status))
    .sort((a, b) => (a.deadline?.getTime() ?? Infinity) - (b.deadline?.getTime() ?? Infinity));
  const sig = pendientes[0];
  return {
    estado: completo ? "Completado" : salud ? HEALTH_CFG[salud].label : "Sin datos",
    avance: summary.progress.pct,
    proximoHito: sig ? `${sig.name}${sig.deadline ? ` · ${fmtDiaMes(sig.deadline)}` : ""}` : completo ? "—" : "",
  };
}

/** Lo automático de un PML: salud (su EVM), % de fases cerradas y la próxima fase sin cerrar. */
export function datosDePml(r: ReqItem) {
  const salud = healthStatusFromIndex(r.vem);
  const cerrado = r.grupo === "Cerrados";
  const fases = r.phases ?? [];
  const hechas = fases.filter((p) => p.done).length;
  const sig = fases.find((p) => !p.done);
  return {
    estado: cerrado ? "Cerrado" : salud ? HEALTH_CFG[salud].label : r.estado || "Sin datos",
    avance: cerrado ? 100 : fases.length > 0 ? Math.round((hechas / fases.length) * 100) : null,
    proximoHito: cerrado ? "—" : sig ? `${sig.name}${r.deadline ? ` · ${fmtDiaMes(r.deadline)}` : ""}` : r.grupo,
  };
}

/** Resuelve las prioridades del día: las enlazadas toman el Próximo hito de los datos y también Estado y
 *  % Avance, salvo que se hayan escrito a mano (lo escrito manda). */
export function resolverPrioridades(items: ReunionItem<"prioridad">[], data: DashboardData): PrioridadFila[] {
  const { boardHealthMap, boardCompleteMap } = evmDelEquipo(data);
  const reqPorId = new Map(data.req.map((r) => [r.id, r]));
  const boardsPorId = new Map(data.projBoards.map((b) => [b.id, b]));
  return items.map((it) => {
    const d = it.datos;
    const base = { id: it.id, titulo: d.titulo, owner: d.owner, detalle: d.detalle };
    const manual = { estado: d.estado, avance: d.avance, proximoHito: "", estadoAuto: false, avanceAuto: false };
    if (!d.enlace) return { ...base, ...manual, automatica: false, enlaceRoto: false };
    let auto: { estado: string; avance: number | null; proximoHito: string } | null = null;
    if (d.enlace.tipo === "proyecto" && boardsPorId.has(d.enlace.id)) {
      const boardId = d.enlace.id;
      const items = data.proj.filter((p) => p.boardId === boardId);
      auto = datosDeProyecto(items, boardHealthMap.get(boardId)?.healthStatus ?? null, !!boardCompleteMap.get(boardId));
    } else {
      const r = d.enlace.tipo === "pml" ? reqPorId.get(d.enlace.id) : undefined;
      if (r) auto = datosDePml(r);
    }
    if (!auto) return { ...base, ...manual, automatica: false, enlaceRoto: true };
    return {
      ...base,
      estado: d.estado || auto.estado, avance: d.avance ?? auto.avance, proximoHito: auto.proximoHito,
      estadoAuto: !d.estado, avanceAuto: d.avance === null,
      automatica: true, enlaceRoto: false,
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
  /** "auto" = Radar de Atascos (no se edita aquí: el motivo se documenta en Causas de atraso). */
  origen: "auto" | "manual";
  atasco: string;
  proyecto: string;
  /** Manual: la persona que se escribió (se imprime en iniciales). Automático: el rol responsable (ver `ownerEsRol`). */
  owner: string;
  /** true = el Owner es el ROL del Status Card (Desarrollo, CKU…) y se muestra completo, sin iniciales. Las fotos cerradas antes de
   *  2026-12-01 no lo traen (su Owner era la persona a cargo) y siguen en iniciales. */
  ownerEsRol?: boolean;
  /** dd/mm/aaaa o "". */
  desde: string;
  dias: number | null;
  accion: string;
}

/** Días hábiles (sin asuetos) desde `desde` hasta `hoy` — mismo conteo que el atraso de un entregable. */
export function diasDesde(desde: Date | null, hoy: Date): number | null {
  if (!desde) return null;
  return desde.getTime() >= hoy.getTime() ? 0 : businessDays(desde, hoy, true);
}

/** Atascos automáticos: un renglón por proyecto con entregables de Fase 3 atrasados (Radar de Atascos). Owner = el «Responsable»
 *  (rol) de ese entregable en Causas de atraso del Status Card, completo; si hay varios, el de más días primero («Desarrollo / CKU»).
 *  Como el rol ya va en Owner, la Acción es solo el plan de acción (antes llevaba «[Atraso: rol]» delante). */
export function atascosAutomaticos(data: DashboardData, hoy: Date): AtascoFila[] {
  const filas = buildPortfolioRows(data.projBoards, data.proj, data.projItemBaselines);
  return buildDelayRadar(filas, data.projBoards, data.proj, data.atrasoDetalles).map((r) => ({
    id: `auto:${r.boardId}`,
    origen: "auto",
    atasco: r.nAtrasos > 1 ? `${r.entregable} (+${r.nAtrasos - 1} más)` : r.entregable,
    proyecto: r.code || r.name,
    owner: r.rolesEntregable.join(" / ") || "Sin asignar",
    ownerEsRol: true,
    desde: fmtDiaMesAnio(r.desde),
    dias: r.desde ? diasDesde(r.desde, hoy) : r.diasAtraso,
    accion: r.actionItem,
  }));
}

/** Atascos del día: los automáticos primero (más días arriba) y luego los agregados a mano. */
export function atascosDelDia(data: DashboardData, manuales: ReunionItem<"atasco">[], hoy: Date): AtascoFila[] {
  const manual = manuales.map((it): AtascoFila => {
    const desde = parseYMD(it.datos.desde);
    return {
      id: it.id, origen: "manual", atasco: it.datos.atasco, proyecto: it.datos.proyecto, owner: it.datos.owner,
      desde: fmtDiaMesAnio(desde), dias: diasDesde(desde, hoy), accion: it.datos.accion,
    };
  });
  return [...atascosAutomaticos(data, hoy), ...manual];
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
  hoy: Date;
  ahora?: Date;
}

const delTipo = <T extends TipoItem>(items: ReunionItem[], tipo: T, dia: string) =>
  (items.filter((i) => i.tipo === tipo && itemVisibleEl(i, dia)) as ReunionItem<T>[])
    .sort((a, b) => a.orden - b.orden || a.creadoAt.localeCompare(b.creadoAt));

export function armarInforme({ data, confirmacionRoi, fecha, informa, informaCubreA = "", buenasNoticias, items, hoy, ahora }: ArmarInformeInput): InformeReunion {
  return {
    version: 1, fecha, informa, informaCubreA, buenasNoticias,
    indicadores: indicadoresCriticos(data, confirmacionRoi, hoy),
    // Lo completado ese día ya no se lista (itemVisibleEl); queda en historialCompletados.
    prioridades: resolverPrioridades(delTipo(items, "prioridad", fecha), data),
    atascos: atascosDelDia(data, delTipo(items, "atasco", fecha), hoy),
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

/** Iniciales para la columna Owner («Daniela Alvarez» → «DA»); un texto de una sola palabra queda igual. */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length < 2) return nombre.trim();
  return partes.slice(0, 3).map((p) => p[0]!.toUpperCase()).join("");
}
