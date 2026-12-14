// Datos base compartidos por la tabla de Players (Control Tower y /players):
// salud por board (EVM) y lista ordenada de PMs. Una sola fuente para ambas vistas.

import { calidadActividadCku, entregablesDelCku } from "@/lib/dashboard";
import { entregableCompletado } from "@/lib/surveyCku";
import { calcBoardMetrics, type BoardHealthData } from "@/lib/proj";
import type { DelayMap } from "@/lib/delay";
import { RH_EMAIL_COL, RH_ROLE_COL } from "@/lib/dashboardData";
import { buildAllProjectMetrics, boardHealthFromMetrics, npsStepIds } from "@/lib/projectMetrics";
import { buildProjectSummary } from "@/lib/projSummary";
import type { DirectorioEntry, IniItem, MondayItem, NpsRecord, ProjBoard, ProjItem, ProjItemBaseline, ProjSubitem, ReqItem } from "@/types";

/** Portafolio asignado a cada PM (orden fijo en la lista de PMs). */
export const PM_PORTFOLIO: Record<string, { prefix: string; name: string }> = {
  "Luis Aguilar": { prefix: "α", name: "Portafolio Alfa" },
  "David Guzmán": { prefix: "β", name: "Portafolio Beta" },
  "Daniela Alvarez": { prefix: "γ", name: "Portafolio Gamma" },
};

export const pmLabel = (pm: string) => {
  const p = PM_PORTFOLIO[pm];
  return p ? `${p.prefix} ${p.name}` : pm;
};

/** SPI/CPI/Scope/EVM de cada board (medición única de projectMetrics.ts) y si
 *  el proyecto ya está Completado (para ocultarlo de listados, sin tocar el KPI).
 *  `ac` (costo actual de Monday) sale de calcBoardMetrics, su única fuente. */
export function buildBoardMaps(
  proj: ProjItem[],
  projBoards: ProjBoard[],
  projItemBaselines: Record<string, ProjItemBaseline>,
) {
  const projMetricsByBoard = new Map(
    buildAllProjectMetrics(projBoards, proj, { baselines: projItemBaselines }).map((m) => [m.boardId, m]),
  );
  const boardHealthMap = new Map<string, BoardHealthData>();
  const boardCompleteMap = new Map<string, boolean>();
  projBoards.forEach((b) => {
    const m = projMetricsByBoard.get(b.id);
    if (!m) return;
    const boardItems = proj.filter((r) => r.boardId === b.id);
    const { ac } = calcBoardMetrics(boardItems, projItemBaselines);
    boardHealthMap.set(b.id, boardHealthFromMetrics(m, ac));
    boardCompleteMap.set(b.id, buildProjectSummary(boardItems).completion.isComplete);
  });
  return { boardHealthMap, boardCompleteMap };
}

/** PMs con Iniciativas o PML activos, en el orden fijo de PM_PORTFOLIO (los demás al final). */
export function listPMs(ini: IniItem[], req: ReqItem[]): string[] {
  const order = Object.keys(PM_PORTFOLIO);
  return [...new Set([
    ...ini.filter((r) => r.pm && r.estado !== "SKIP").map((r) => r.pm),
    ...req.filter((r) => r.pm && r.estado !== "CERRADO").map((r) => r.pm),
  ])].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

// ── Players por CKU ───────────────────────────────────────────────────
/** CKUs que se miden como "players" en /players. */
export const PLAYER_CKUS = ["Javier Juarez", "Victoria Escobar"];
/** El CKU que lleva Implementación (página ROI): su meta y Profit del mes entran a la Confirmación
 *  de su Beneficio (ver computeBenefitKpiCku e implementacionDelMes). */
export const CKU_CON_IMPLEMENTACION = "Victoria Escobar";

const normName = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** `a` puede traer varios CKUs separados por coma («Ana, Luis»: una Iniciativa con varios CKUs); basta con que `b` sea uno de ellos. */
export const sameCku = (a: string | undefined, b: string) => {
  const quiero = normName(b);
  return (a ?? "").split(",").some((x) => normName(x) === quiero);
};

/** CKU (de PLAYER_CKUS) al que pertenece este correo según el Directorio RH, o null si el
 *  correo no está en el Directorio o esa persona no es uno de los players. Es lo que permite
 *  que un usuario con rol CKU vea solo su propia información. */
export function ckuDeEmail(directorio: DirectorioEntry[], email: string): string | null {
  const want = email.trim().toLowerCase();
  if (!want) return null;
  const nombre = directorio.find((d) => d.email.trim().toLowerCase() === want)?.name;
  return nombre ? PLAYER_CKUS.find((c) => sameCku(nombre, c)) ?? null : null;
}

/** Las Iniciativas en "Sin Valor Def" (estado EN_ESPERA) no se toman en cuenta en Players:
 *  ni en el conteo, ni en la lista de lo que maneja cada CKU, ni en sus métricas. */
export const cuentaEnPlayers = (i: IniItem) => i.estado !== "EN_ESPERA" && i.estado !== "REGRESADA" && i.estado !== "NO_APROBADA";

export interface CkuScope {
  cku: string;
  ini: IniItem[];
  req: ReqItem[];
  proj: ProjItem[];
  projBoards: ProjBoard[];
  npsRecords: NpsRecord[];
}

/** Recorta los datos a lo vinculado a un CKU (Iniciativas y PML con ese CKU; Proyectos
 *  que lo heredan de su Iniciativa) y los re-etiqueta con `pm = cku`, para reutilizar
 *  sin cambios todas las métricas por PM (calcPmMetrics). El NPS se asigna por las
 *  encuestas lanzadas desde esos PML y desde el step "Encuesta para NPS" de esos proyectos. */
export function buildCkuScope(
  cku: string,
  data: { ini: IniItem[]; req: ReqItem[]; proj: ProjItem[]; projBoards: ProjBoard[]; npsRecords: NpsRecord[] },
): CkuScope {
  const mine = (v: string | undefined) => sameCku(v, cku);
  const ini = data.ini.filter((r) => mine(r.cku) && cuentaEnPlayers(r)).map((r) => ({ ...r, pm: cku }));
  const req = data.req.filter((r) => mine(r.cku)).map((r) => ({ ...r, pm: cku }));
  const projBoards = data.projBoards.filter((b) => mine(b.cku)).map((b) => ({ ...b, pm: cku }));
  const boardIds = new Set(projBoards.map((b) => b.id));
  const proj = data.proj.filter((p) => boardIds.has(p.boardId));

  const surveyIds = npsStepIds(proj);
  req.forEach((r) => surveyIds.add(r.id));
  // NPS propio: solo encuestas ENVIADAS POR ESTE CKU sobre sus PML/proyectos (las de los PM no cuentan).
  // Más las encuestas NPS que el propio CKU creó desde /players (ckuEncuesta): esas no dependen de un PML o proyecto.
  const npsRecords = data.npsRecords
    .filter((r) => mine(r.cku) && (r.ckuEncuesta || (r.reqId && surveyIds.has(r.reqId))))
    .map((r) => ({ ...r, pm: cku, cku }));

  return { cku, ini, req, proj, projBoards, npsRecords };
}

// ── Filtro por mes (Players por CKU) ─────────────────────────────────────
// Una actividad (subitem) corresponde al mes de su entregable si éste ya CERRÓ (Status Done con End Date: el mes
// del cierre, pedido del usuario 2026-12-14) y, mientras el entregable sigue abierto, al mes de su Limit Date: el mes
// en que debía entregarse, sin importar si después se le movió la fecha (New Limit Date). Las que no tienen mes
// (entregable abierto y sin Limit Date) no pertenecen a ninguno. Ver mesDeActividad.

/** "2026-10": el mes de una fecha (hora local, como las fechas de Monday ya parseadas). */
export const claveMesDe = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const MESES_LARGO = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/** "2026-10" → "Octubre 2026". */
export function etiquetaMesLargo(clave: string): string {
  const [a, m] = clave.split("-");
  const i = Number(m) - 1;
  return i >= 0 && i < 12 ? `${MESES_LARGO[i]} ${a}` : clave;
}

/** El mes ("YYYY-MM") en que cuenta una actividad: el del cierre de su entregable si ya cerró (Status Done con End Date;
 *  así todo lo de un entregable cerrado en diciembre se mide en diciembre aunque sus actividades vencieran antes), y si
 *  no, el de su Limit Date. null = no pertenece a ningún mes. */
export function mesDeActividad(p: ProjItem, s: ProjSubitem): string | null {
  if (entregableCompletado(p.status) && p.endDate) return claveMesDe(p.endDate);
  return s.deadline ? claveMesDe(s.deadline) : null;
}

/** Los meses (cronológicos, "YYYY-MM") con al menos una actividad que ya tenga algo que medir: un
 *  veredicto de entrega (cerró con fechas) o una calidad (ver calidadActividadCku). Los meses con
 *  actividades solo pendientes (Future Steps…) no salen: seleccionarlos no mostraría nada. */
export function mesesConActividades(proj: ProjItem[]): string[] {
  const meses = new Set<string>();
  for (const p of proj) {
    for (const s of p.subitems) {
      const mes = mesDeActividad(p, s);
      if (mes && (s.entrega !== null || calidadActividadCku(s) !== null)) meses.add(mes);
    }
  }
  return [...meses].sort();
}

// ── PML por mes ─────────────────────────────────────────────────────────
// Con un mes elegido, un PML cuenta en Cumplimiento y Calidad SOLO en el mes en que se CERRÓ (pedido del usuario
// 2026-12-07; antes contaba en todos los meses). El cierre es «R Done»: la fecha real de su fase Cierre ROI, la
// misma que define su veredicto de entrega (ver calcReqOnTime en lib/req.ts). Un PML sin R Done no pertenece a
// ningún mes (como una actividad sin Limit Date). EVM y Beneficio NO se filtran: siguen con todos los PML.

/** Fecha de cierre de un PML («R Done»), o null si no la tiene. */
export const fechaCierrePml = (r: ReqItem): Date | null =>
  r.onTime.phases.find((p) => p.name === "Cierre ROI")?.actual ?? null;

/** PML cerrados en el mes (`mes` null = todos, el mismo arreglo). No modifica el original. */
export function pmlsDelMes(req: ReqItem[], mes: string | null): ReqItem[] {
  if (!mes) return req;
  return req.filter((r) => { const c = fechaCierrePml(r); return !!c && claveMesDe(c) === mes; });
}

/** Meses en que se cerró algún PML que se mide: con veredicto de entrega (Cumplimiento) o CERRADO (Calidad). */
export function mesesConPmlCerrados(req: ReqItem[]): string[] {
  const meses = new Set<string>();
  for (const r of req) {
    const c = fechaCierrePml(r);
    if (c && (r.onTime.verdict !== "n/a" || r.estado === "CERRADO")) meses.add(claveMesDe(c));
  }
  return [...meses].sort();
}

/** Un entregable o PML cerrado en el mes (bloque «Entregables cerrados en …» de /players, para su Encuesta NPS). */
export interface CerradoDelMes {
  tipo: "entregable" | "pml";
  /** El mismo id y nombre que usa el botón en el detalle: así abre la MISMA encuesta (una por entregable). */
  id: string;
  nombre: string;
  /** Proyecto (board) del entregable, o "PML". */
  origen: string;
  /** End Date del item / R Done del PML. */
  cierre: Date;
}

/**
 * Entregables y PML que se CERRARON en el mes, para crear su Encuesta NPS desde la vista de ese mes (pedido del usuario
 * 2026-12-07). Con un mes elegido el detalle lista cada entregable en el mes del Limit Date de sus actividades, así que
 * uno cerrado en diciembre con actividades de noviembre no salía en diciembre, ni su botón. Es SOLO informativo: no
 * cambia ningún indicador. Entregable = item de la Fase 3 a cargo del CKU (entregablesDelCku) con Status Done y End Date
 * en el mes (el mismo criterio de «completado» que el botón); PML = CERRADO con R Done en el mes. `proj` y `req` van
 * completos (sin recortar al mes).
 */
export function cerradosDelMes(proj: ProjItem[], req: ReqItem[], cku: string, mes: string): CerradoDelMes[] {
  const out: CerradoDelMes[] = [];
  for (const p of entregablesDelCku(proj, cku)) {
    if (entregableCompletado(p.status) && p.endDate && claveMesDe(p.endDate) === mes) {
      out.push({ tipo: "entregable", id: p.id, nombre: p.name, origen: p.boardName ?? "", cierre: p.endDate });
    }
  }
  for (const r of req) {
    const c = fechaCierrePml(r);
    if (r.estado === "CERRADO" && c && claveMesDe(c) === mes) out.push({ tipo: "pml", id: r.id, nombre: r.name, origen: "PML", cierre: c });
  }
  return out.sort((a, b) => a.cierre.getTime() - b.cierre.getTime() || a.nombre.localeCompare(b.nombre, "es"));
}

/** Meses que ofrece el dropdown de /players: los que tienen algo que medir — actividades (mesesConActividades) o PML
 *  cerrados (mesesConPmlCerrados) — y, SIEMPRE, el mes en curso aunque todavía no tenga nada cerrado (pedido del
 *  usuario 2026-12-07: antes no salía hasta que cerrara algo en él y la página abría en «Todos los meses»). */
export function mesesDelDropdown(proj: ProjItem[], mesEnCurso: string, pmls: ReqItem[] = []): string[] {
  const meses = new Set([...mesesConActividades(proj),...mesesConPmlCerrados(pmls), mesEnCurso]);
  return [...meses].sort();
}

/** Deja en cada item solo las actividades que cuentan en el mes (ver mesDeActividad; `mes` null = todas, el mismo
 *  arreglo). Los items se conservan aunque se queden sin actividades: la plantilla de un board se
 *  decide con sus items (ver esPlantillaNueva), así que no se pueden quitar. No modifica el original. */
export function proyectosDelMes(proj: ProjItem[], mes: string | null): ProjItem[] {
  if (!mes) return proj;
  return proj.map((p) => (p.subitems.length === 0 ? p : { ...p, subitems: p.subitems.filter((s) => mesDeActividad(p, s) === mes) }));
}

/** Para un CKU, el responsable que PENALIZA es "CKU" (no "PM"). La lógica de excusa
 *  (lateExcused) está escrita para "PM", así que se intercambian PM ↔ CKU en las
 *  atribuciones: lo atribuido a "CKU" pasa a penalizar y lo atribuido a "PM" se excusa.
 *  Sin asignar sigue penalizando y el resto de responsables siguen excusando. */
export function swapPmCku(map: DelayMap): DelayMap {
  const out: DelayMap = {};
  for (const [id, a] of Object.entries(map)) {
    out[id] = a.responsible === "PM" ? { ...a, responsible: "CKU" }
      : a.responsible === "CKU" ? { ...a, responsible: "PM" }
      : a;
  }
  return out;
}

/** Nombre canónico (el de PLAYER_CKUS) de un nombre del Directorio, o el mismo nombre si no es un player. */
export const nombreCkuCanonico = (nombre: string): string => PLAYER_CKUS.find((c) => sameCku(nombre, c)) ?? nombre;

/** Correo (en minúsculas) de la persona con ese nombre en el Directorio RH, o "" si no está. Sirve para que el correo del CKU
 *  quede en una encuesta que crea un Admin por él. */
export function emailDeCkuPorNombre(hrItems: MondayItem[], nombre: string): string {
  for (const it of hrItems) {
    if (!sameCku(it.name, nombre)) continue;
    const mail = it.column_values.find((c) => c.id === RH_EMAIL_COL)?.text ?? "";
    if (mail.trim()) return mail.trim().toLowerCase();
  }
  return "";
}

/** Nombre del CKU dueño de este correo según el Directorio RH (Role incluye "CKU"), o
 *  null si la persona no es CKU. Es lo que marca una encuesta como "enviada por un CKU". */
export function ckuNameForEmail(hrItems: MondayItem[], email: string): string | null {
  const want = email.trim().toLowerCase();
  if (!want) return null;
  for (const it of hrItems) {
    const text = (id: string) => it.column_values.find((c) => c.id === id)?.text ?? "";
    if (text(RH_EMAIL_COL).trim().toLowerCase() !== want) continue;
    const roles = text(RH_ROLE_COL).split(",").map((r) => r.trim().toUpperCase());
    if (roles.includes("CKU")) return it.name;
  }
  return null;
}
