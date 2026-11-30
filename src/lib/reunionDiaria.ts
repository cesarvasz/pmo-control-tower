// src/lib/reunionDiaria.ts
// Reunión Diaria PMO (/reunion-diaria): arma el informe del día con lo que ya tiene la app.
//  · Indicadores críticos — los MISMOS números y colores que las tarjetas del Control Tower (ver
//    lib/controlTower.ts): EVM · PMO, Calidad de Entregas, Cumplimiento de Entrega, NPS, Beneficio
//    confirmado (ROI) y VPA Actions atrasadas.
//  · Prioridades — filas que escribe el PMO; si se enlazan a un Proyecto o PML, Estado, % Avance y
//    Próximo hito se llenan solos.
//  · Atascos — los automáticos salen del Radar de Atascos (entregables de Fase 3 atrasados, ver
//    buildDelayRadar) y se suman los que el PMO agrega a mano.
//  · Necesito ayuda — solicitudes que se escriben a mano y siguen abiertas hasta completarlas.
//  · Cerrado desde el día hábil anterior (al final) — hitos y entregables de los proyectos que pasaron a Done.
// Las filas escritas a mano siguen de un día al otro hasta «Completarlas»: desde ese día ya no salen, pero
// quedan como historial (desde cuándo estuvieron y cuándo se completaron, ver historialCompletados).
// «Eliminar» las borra del todo (para lo que se agregó por error).
// Al «Cerrar reunión» se guarda el informe completo (InformeReunion) como foto del día.
// Módulo PURO (cliente/servidor); la persistencia está en lib/store.ts y /api/reunion-diaria.

import type { DashboardData, ProjBoard, ProjItem, ReqItem } from "@/types";
import { addBusinessDays, businessDays, fmtMoney, parseYMD, ymd } from "@/lib/business";
import {
  calcEntregaStatsRaw, calcReprocesoStatsRaw, projStageAmounts, reqStageAmounts, sumStageAmounts, type StageAmounts,
} from "@/lib/dashboard";
import { conteoVpaActions, evmDelEquipo, tonoEntregas, UMBRAL_ENTREGAS, vpaActionsVisibles } from "@/lib/controlTower";
import { FUENTES_EVM, HEALTH_CFG, healthStatusFromIndex, VEM_THRESHOLDS, type HealthStatus } from "@/lib/health";
import { npsCfg } from "@/lib/nps";
import { buildDelayRadar, buildPortfolioRows } from "@/lib/portfolioSummary";
import { buildProjectSummary } from "@/lib/projSummary";
import { estaFueraDeMedicion, splitBoardName } from "@/lib/proj";

// ── Filas que escribe el PMO (tabla reunion_items) ─────────────────────────

export type TipoItem = "prioridad" | "atasco" | "ayuda";
export const TIPOS_ITEM: readonly TipoItem[] = ["prioridad", "atasco", "ayuda"];

export interface EnlacePrioridad { tipo: "proyecto" | "pml"; id: string }

export interface DatosPrioridad {
  titulo: string;
  owner: string;
  /** Proyecto (board) o PML al que apunta; con enlace, Estado / % Avance / Próximo hito salen de los datos. */
  enlace: EnlacePrioridad | null;
  /** Manuales: se usan cuando la prioridad no está enlazada (o el enlace ya no existe). */
  estado: string;
  avance: number | null;
  proximoHito: string;
  detalle: string;
}

export interface DatosAtasco {
  atasco: string;
  proyecto: string;
  owner: string;
  /** «YYYY-MM-DD» o "" — de aquí salen los Días. */
  desde: string;
  accion: string;
}

/** Ya no hay estado «Cerrado»: una solicitud resuelta se «Completa» y deja de salir (queda en el historial). */
export const ESTADOS_AYUDA = ["Abierto", "En curso"] as const;
export type EstadoAyuda = (typeof ESTADOS_AYUDA)[number];

export interface DatosAyuda {
  solicitud: string;
  proceso: string;
  responsable: string;
  /** «YYYY-MM-DD» o "". */
  fechaCompromiso: string;
  estado: EstadoAyuda;
  comentario: string;
}

export interface DatosPorTipo { prioridad: DatosPrioridad; atasco: DatosAtasco; ayuda: DatosAyuda }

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
      estado: texto(o.estado, LARGO.corto), avance: avance(o.avance), proximoHito: texto(o.proximoHito, LARGO.medio),
      detalle: texto(o.detalle, LARGO.largo),
    };
    return d as DatosPorTipo[T];
  }
  if (tipo === "atasco") {
    const d: DatosAtasco = {
      atasco: texto(o.atasco, LARGO.medio), proyecto: texto(o.proyecto, LARGO.corto), owner: texto(o.owner, LARGO.corto),
      desde: fecha(o.desde), accion: texto(o.accion, LARGO.largo),
    };
    return d as DatosPorTipo[T];
  }
  const estado = (ESTADOS_AYUDA as readonly string[]).includes(o.estado as string) ? (o.estado as EstadoAyuda) : "Abierto";
  const d: DatosAyuda = {
    solicitud: texto(o.solicitud, LARGO.medio), proceso: texto(o.proceso, LARGO.corto), responsable: texto(o.responsable, LARGO.corto),
    fechaCompromiso: fecha(o.fechaCompromiso), estado, comentario: texto(o.comentario, LARGO.largo),
  };
  return d as DatosPorTipo[T];
}

/** Como normalizarDatos, pero exige el campo principal de cada tipo (título / atasco / solicitud).
 *  Lanza "reunion-diaria-datos-invalidos" si falta. */
export function validarDatos<T extends TipoItem>(tipo: T, raw: unknown): DatosPorTipo[T] {
  const d = normalizarDatos(tipo, raw);
  const principal = tipo === "prioridad" ? (d as DatosPrioridad).titulo
    : tipo === "atasco" ? (d as DatosAtasco).atasco
    : (d as DatosAyuda).solicitud;
  if (!principal) throw new Error("reunion-diaria-datos-invalidos");
  return d;
}

/** ¿La fila se muestra en la reunión de `dia` («YYYY-MM-DD»)? Si ya existía ese día y no se había completado:
 *  completada, desaparece desde el día en que se completó (los días anteriores la siguen mostrando). */
export function itemVisibleEl(item: Pick<ReunionItem, "cerradoAt" | "creadoAt">, dia: string): boolean {
  if (ymd(new Date(item.creadoAt)) > dia) return false;
  return !item.cerradoAt || ymd(new Date(item.cerradoAt)) > dia;
}

const NOMBRE_TIPO: Record<TipoItem, string> = { prioridad: "Prioridad", atasco: "Atasco", ayuda: "Necesito ayuda" };

/** El texto principal de una fila (título de la prioridad / el atasco / la solicitud). */
export function principalDe(item: ReunionItem): string {
  if (item.tipo === "prioridad") return (item.datos as DatosPrioridad).titulo;
  if (item.tipo === "atasco") return (item.datos as DatosAtasco).atasco;
  return (item.datos as DatosAyuda).solicitud;
}

export interface CompletadoFila {
  id: string;
  tipo: TipoItem;
  tipoTxt: string;
  texto: string;
  /** Proyecto / owner / responsable — para reconocer la fila. */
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
        : i.tipo === "atasco" ? [(i.datos as DatosAtasco).proyecto, (i.datos as DatosAtasco).owner].filter(Boolean).join(" · ")
        : [(i.datos as DatosAyuda).proceso, (i.datos as DatosAyuda).responsable].filter(Boolean).join(" · ");
      return {
        id: i.id, tipo: i.tipo, tipoTxt: NOMBRE_TIPO[i.tipo], texto: principalDe(i), contexto,
        agregado: fmtDiaMesAnio(alta), completado: fmtDiaMesAnio(cierre),
        diasEnLista: cierre < alta ? 0 : businessDays(antesDeAlta, cierre, true),
        cerradoPor: i.cerradoPor ?? "",
      };
    });
}


// ── Indicadores críticos (Control Tower) ───────────────────────────────────

export type EstadoIndicador = "en-meta" | "en-riesgo" | "fuera-de-meta";
export const ESTADO_INDICADOR_TXT: Record<EstadoIndicador, string> = {
  "en-meta": "En meta", "en-riesgo": "En riesgo", "fuera-de-meta": "Fuera de meta",
};

export type ClaveIndicador = "evm" | "calidad" | "cumplimiento" | "nps" | "beneficio" | "vpa";

export interface IndicadorFila {
  clave: ClaveIndicador;
  nombre: string;
  sentido: "↑" | "↓";
  /** Texto de la meta (el umbral verde del Control Tower). "—" si la tarjeta no tiene semáforo. */
  meta: string;
  actual: string;
  /** null = sin dato o sin semáforo (Beneficio). */
  estado: EstadoIndicador | null;
  detalle: string;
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

/** Beneficio HardSaving en Aprobación (VPB) — el de la tarjeta «Pipeline» del Control Tower. */
export function beneficioHardSaving(req: ReqItem[], proj: ProjItem[], projBoards: ProjBoard[]) {
  const hardBoardIds = new Set(projBoards.filter((b) => b.benefitType === "HardSaving").map((b) => b.id));
  const reqStages = req.filter((r) => r.benefitType === "HardSaving").map(reqStageAmounts).filter((s): s is StageAmounts => s != null);
  const porBoard = new Map<string, ProjItem[]>();
  for (const r of proj) {
    if (!hardBoardIds.has(r.boardId)) continue;
    const arr = porBoard.get(r.boardId);
    if (arr) arr.push(r); else porBoard.set(r.boardId, [r]);
  }
  const projStages = [...porBoard.values()].map(projStageAmounts).filter((s): s is StageAmounts => s != null);
  return sumStageAmounts([...reqStages, ...projStages]).aprobacion;
}

const pctTxt = (n: number | null) => (n === null ? "—" : `${n}%`);

/** Las 6 filas de «Indicadores críticos PMO». `confirmacionRoi`: el Confirmado vía ROI del portafolio
 *  (/api/dashboard/confirmacion-roi); null mientras carga o si falló. */
export function indicadoresCriticos(data: DashboardData, confirmacionRoi: number | null): IndicadorFila[] {
  const { ini, req, proj, projBoards, nps, reprocesoAttributions: reproceso } = data;

  const { teamPartes, teamVem } = evmDelEquipo(data);
  const evm = teamVem !== null ? Math.round(teamVem * 100) : null;
  const evmSalud = healthStatusFromIndex(teamVem);

  const cal = calcReprocesoStatsRaw(req, proj, reproceso, ini);
  const tonoCal = tonoEntregas(cal.pct);
  const ent = calcEntregaStatsRaw(req, proj, ini);
  const tonoEnt = tonoEntregas(ent.pct);

  const hard = beneficioHardSaving(req, proj, projBoards);
  const vpa = conteoVpaActions(vpaActionsVisibles(proj, req));

  return [
    {
      clave: "evm", nombre: "EVM · PMO (avance ponderado)", sentido: "↑", meta: `${VEM_THRESHOLDS.onTrack}%`, actual: pctTxt(evm),
      estado: evmSalud ? ESTADO_DE_SALUD[evmSalud] : null,
      detalle: FUENTES_EVM.filter((f) => teamPartes[f] !== null)
        .map((f) => `${f === "ini" ? "INI" : f} ${Math.round((teamPartes[f] as number) * 100)}%`).join(" · "),
    },
    {
      clave: "calidad", nombre: "Calidad de entregas (sin reproceso)", sentido: "↑", meta: `${UMBRAL_ENTREGAS.ok}%`, actual: pctTxt(cal.pct),
      estado: tonoCal ? ESTADO_DE_TONO[tonoCal] : null,
      detalle: `${cal.limpias} sin reproceso · ${cal.conReproceso} con reproceso · ${cal.total} entregados`,
    },
    {
      clave: "cumplimiento", nombre: "Cumplimiento de entrega a tiempo", sentido: "↑", meta: `${UMBRAL_ENTREGAS.ok}%`, actual: pctTxt(ent.pct),
      estado: tonoEnt ? ESTADO_DE_TONO[tonoEnt] : null,
      detalle: `${ent.onTime} a tiempo · ${ent.late} con atraso · ${ent.total} entregas`,
    },
    {
      clave: "nps", nombre: `NPS${npsCfg(nps.nps) ? ` · ${npsCfg(nps.nps)!.label}` : ""}`, sentido: "↑", meta: String(NPS_META),
      actual: nps.nps === null ? "—" : String(nps.nps), estado: estadoNps(nps.nps),
      detalle: `${nps.promoters} promotores · ${nps.detractors} detractores · ${nps.total} respuestas`,
    },
    {
      clave: "beneficio", nombre: "Beneficio confirmado (ROI)", sentido: "↑", meta: "—",
      actual: confirmacionRoi === null ? "—" : fmtMoney(confirmacionRoi), estado: null,
      detalle: `Aprobado ${fmtMoney(hard.benefit)} · Costo ${fmtMoney(hard.cost)} · Solo HardSaving`,
    },
    {
      clave: "vpa", nombre: "VPA Actions atrasadas", sentido: "↓", meta: "0", actual: String(vpa.atrasado),
      estado: vpa.atrasado === 0 ? "en-meta" : "fuera-de-meta",
      detalle: `${vpa.pendientes.length} pendientes · ${vpa.enTiempo} en tiempo · ${vpa.hoy} hoy`,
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
  /** Enlazada a un Proyecto/PML que existe → Estado/Avance/Próximo hito vienen de los datos. */
  automatica: boolean;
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

/** Resuelve las prioridades del día: las enlazadas toman Estado / % Avance / Próximo hito de los datos. */
export function resolverPrioridades(items: ReunionItem<"prioridad">[], data: DashboardData): PrioridadFila[] {
  const { boardHealthMap, boardCompleteMap } = evmDelEquipo(data);
  const reqPorId = new Map(data.req.map((r) => [r.id, r]));
  const boardsPorId = new Map(data.projBoards.map((b) => [b.id, b]));
  return items.map((it) => {
    const d = it.datos;
    const base = { id: it.id, titulo: d.titulo, owner: d.owner, detalle: d.detalle };
    const manual = { estado: d.estado, avance: d.avance, proximoHito: d.proximoHito };
    if (!d.enlace) return { ...base, ...manual, automatica: false, enlaceRoto: false };
    if (d.enlace.tipo === "proyecto" && boardsPorId.has(d.enlace.id)) {
      const boardId = d.enlace.id;
      const items = data.proj.filter((p) => p.boardId === boardId);
      const auto = datosDeProyecto(items, boardHealthMap.get(boardId)?.healthStatus ?? null, !!boardCompleteMap.get(boardId));
      return { ...base, ...auto, automatica: true, enlaceRoto: false };
    }
    const r = d.enlace.tipo === "pml" ? reqPorId.get(d.enlace.id) : undefined;
    if (r) return { ...base, ...datosDePml(r), automatica: true, enlaceRoto: false };
    return { ...base, ...manual, automatica: false, enlaceRoto: true };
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
  owner: string;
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

/** Atascos automáticos: un renglón por proyecto con entregables de Fase 3 atrasados (Radar de Atascos). */
export function atascosAutomaticos(data: DashboardData, hoy: Date): AtascoFila[] {
  const filas = buildPortfolioRows(data.projBoards, data.proj, data.projItemBaselines);
  return buildDelayRadar(filas, data.projBoards, data.proj, data.atrasoDetalles).map((r) => ({
    id: `auto:${r.boardId}`,
    origen: "auto",
    atasco: r.nAtrasos > 1 ? `${r.entregable} (+${r.nAtrasos - 1} más)` : r.entregable,
    proyecto: r.code || r.name,
    owner: r.owner,
    desde: fmtDiaMesAnio(r.desde),
    dias: r.desde ? diasDesde(r.desde, hoy) : r.diasAtraso,
    accion: r.responsable !== "Sin asignar" ? `[Atraso: ${r.responsable}] ${r.actionItem}` : r.actionItem,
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

// ── Necesito ayuda ─────────────────────────────────────────────────────────

export interface AyudaFila extends Omit<DatosAyuda, "fechaCompromiso"> {
  id: string;
  /** dd/mm/aaaa o "". */
  fechaCompromiso: string;
  /** La fecha compromiso ya pasó (y la solicitud sigue en la lista, o sea sin completar). */
  vencida: boolean;
}

export function ayudaDelDia(items: ReunionItem<"ayuda">[], hoy: Date): AyudaFila[] {
  return items.map((it) => {
    const f = parseYMD(it.datos.fechaCompromiso);
    return {
      id: it.id, solicitud: it.datos.solicitud, proceso: it.datos.proceso, responsable: it.datos.responsable,
      fechaCompromiso: fmtDiaMesAnio(f), estado: it.datos.estado, comentario: it.datos.comentario,
      vencida: !!f && f.getTime() < hoy.getTime(),
    };
  });
}

// ── Cerrado desde el día hábil anterior (última sección del informe) ────────

export interface Logro {
  id: string;
  /** Código del proyecto (PM-010) o su nombre si no tiene código. */
  proyecto: string;
  /** Nombre del hito / entregable. */
  nombre: string;
  /** «PM-010: POC» — para reconocerlo (y quitar repetidos). */
  texto: string;
  owner: string;
  /** dd/mm/aaaa de su cierre real. */
  fecha: string;
}

/** Lo que se cerró desde el día hábil anterior (incluido) hasta hoy: hitos y entregables en Done con su
 *  fecha real de cierre en esa ventana (un lunes: viernes, fin de semana y hoy). Ordenado por proyecto y,
 *  dentro de cada uno, lo más reciente primero. */
export function logrosRecientes(proj: ProjItem[], projBoards: ProjBoard[], hoy: Date): Logro[] {
  const desde = addBusinessDays(hoy, -1, true).getTime();
  const hasta = new Date(hoy).setHours(0, 0, 0, 0) + 86400000; // hoy completo
  const enVentana = (d: Date | null) => !!d && d.getTime() >= desde && d.getTime() < hasta;
  const boards = new Map(projBoards.map((b) => [b.id, b]));
  const out: (Logro & { t: number })[] = [];
  for (const it of proj) {
    const b = boards.get(it.boardId);
    const nb = splitBoardName(b?.name ?? it.boardName);
    // Un board sin « | » («PM-022 Legacy - Prov») también lleva su código al inicio.
    const proyecto = nb.code || /^PM-\d+/i.exec(nb.name.trim())?.[0].toUpperCase() || nb.name;
    const ownerItem = it.resp || it.responsible || it.pm || b?.pm || "";
    const agregar = (id: string, nombre: string, owner: string, fin: Date) =>
      out.push({ id, proyecto, nombre, texto: `${proyecto}: ${nombre}`, owner, fecha: fmtDiaMesAnio(fin), t: fin.getTime() });
    if (it.subitems.length > 0) {
      for (const s of it.subitems) {
        if (s.status === "Done" && enVentana(s.actualEnd)) agregar(s.id, s.name, s.responsible || ownerItem, s.actualEnd!);
      }
    } else if (it.status === "Done" && enVentana(it.endDate)) {
      agregar(it.id, it.name, ownerItem, it.endDate!);
    }
  }
  // El mismo hito se repite como subitem bajo varios steps (plantilla vieja): se lista una sola vez.
  const vistos = new Set<string>();
  return out.sort((a, b) => b.t - a.t)
    .filter((l) => (vistos.has(l.texto) ? false : (vistos.add(l.texto), true)))
    .sort((a, b) => a.proyecto.localeCompare(b.proyecto, "es", { numeric: true }) || b.t - a.t)
    .map(({ id, proyecto, nombre, texto, owner, fecha }) => ({ id, proyecto, nombre, texto, owner, fecha }));
}

// ── El informe completo (lo que se ve, se imprime y se congela al cerrar) ──────

export interface InformeReunion {
  version: 1;
  /** «YYYY-MM-DD». */
  fecha: string;
  informa: string;
  buenasNoticias: string;
  /** Quién da las buenas noticias ese día según la rotación (vacío si no le toca a nadie). */
  buenasNoticiasDa: string;
  indicadores: IndicadorFila[];
  prioridades: PrioridadFila[];
  atascos: AtascoFila[];
  ayuda: AyudaFila[];
  /** Hitos y entregables cerrados desde el día hábil anterior (última sección). Opcional: las fotos
   *  anteriores no lo tienen. */
  cerradosRecientes?: Logro[];
  /** dd/mm/aaaa del día hábil anterior (desde cuándo se cuenta). */
  cerradosDesde?: string;
  /** ISO — cuándo se armó (al cerrar: el momento del cierre). */
  generadoAt: string;
}

export interface ArmarInformeInput {
  data: DashboardData;
  confirmacionRoi: number | null;
  fecha: string;
  informa: string;
  buenasNoticias: string;
  buenasNoticiasDa: string;
  /** Todas las filas guardadas; aquí se filtran las visibles el día `fecha`. */
  items: ReunionItem[];
  hoy: Date;
  ahora?: Date;
}

const delTipo = <T extends TipoItem>(items: ReunionItem[], tipo: T, dia: string) =>
  (items.filter((i) => i.tipo === tipo && itemVisibleEl(i, dia)) as ReunionItem<T>[])
    .sort((a, b) => a.orden - b.orden || a.creadoAt.localeCompare(b.creadoAt));

export function armarInforme({ data, confirmacionRoi, fecha, informa, buenasNoticias, buenasNoticiasDa, items, hoy, ahora }: ArmarInformeInput): InformeReunion {
  return {
    version: 1, fecha, informa, buenasNoticias, buenasNoticiasDa,
    indicadores: indicadoresCriticos(data, confirmacionRoi),
    // Lo completado ese día ya no se lista (itemVisibleEl); queda en historialCompletados.
    prioridades: resolverPrioridades(delTipo(items, "prioridad", fecha), data),
    atascos: atascosDelDia(data, delTipo(items, "atasco", fecha), hoy),
    ayuda: ayudaDelDia(delTipo(items, "ayuda", fecha), hoy),
    cerradosRecientes: logrosRecientes(data.proj, data.projBoards, hoy),
    cerradosDesde: fmtDiaMesAnio(addBusinessDays(hoy, -1, true)),
    generadoAt: (ahora ?? new Date()).toISOString(),
  };
}

/** Chequeo de forma (no de contenido) de un informe que manda el cliente al cerrar la reunión. */
export function esInformeValido(x: unknown, fechaEsperada: string): x is InformeReunion {
  const o = objeto(x);
  return o.version === 1 && o.fecha === fechaEsperada && typeof o.informa === "string" && typeof o.buenasNoticias === "string"
    && Array.isArray(o.indicadores) && Array.isArray(o.prioridades) && Array.isArray(o.atascos) && Array.isArray(o.ayuda)
    && typeof o.generadoAt === "string";
}

/** Iniciales para la columna Owner («Daniela Alvarez» → «DA»); un texto de una sola palabra queda igual. */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length < 2) return nombre.trim();
  return partes.slice(0, 3).map((p) => p[0]!.toUpperCase()).join("");
}
