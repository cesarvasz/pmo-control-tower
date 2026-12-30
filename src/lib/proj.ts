// src/lib/proj.ts
// Proyectos (multi-board), salud de board (EV/PV/AC + VEM), estrategia y
// lookups Iniciativa ↔ Proyecto. Funciones puras sobre items de Monday.

import { parseYMD, today } from "@/lib/business";
import { colText, colDisplay, colByTitle, colByTitleAny, colNumByTitle } from "@/lib/board-cols";
import { calcVem, healthStatusFromIndex, type HealthStatus } from "@/lib/health";
import { beneficioDeClase, claseDeBoard } from "@/lib/claseProyecto";
import { claseDeAprobacion } from "@/lib/ini";
import type {
  ClaseEntry,
  EstrategiaInfo,
  BoardColumnValue,
  MedicionInfo,
  BoardItem,
  ProjBoard,
  ProjItem,
  ProjItemBaseline,
  RolMedicion,
} from "@/types";

// ─────────────────────────────────────────────────────────────────────
// PROYECTOS (multi-board)
// ─────────────────────────────────────────────────────────────────────
export const PROJ_ACTIVE_STS = new Set(["Working on it", "Future Steps", "Done"]);

export const PROJ_COL = {
  pm: "PM", resp: "Resp", responsible: "Responsible", status: "Status",
  deadline: "Limit Date", cost: "Cost $", benefit: "Benefit $",
  pmsId: "PMS ID", // ID del hito/subitem (ej. PMO-002-1)
  codigo: "ID", // ID propio del tablero de la app (PM-003-027, ver features/tableros/dominio/id-elemento.ts); Monday no la tiene
  developer: "Developer", tld: "TLD", // columnas de subelemento (hito)
  startDate: "Start Date", // fecha real de inicio del item (columna directa; sin equivalente en subitems)
  endDate: "End Date",   // fecha real de cierre del item
  actualEnd: "Actual End", // fecha real de cierre del subitem (hito)
  newLimitDate: "New Limit Date", // nueva fecha límite (subitem, y item en los boards nuevos), si se reprogramó (vacía si no)
  medicion: "Medición", // solo los proyectos de la app con plantilla nueva: JSON {d: dueño, a: rol del atraso, k: CKUs} (ver lib/medicionItem.ts)
  tipo: "Type", // Hito / Entregable / Actividad (rol tipo_elemento de los tableros de la app); Monday no la tiene
};

/** Lee la columna «Medición» (la escribe el adaptador de tableros): su sola presencia marca al item como medido por item. */
export function leerMedicion(cv: BoardColumnValue[]): MedicionInfo | undefined {
  const texto = colByTitle(cv, PROJ_COL.medicion);
  if (!texto) return undefined;
  try {
    const j = JSON.parse(texto) as { d?: unknown; a?: unknown; k?: unknown };
    const rol = (v: unknown): v is RolMedicion => v === "pm" || v === "cku" || v === "sponsor" || v === "desarrollador";
    return {
      dueno: j.d === "pm" || j.d === "cku" ? j.d : null,
      atraso: rol(j.a) ? j.a : null,
      ckus: Array.isArray(j.k) ? j.k.filter((x): x is string => typeof x === "string") : [],
    };
  } catch { return undefined; }
}

// Plantilla "NEW" de boards de Proyectos (PM-010/011/012): "Cost $" y "Limit Date"
// son columnas fórmula (Cost $ = Effort Spent × 9 · Limit Date = fin de un rango
// Timeline). Monday no expone el texto calculado de una fórmula vía la API, y su
// display_value para fechas no trae año — así que se recalculan desde las columnas
// fuente (no-fórmula) cuando la lectura directa viene vacía.
const FORMULA_FALLBACK_COL = { effort: "Effort Spent", itemTimeline: "CPM", subTimeline: "Timeline" };
const EFFORT_COST_RATE = 9;

export function resolveCost(cv: BoardColumnValue[]): number {
  const direct = colNumByTitle(cv, PROJ_COL.cost);
  if (Number.isFinite(direct)) return direct;
  const effort = colNumByTitle(cv, FORMULA_FALLBACK_COL.effort);
  return Number.isFinite(effort) ? effort * EFFORT_COST_RATE : 0;
}

function resolveDeadline(cv: BoardColumnValue[], timelineTitle: string): Date | null {
  const direct = parseYMD(colByTitle(cv, PROJ_COL.deadline));
  if (direct) return direct;
  const end = colByTitle(cv, timelineTitle).split(" - ")[1]?.trim();
  return end ? parseYMD(end) : null;
}

/** Fecha real de inicio: columna directa "Start Date" (solo existe a nivel item,
 *  no en subitems) con fallback al INICIO del mismo rango Timeline/CPM que usa
 *  resolveDeadline para su fin. Si el subitem tampoco tiene columna Timeline
 *  (plantilla vieja), no hay forma de saber su inicio real — queda null. */
function resolveStartDate(cv: BoardColumnValue[], timelineTitle: string): Date | null {
  const direct = parseYMD(colByTitle(cv, PROJ_COL.startDate));
  if (direct) return direct;
  const start = colByTitle(cv, timelineTitle).split(" - ")[0]?.trim();
  return start ? parseYMD(start) : null;
}

/** INICIO del rango "CPM" del item (columna Timeline, NUNCA "Start Date" — son
 *  campos independientes en la plantilla nueva y pueden divergir bastante, ej.
 *  "Start Date" replanificado a futuro mientras el CPM real ya arrancó antes).
 *  Solo existe a nivel item (no hay CPM en subitems). Usado por Desarrollo
 *  Timelines para el punto "Inicio" de la plantilla nueva (ver devTimeline.ts). */
function resolveCpmStart(cv: BoardColumnValue[]): Date | null {
  const start = colByTitle(cv, FORMULA_FALLBACK_COL.itemTimeline).split(" - ")[0]?.trim();
  return start ? parseYMD(start) : null;
}

export function calcProjEstado(dl: Date | null): string {
  const t = today();
  if (!dl) return "ATRASADO";
  return dl < t ? "ATRASADO" : dl.getTime() === t.getTime() ? "PARA HOY" : "EN TIEMPO";
}

/**
 * Veredicto de entrega de un item/subitem de proyecto: solo aplica si está Done.
 * A tiempo si la fecha real de cierre (End Date / Actual End) es ≤ Limit Date; si no, atraso.
 * null si no está Done o falta alguna fecha.
 */
export function calcProjEntrega(status: string, actual: Date | null, limit: Date | null): "on-time" | "late" | null {
  if (status !== "Done" || !actual || !limit) return null;
  return actual.getTime() <= limit.getTime() ? "on-time" : "late";
}

/** id + labels disponibles de la columna "Status" de un item/subitem — para el
 *  dropdown editable (StatusSelect). Las labels vienen del settings_str de la
 *  columna (JSON `{labels:{"0":"Working on it",...}}`); vacío si Monday no lo
 *  expone (columna no-status, o falta el fragmento en la query). */
function statusMeta(cv: BoardColumnValue[]): { colId: string; options: string[] } {
  const col = cv.find((c) => (c.column?.title ?? "") === PROJ_COL.status);
  const colId = col?.id ?? "";
  const raw = col?.column?.settings_str;
  if (!raw) return { colId, options: [] };
  try {
    const parsed = JSON.parse(raw) as { labels?: Record<string, string> };
    const labels = parsed.labels ?? {};
    // Orden por índice (mismo orden en que Monday las lista en su propio dropdown).
    const options = Object.keys(labels)
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => labels[k])
      .filter(Boolean);
    return { colId, options };
  } catch {
    return { colId, options: [] };
  }
}

// "Out Of Scope" (label agregada por algunos boards, ej. PM-011 | ROAD): un
// entregable removido del alcance del proyecto — se excluye por completo
// (ni EVM, ni Status Card, ni % de avance lo ven), como si nunca hubiera
// existido en el board. Se aplica tanto a items como a subitems/hitos: un
// hito "Out Of Scope" no debe contar en el total de su fase (si no, esa
// fase nunca llega a done===total y currentPhaseIndex la deja "en curso"
// para siempre, ej. PM-002/Valuación). Distinto de "Stuck": ese SÍ sigue
// siendo trabajo pendiente (atrasado), este ya no es trabajo del proyecto.
const isOutOfScope = (status: string) => status?.trim().toLowerCase() === "out of scope";

// "No Viable" (el entregable se descartó) y "On Hold" (el entregable está en pausa) son
// distintos: el item SIGUE en `data.proj` y la app lo muestra con su status (en su tablero),
// pero no cuenta en NINGUNA métrica y no se etiqueta On Track/Off Track (se pinta con «—»).
// Lo de las métricas lo hace `itemsMedibles`, que aplica `aplicarOnHold` (lib/onHold.ts) al
// armar el `data` de las métricas y las pantallas que miden con `dataTodo` (el informe del proyecto).
// Ojo: este "On Hold" es el STATUS de un item/hito en Monday; NO es el On Hold de un
// Proyecto o PML completo que se pone desde la app (ver lib/onHold.ts).
const STATUS_FUERA_DE_MEDICION = new Set(["no viable", "on hold"]);

/** ¿Este status saca al item/hito de toda medición? Tolera mayúsculas, espacios de más
 *  y guiones («No viable», «on-hold»). */
export const estaFueraDeMedicion = (status: string | null | undefined) =>
  STATUS_FUERA_DE_MEDICION.has((status ?? "").trim().toLowerCase().replace(/[\s_-]+/g, " "));

/** Los items que SÍ cuentan en las métricas: sin los de status No Viable / On Hold ni sus
 *  subitems, y sin los subitems con ese status dentro de un item que sí cuenta. Devuelve el
 *  mismo objeto de cada item que no cambia. No modifica la lista original. */
export function itemsMedibles(items: ProjItem[]): ProjItem[] {
  return items
    .filter((p) => !estaFueraDeMedicion(p.status))
    .map((p) => (p.subitems.some((s) => estaFueraDeMedicion(s.status))
      ? { ...p, subitems: p.subitems.filter((s) => !estaFueraDeMedicion(s.status)) }
      : p));
}

export function projProcess(boardName: string, boardId: string, items: BoardItem[]): ProjItem[] {
  return items
    .filter((item) => !isOutOfScope(colByTitle(item.column_values || [], PROJ_COL.status)))
    .map((item): ProjItem => {
    const cv = item.column_values || [];
    const pm = colByTitle(cv, PROJ_COL.pm);
    const resp = colByTitle(cv, PROJ_COL.resp);
    const responsible = colByTitleAny(cv, PROJ_COL.responsible).trim();
    const status = colByTitle(cv, PROJ_COL.status);
    const deadline = resolveDeadline(cv, FORMULA_FALLBACK_COL.itemTimeline);
    const startDate = resolveStartDate(cv, FORMULA_FALLBACK_COL.itemTimeline);
    const cpmStart = resolveCpmStart(cv);
    const endDate = parseYMD(colByTitle(cv, PROJ_COL.endDate));
    // Sin distinguir mayúsculas: en PM-018 la columna del item se llama "New Limit date".
    const newLimitDate = parseYMD(colByTitleAny(cv, PROJ_COL.newLimitDate));
    const cost = resolveCost(cv);
    const benefit = colNumByTitle(cv, PROJ_COL.benefit) || 0;
    const estado = calcProjEstado(deadline);
    const { colId: statusColId, options: statusOptions } = statusMeta(cv);
    // Solo si el tablero lo tiene (Monday no): así no aparece como diferencia en la paridad con Monday.
    const codigo = colByTitle(cv, PROJ_COL.codigo);
    const tipo = colByTitle(cv, PROJ_COL.tipo).trim();
    const medicion = leerMedicion(cv);

    const subitems = (item.subitems || [])
      .filter((sub) => !isOutOfScope(colByTitle(sub.column_values || [], PROJ_COL.status)))
      .map((sub) => {
      const scv = sub.column_values || [];
      const sdl = resolveDeadline(scv, FORMULA_FALLBACK_COL.subTimeline);
      const sStartDate = resolveStartDate(scv, FORMULA_FALLBACK_COL.subTimeline);
      const sActualEnd = parseYMD(colByTitle(scv, PROJ_COL.actualEnd));
      const sStatus = colByTitle(scv, PROJ_COL.status);
      const { colId: sStatusColId, options: sStatusOptions } = statusMeta(scv);
      const sCodigo = colByTitle(scv, PROJ_COL.codigo);
      const sTipo = colByTitle(scv, PROJ_COL.tipo).trim();
      const sMedicion = leerMedicion(scv);
      return {
        id: sub.id, name: sub.name,
        ...(sMedicion ? { medicion: sMedicion } : {}),
        pmsId: colByTitle(scv, PROJ_COL.pmsId),
        ...(sCodigo ? { codigo: sCodigo } : {}),
        ...(sTipo ? { tipo: sTipo } : {}),
        status: sStatus,
        person: "",
        responsible: colByTitleAny(scv, PROJ_COL.responsible).trim(),
        developer: colByTitleAny(scv, PROJ_COL.developer).trim(),
        tld: colByTitleAny(scv, PROJ_COL.tld).trim(),
        deadline: sdl, estado: calcProjEstado(sdl),
        startDate: sStartDate,
        actualEnd: sActualEnd,
        newLimitDate: parseYMD(colByTitle(scv, PROJ_COL.newLimitDate)),
        entrega: calcProjEntrega(sStatus, sActualEnd, sdl),
        cost: colNumByTitle(scv, PROJ_COL.cost) || 0,
        benefit: colNumByTitle(scv, PROJ_COL.benefit) || 0,
        statusColId: sStatusColId,
        statusBoardId: sub.board?.id ?? "",
        statusOptions: sStatusOptions,
        email: sub.email ?? "",
      };
    });

    return {
      boardId, boardName, id: item.id, name: item.name,
      ...(codigo ? { codigo } : {}),
      ...(tipo ? { tipo } : {}),
      ...(medicion ? { medicion } : {}),
      grupo: item.group?.title || "",
      pm, resp, responsible, status, deadline, startDate, cpmStart, endDate, newLimitDate, cost, benefit,
      entrega: calcProjEntrega(status, endDate, deadline),
      valueNet: benefit - cost, estado, subitems,
      statusColId, statusOptions,
      email: item.email ?? "",
    };
  });
}

export interface BoardHealthData {
  ev: number; pv: number; ac: number; scope: number | null;
  spi: number | null; cpi: number | null;
  healthIndex: number | null;
  healthStatus: HealthStatus | null;
}

// "Stuck" no tiene enum en el origen (Monday): es texto libre en la columna
// Status, igual que "Working on it"/"Done" (mismo criterio que projSummary.ts).
const isStuck = (status: string) => status?.trim().toLowerCase() === "stuck";

// Trabajo que YA debería estar hecho a la fecha (un Done cuenta como On Track):
// venció sin cerrarse, o está trabado. "Stuck" cuenta como atrasado por
// definición —está bloqueado—, tenga o no la fecha límite vencida — MISMO
// criterio que enScope en projSummary.ts, con el MISMO blindaje: un hito/item
// sin Limit Date cae en estado "ATRASADO" por defecto (calcProjEstado(null)),
// eso NO significa que ya venció, solo que no tiene fecha (típicamente un
// Future Steps que aún no se agenda) — sin `deadline !== null` acá, ese hito
// tira "scope" a 0 y arrastra la Salud (EVM) a rojo sin una razón real.
const isOffTrack = (status: string, estado: string, deadline: Date | null) =>
  status !== "Done" && ((estado === "ATRASADO" && deadline !== null) || isStuck(status));

export function calcBoardMetrics(
  allBoardItems: ProjItem[],
  projItemBaselines: Record<string, ProjItemBaseline> = {},
): { ev: number; pv: number; ac: number; scope: number | null; spi: number | null; cpi: number | null } {
  let ev = 0, pv = 0, ac = 0;
  let hasItems = false, anyOffTrack = false;

  for (const item of allBoardItems) {
    const isDone   = item.status === "Done";
    const behind   = isOffTrack(item.status, item.estado, item.deadline);
    // EV y PV usan el costo planificado (baseline guardado en Supabase); si aún no hay baseline
    // se usa el costo actual de Monday como fallback.
    const baseCost = projItemBaselines[item.id]?.cost ?? item.cost;

    // Scope binario: 0 si algún item o subitem está atrasado (off track), 100 si todo on track.
    hasItems = true;
    if (behind) anyOffTrack = true;
    for (const sub of item.subitems) {
      if (isOffTrack(sub.status, sub.estado, sub.deadline)) anyOffTrack = true;
    }

    if (isDone) {
      ev += baseCost;   // valor planificado del trabajo completado
      pv += baseCost;   // también cuenta en PV
      ac += item.cost;  // costo actual de Monday
    } else if (behind) {
      pv += baseCost;   // ya debería estar hecho a la fecha → cuenta en PV
      ac += item.cost;  // costo actual de Monday
    }
  }

  const spi = pv > 0 ? ev / pv : null;
  const cpi = ac > 0 ? Math.min(1, ev / ac) : null;
  const scope = hasItems ? (anyOffTrack ? 0 : 100) : null;

  return { ev, pv, ac, scope, spi, cpi };
}

export function deriveBoardHealth(metrics: { ev: number; pv: number; ac: number; scope: number | null; spi: number | null; cpi: number | null }): BoardHealthData {
  // scope viene en 0–100 → se normaliza a fracción 0–1 para el VEM.
  const healthIndex = calcVem(metrics.spi, metrics.cpi, metrics.scope !== null ? metrics.scope / 100 : null);
  const healthStatus = healthStatusFromIndex(healthIndex);
  return { ...metrics, healthIndex, healthStatus };
}

// Columnas mirror/board_relation de Iniciativas para el lookup hacia Proyectos.
// `projectId` ("Project ID", texto libre) es la clave PRIMARIA del match desde
// 2026-09: cada Iniciativa activa debería traer ahí el código "PM-XXX" del
// board de Proyectos al que pertenece. El match por nombre (más abajo) sigue
// existiendo solo como fallback para Iniciativas que aún no tienen ese campo
// cargado en Monday.
const INI_LOOKUP_COL = {
  estrategia: "board_relation_mm3by83p", sponsor: "lookup_mm3bdj38", benefitType: "dropdown_mm51s7pm",
  projectId: "text_mm3ajvj5", status: "color_mm3a94fr",
  pm: "multiple_person_mm3akwgd",   // columna "PM" de la Iniciativa (people)
};

/** ¿El board usa la 3ª plantilla ("VALOR Lite", PM-015/016)? Sus grupos llevan la letra de la etapa
 *  por delante: "V | Valuación", "L | Launch"… Para esos boards el PM sale de la Iniciativa (ver projEnrichBoards). */
export const esPlantillaLite = (items: { grupo: string }[]): boolean =>
  items.some((it) => /^[valor]\s*\|/i.test((it.grupo ?? "").trim()));

// Columna Email del board Directorio RH (el nombre del item es el nombre del recurso).
const RH_EMAIL_COL = "email_mkz5qg4v";
/** Construye el mapa email → nombre del recurso desde los items del Directorio RH. */
function buildEmailNameMap(hrItems: BoardItem[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const it of hrItems) {
    const email = colText(it.column_values, RH_EMAIL_COL).trim().toLowerCase();
    if (email && it.name) map.set(email, it.name);
  }
  return map;
}

/** Convierte un email en el nombre del recurso (Directorio RH); si no hay match deja el valor tal cual. */
export function buildNameResolver(hrItems: BoardItem[]): (v: string) => string {
  const emailToName = buildEmailNameMap(hrItems);
  return (v) => emailToName.get(v.trim().toLowerCase()) ?? v;
}

/** Normaliza un nombre para el match Iniciativa ↔ Proyecto (sin acentos, minúsculas). */
const normName = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
/** Separa el nombre de un board de proyecto en su código y su nombre:
 *  "PM-003 | DUCAfast 2.0 GT" → { code: "PM-003", name: "DUCAfast 2.0 GT" }.
 *  Sin "|" (boards que no siguen la convención) devuelve code vacío. */
export function splitBoardName(boardName: string): { code: string; name: string } {
  const i = boardName.indexOf("|");
  if (i < 0) return { code: "", name: boardName.trim() };
  return { code: boardName.slice(0, i).trim(), name: boardName.slice(i + 1).trim() };
}

/** Los boards de la carpeta de Proyectos que SON proyectos. Monday crea, junto a algunos boards, su
 *  board oculto de subitems ("Subitems of PM-015 | Gacela 100% SV"); cuando cae dentro de la carpeta
 *  aparece como un proyecto más — con el mismo código y los subitems del original como si fueran
 *  items — y duplica al proyecto en todos los listados. Esos no son proyectos y se descartan. */
export function soloBoardsDeProyecto<T extends { name: string }>(boards: T[]): T[] {
  return boards.filter((b) => !/^subitems\s+of\b/i.test(b.name.trim()));
}

/** Quita el prefijo "PM-XXX | " del nombre de un board de proyecto. */
const stripPmPrefix = (boardName: string) => splitBoardName(boardName).name;

/** Datos que se traen de la Iniciativa para enriquecer el Proyecto del mismo nombre. */
type IniLookupVal = {
  estrategia: string; sponsor: string; cku: string; benefitType: string;
  /** Clase (A/B/C) con la que se aprobó la Iniciativa (status PM "A"/"B"/"C"); undefined si aún no está aprobada. */
  claseIni?: "A" | "B" | "C";
  /** PM de la Iniciativa (columna "PM"); solo lo usan los boards de la 3ª plantilla. */
  pm?: string;
};

/** Quita solo el código "PMO-XXX" (y un "|" separador) al inicio del nombre de una Iniciativa.
 *  Conserva marcadores como "IMP |"/"EXPO |" porque el REQ del mismo nombre también los trae. */
const stripIniCode = (name: string) => name.replace(/^\s*PMO-?\d+\s*\|?\s*/i, "").trim();

/** Mapa nombre-normalizado de Iniciativa → Benefit Type. Registra el nombre completo y el nombre
 *  sin el código PMO, para que los REQ (que no traen el código) también hagan match. Solo valores no vacíos. */
export function buildBenefitTypeMap(iniItems: BoardItem[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const it of iniItems) {
    const bt = colText(it.column_values, INI_LOOKUP_COL.benefitType).trim();
    if (!bt) continue;
    const full = normName(it.name);
    if (!map.has(full)) map.set(full, bt);
    const stripped = normName(stripIniCode(it.name));
    if (stripped && !map.has(stripped)) map.set(stripped, bt);
  }
  return map;
}

/** Resuelve el Benefit Type por nombre: exacto (incluye nombre sin código PMO) o el nombre de la
 *  Iniciativa seguido de un sufijo tipo " - DTT" / " (FOCO)". "" si no hay match. */
export function lookupBenefitType(name: string, map: Map<string, string>): string {
  if (!name) return "";
  const key = normName(name);
  if (map.has(key)) return map.get(key)!;
  for (const [k, v] of map) {
    if (k.length > 6 && key.startsWith(k) && /^\s*[-(|]/.test(key.slice(k.length))) return v;
  }
  return "";
}

/** Salida de `buildIniLookup`: dos índices sobre las mismas Iniciativas —
 *  `byId` (clave primaria, código "PM-XXX" de la columna "Project ID") y
 *  `byName` (fallback legacy, nombre normalizado — ver `resolverIniDeBoard`). */
export interface IniLookup {
  byId: Map<string, IniLookupVal>;
  byName: Map<string, IniLookupVal>;
}

/** Lookup de Estrategia, Sponsor y CKU desde el board de Iniciativas — ver `IniLookup`.
 *  El Sponsor/CKU (email) se resuelve a nombre con el Directorio RH; si no hay match se deja el valor.
 *  El CKU se lee por TÍTULO de columna ("CKU"). Si dos Iniciativas comparten el mismo
 *  "Project ID" (dato mal cargado en Monday), gana la última — se avisa por consola
 *  para que se corrija en Monday, no en el código. */
export function buildIniLookup(
  iniItems: BoardItem[],
  hrItems: BoardItem[] = [],
): IniLookup {
  const resolveName = buildNameResolver(hrItems);
  const byId = new Map<string, IniLookupVal>();
  const byName = new Map<string, IniLookupVal>();
  for (const it of iniItems) {
    const val: IniLookupVal = {
      estrategia: colDisplay(it.column_values, INI_LOOKUP_COL.estrategia),
      sponsor:    resolveName(colDisplay(it.column_values, INI_LOOKUP_COL.sponsor)),
      cku:        resolveName(colByTitleAny(it.column_values, "CKU")),
      benefitType: colText(it.column_values, INI_LOOKUP_COL.benefitType).trim(),
      claseIni:   claseDeAprobacion(colText(it.column_values, INI_LOOKUP_COL.status)) ?? undefined,
      // Si la columna trae varias personas ("A, B") el PM es la primera.
      pm:         colText(it.column_values, INI_LOOKUP_COL.pm).split(",")[0].trim(),
    };
    byName.set(normName(it.name), val);

    const projectId = colText(it.column_values, INI_LOOKUP_COL.projectId).trim().toUpperCase();
    // Si dos iniciativas traen el mismo Project ID, se queda la última.
    if (projectId) byId.set(projectId, val);
  }
  return { byId, byName };
}

// ─────────────────────────────────────────────────────────────────────
// ESTRATEGIA 🔝 (Unidad de Negocio / País por estrategia)
// ─────────────────────────────────────────────────────────────────────
export const EST_COLS = { uNeg: "text_mkx5ehzc", pais: "text_mkx5fa5a", sponsor: "multiple_person_mkz54zk0" };

/** Mapa nombre-normalizado de Estrategia → { U Neg, País, Sponsor } desde "Estrategia 🔝".
 *  El Sponsor viene como email → se resuelve a nombre con el Directorio RH (fallback al valor). */
export function buildEstrategiaMap(estItems: BoardItem[], hrItems: BoardItem[] = []): Map<string, EstrategiaInfo> {
  const resolveName = buildNameResolver(hrItems);
  const map = new Map<string, EstrategiaInfo>();
  for (const it of estItems) {
    map.set(normName(it.name), {
      uNeg: colText(it.column_values, EST_COLS.uNeg).trim(),
      pais: colText(it.column_values, EST_COLS.pais).trim(),
      sponsor: resolveName(colText(it.column_values, EST_COLS.sponsor).trim()),
    });
  }
  return map;
}

/** Resuelve U Neg/País a partir del nombre de una estrategia (match por nombre normalizado). */
export function lookupEstrategia(
  map: Map<string, EstrategiaInfo>,
  estrategiaName: string,
): EstrategiaInfo | undefined {
  return estrategiaName ? map.get(normName(estrategiaName)) : undefined;
}

/** Asigna a cada board su PM = Resp (o PM, o Responsible) del primer item, y la Estrategia/
 *  Sponsor/CKU de su Iniciativa. El primer item ("Kick Off Project Meeting") es intencional:
 *  es el step que lidera el PM asignado al proyecto; los checkpoints de Aprobación/Revisión
 *  (VPA Validado/Aprobado, Cierre VMO, etc.) los aprueba PMO y NO identifican al PM. "Responsible"
 *  (board_relation) es el último fallback: en algunos boards el Kick Off trae el PM ahí en vez
 *  de en "Resp"/"PM". Si ninguna de las tres viene cargada, el board queda sin PM (vacío en
 *  Monday, no un bug del código). */
// Alias explícito board.id → nombre de Iniciativa, para boards cuyo nombre no matchea ni
// por igualdad ni por prefijo (renombrados sin actualizar la Iniciativa, código "PM-XXX"
// pegado sin "|", o abreviado — ej. "A&O NEW" vs "Air & Ocean"). Confirmado manualmente:
// son la misma iniciativa que la Iniciativa referenciada, solo que el nombre del board o
// de la Iniciativa se desvió de la convención "PM-XXX | Nombre" ↔ "Nombre".
const BOARD_INI_ALIAS_BY_ID: Record<string, string> = {
  "18416191689": "PM-011 | ROAD 🚛",  // PM-011 | ROAD 🚛 (viejo) — la Iniciativa quedó con el código pegado al nombre
  "18427419145": "PM-011 | ROAD 🚛",  // PM-011 | ROAD NEW🚛
  "18427447179": "Air & Ocean",        // PM-010 | A&O NEW ✈️🚢
  "18427168172": "DUCAfast Regional",  // PM-012 DUCAfast Reg⚡
};

/** Código de board (ej. "PM-013") sin espacios y en mayúsculas, para comparar. */
const boardCode = (boardName: string) => splitBoardName(boardName).code.trim().toUpperCase();

/** Resuelve la Iniciativa de un board. Prioridad:
 *   1) Project ID (código "PM-XXX" del board) contra `iniLookup.byId` — clave
 *      PRIMARIA desde 2026-09; una Iniciativa con ese Project ID cargado en
 *      Monday GANA sobre cualquier otra señal, incluso el alias manual de
 *      abajo (si el Project ID en Monday está mal cargado, se corrige ahí,
 *      no en el código — ver aviso de `buildIniLookup`).
 *   2) Fallback legacy, solo si NINGUNA Iniciativa tiene ese Project ID:
 *      match exacto por nombre, luego por prefijo, luego por alias explícito
 *      — la misma cadena que projEnrichBoards aplica a cada board, extraída
 *      para poder resolverla también para un board DISTINTO al que se está
 *      enriqueciendo (ver excepción PM-013 más abajo). */
function resolverIniDeBoard(
  board: { id: string; name: string },
  iniLookup: IniLookup,
): IniLookupVal | undefined {
  const code = boardCode(board.name);
  if (code && iniLookup.byId.has(code)) return iniLookup.byId.get(code);

  const key = normName(stripPmPrefix(board.name));
  let ini = iniLookup.byName.get(key);
  if (!ini) {
    for (const [iniKey, val] of iniLookup.byName) {
      if (iniKey.length > 4 && key.startsWith(iniKey)) { ini = val; break; }
    }
  }
  if (!ini && BOARD_INI_ALIAS_BY_ID[board.id]) {
    ini = iniLookup.byName.get(normName(BOARD_INI_ALIAS_BY_ID[board.id]));
  }
  return ini;
}

/**
 * Completa cada board de Proyectos con lo de su Iniciativa (PM, Estrategia, Sponsor, CKU, Benefit Type).
 * `clases` (las asignadas a mano, tabla clasificacion): un proyecto NACIDO EN LA APP (`deApp`) toma su tipo de beneficio de su Clase
 * (A = HardSaving, B/C = SoftSaving; regla del 2026-12-29), no de la Iniciativa; los que vienen de Monday siguen con la Iniciativa.
 */
export function projEnrichBoards(
  boards: { id: string; name: string; deApp?: boolean; archivado?: boolean }[],
  projData: ProjItem[],
  iniLookup: IniLookup = { byId: new Map(), byName: new Map() },
  clases: Record<string, ClaseEntry> = {},
): ProjBoard[] {
  const boardResp: Record<string, string> = {};
  projData.forEach((item) => {
    if (!(item.boardId in boardResp)) boardResp[item.boardId] = item.resp || item.pm || item.responsible || "";
  });
  // 3ª plantilla (VALOR Lite): sus items no traen al PM (el primero es una tarea cualquiera, p. ej.
  // "JC Rodas"); el PM del proyecto es el de la Iniciativa enlazada por Project ID ↔ código del board.
  const boardsLite = new Set<string>();
  const porBoard = new Map<string, ProjItem[]>();
  for (const item of projData) {
    const lista = porBoard.get(item.boardId);
    if (lista) lista.push(item); else porBoard.set(item.boardId, [item]);
  }
  for (const [boardId, items] of porBoard) if (esPlantillaLite(items)) boardsLite.add(boardId);

  // Excepción única: PM-013 no tiene Iniciativa propia en el board de
  // Iniciativas (no tiene la fuente base que alimenta a los demás proyectos),
  // así que Estrategia, Sponsor y CKU se toman de la Iniciativa de PM-003 —
  // es el mismo negocio y comparte esos tres datos. Benefit Type NO entra en
  // esta excepción: sigue su resolución normal (propia de PM-013, vacía si no
  // hay match, igual que cualquier otro board sin Iniciativa).
  const boardPM003 = boards.find((b) => boardCode(b.name) === "PM-003");
  const iniPM003 = boardPM003 ? resolverIniDeBoard(boardPM003, iniLookup) : undefined;

  return boards.map((b) => {
    const key = normName(stripPmPrefix(b.name));
    const ini = resolverIniDeBoard(b, iniLookup);
    const iniCompartida = boardCode(b.name) === "PM-013" && iniPM003 ? iniPM003 : ini;

    // Excepción única: el Sponsor de "DUCAfast SV" siempre es Javier Claros.
    const sponsor = key.includes("ducafast sv") ? "Javier Claros" : (iniCompartida?.sponsor || "");
    return {
      ...b,
      pm: (boardsLite.has(b.id) ? ini?.pm : "") || boardResp[b.id] || "",
      estrategia: iniCompartida?.estrategia || "",
      sponsor,
      cku: iniCompartida?.cku || "",
      benefitType: b.deApp ? beneficioDeClase(claseDeBoard(b, clases)) : (ini?.benefitType || ""),
      // Solo la Iniciativa PROPIA del proyecto (PM-013 no hereda la de PM-003: no la aprobaron como a él).
      iniClase: ini?.claseIni,
    };
  });
}
