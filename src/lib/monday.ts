// src/lib/monday.ts
// SOLO SERVIDOR. Usa MONDAY_API_KEY (sin NEXT_PUBLIC_) → nunca llega al cliente.
// Este módulo solo debe importarse desde Route Handlers / código de servidor.

import { conCache, HORA, MINUTO } from "@/lib/cacheServidor";
import { conLosDeLaApp, decidirFuente, fuenteDatos, type FuenteEfectiva } from "@/lib/fuenteDatos";
import { soloBoardsDeProyecto } from "@/lib/proj";
import { reunionesParaCalendario } from "@/lib/reuniones";
import { unirCalendarios } from "@/lib/reunionesImportacion";
import type {
  CalMeetingRaw,
  DashboardRaw,
  MondayItem,
  ProjBoardRaw,
  ReminderEnvio,
  SheetRow,
} from "@/types";

const MONDAY_URL = "https://api.monday.com/v2";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Falta la variable de entorno ${name} en .env.local`);
  return v;
}

interface MondayResponse<T> {
  data: T;
  errors?: { message: string }[];
}

/** Exportada para la copia de Monday en Supabase (lib/mondayMirrorSync.ts). */
export async function mondayFetch<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await fetch(MONDAY_URL, {
    method: "POST",
    headers: {
      Authorization: env("MONDAY_API_KEY"),
      "Content-Type": "application/json",
      "API-Version": "2024-01",
    },
    body: JSON.stringify(variables ? { query, variables } : { query }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Monday HTTP ${res.status}`);
  const json = (await res.json()) as MondayResponse<T>;
  if (json.errors) throw new Error(json.errors[0].message);
  return json.data;
}

/** Los Apps Script de Google tardan de 4 a 5 s en responder y estaban en el camino de cada carga del tablero (y de Gestión de
 *  Iniciativas). Su última copia se sirve al instante y se renueva en segundo plano (ver cacheServidor): FRESCA 5 min; hasta 24 h
 *  se sirve mientras se renueva; más vieja, se espera a Google como antes. `fresco` (el cron del histórico) siempre va a la fuente. */
const CACHE_APPS_SCRIPT = { frescoMs: 5 * MINUTO, vigenteMs: 24 * HORA, persistir: true } as const;

export interface OpcionesFuente {
  /** Ir a la fuente aunque haya copia (el histórico semanal no se guarda con datos de una copia). */
  fresco?: boolean;
  /** Solo el dashboard: sin SU copia (el botón «Actualizar», la recarga tras guardar algo), pero con las copias de los
   *  Apps Script, que tienen su propio ritmo. */
  sinCopia?: boolean;
}

/** Web App de Google (Apps Script) TAL CUAL: calendario + hoja, sin las reuniones de la app ni caché. Lo usa la importación del histórico.
 *  Retrocompatible: si la respuesta es un array (formato viejo) = solo calendario. Lanza si no responde. */
export async function fetchWebAppCrudo(): Promise<{ calData: CalMeetingRaw[]; sheetRows: SheetRow[] }> {
  const res = await fetch(env("CALENDAR_WEBAPP_URL"), { redirect: "follow", cache: "no-store" });
  if (!res.ok) throw new Error(`Calendario (Apps Script): HTTP ${res.status}`);
  const json = await res.json();
  return Array.isArray(json)
    ? { calData: json as CalMeetingRaw[], sheetRows: [] as SheetRow[] }
    : { calData: (json.calendar ?? []) as CalMeetingRaw[], sheetRows: (json.sheet ?? []) as SheetRow[] };
}

/** El calendario del sistema: las reuniones de la base (agendadas desde la app o importadas) más lo que todavía sirva el Apps Script,
 *  sin repetir la misma reunión (la de la base gana). Cuando el histórico ya esté importado y se apague el Apps Script, queda solo la base.
 *  Lo de la base se lee siempre al momento (una reunión recién agendada se ve ya); solo lo del Apps Script sale de la copia. */
export async function fetchWebApp(opciones: OpcionesFuente = {}): Promise<{ calData: CalMeetingRaw[]; sheetRows: SheetRow[] }> {
  const [web, deLaApp] = await Promise.all([
    conCache({ clave: "calendario-webapp", ...CACHE_APPS_SCRIPT, forzar: opciones.fresco, traer: fetchWebAppCrudo })
      .catch((e) => { console.warn("WebApp fetch failed:", e); return null; }),
    reunionesAgendadasEnApp(),
  ]);
  return web ? { ...web, calData: unirCalendarios(deLaApp, web.calData) } : { calData: deLaApp, sheetRows: [] };
}

/** Las reuniones agendadas desde la app (tabla reuniones), con la forma del calendario; si no se pueden leer, no hay (nunca rompe el dashboard). */
async function reunionesAgendadasEnApp(): Promise<CalMeetingRaw[]> {
  try { return await reunionesParaCalendario(); } catch (e) { console.warn("Reuniones de la app: no se pudieron leer:", e instanceof Error ? e.message : e); return []; }
}

/** Web App del Apps Script de recordatorios: devuelve el registro de correos enviados (con la misma caché que el calendario).
 *  Opcional: si REMINDERS_WEBAPP_URL no está configurado o falla (y no hay copia), retorna []. */
export async function fetchReminderLog(opciones: OpcionesFuente = {}): Promise<ReminderEnvio[]> {
  const url = process.env.REMINDERS_WEBAPP_URL;
  if (!url) return [];
  try {
    return await conCache({
      clave: "recordatorios-webapp", ...CACHE_APPS_SCRIPT, forzar: opciones.fresco,
      traer: async () => {
        const res = await fetch(url, { redirect: "follow", cache: "no-store" });
        if (!res.ok) throw new Error(`Recordatorios (Apps Script): HTTP ${res.status}`);
        const json = await res.json();
        return (json.envios ?? []) as ReminderEnvio[];
      },
    });
  } catch (e) {
    console.warn("Reminder log fetch failed:", e);
    return [];
  }
}

// ── Queries ────────────────────────────────────────────────────────────
const boardItemsQuery = (boardId: string) =>
  `{ boards(ids:[${boardId}]) { items_page(limit:500) { items { id name group { title } column_values { id text } } } } }`;

// Query "rica": además del texto y el título de columna (para match por nombre, ej. CKU),
// trae display_value de columnas mirror/board_relation (Estrategia, Sponsor).
// Se usa para Iniciativas y REQ (ambos con relación a "Estrategia 🔝").
const richBoardQuery = (boardId: string) =>
  `{ boards(ids:[${boardId}]) { items_page(limit:500) { items { id name group { title } column_values { id text column { title } ... on MirrorValue { display_value } ... on BoardRelationValue { display_value } } } } } }`;

// Board "Estrategia 🔝": nombre + U Neg + País + Sponsor (people; suele venir como email).
const estBoardQuery = (boardId: string) =>
  `{ boards(ids:[${boardId}]) { items_page(limit:500) { items { id name column_values(ids:["text_mkx5ehzc","text_mkx5fa5a","multiple_person_mkz54zk0"]) { id text } } } } }`;

// column.settings_str: labels configuradas de columnas Status (StatusSelect las
// usa para el dropdown). subitems.board.id: board OCULTO de subitems — distinto
// del board del item padre, lo exige la mutación de status de un hito. email:
// dirección única del item/hito para actualizar su bitácora por correo (mismo
// feed que create_update — BitacoraModal la muestra para copiar).
const projBoardsQuery = (ids: string) =>
  `{ boards(ids:[${ids}]) { id name items_page(limit:500) { items { id name email group { title } column_values { id text column { title settings_str } ... on BoardRelationValue { display_value } ... on MirrorValue { display_value } } subitems { id name email board { id } column_values { id text column { title settings_str } ... on BoardRelationValue { display_value } ... on MirrorValue { display_value } } } } } } }`;

/** Descubre los boards de la carpeta de Proyectos (id + nombre, sin items —
 *  barato). Exportada: el refresh de un solo board (ver
 *  /api/dashboard/board/[boardId]) la necesita para resolver excepciones que
 *  dependen de conocer TODOS los boards (ej. PM-013 hereda de PM-003, ver
 *  resolverIniDeBoard en proj.ts), aunque solo traiga los items de uno. */
export async function discoverProjBoards(): Promise<{ id: string; name: string }[]> {
  const data = await mondayFetch<{
    folders: { children: { id: string; name: string }[] }[];
  }>(`{ folders(ids:[${env("MONDAY_PROJ_FOLDER_ID")}]) { children { id name } } }`);
  return soloBoardsDeProyecto(data.folders?.[0]?.children ?? []);
}

/** Trae los items de UN SOLO board de Proyectos — la parte cara del refresh
 *  por proyecto (ver /api/dashboard/board/[boardId]). Mismo shape/columnas
 *  que projBoardsQuery, sin traer los otros 13 boards. */
export async function fetchProjBoardRaw(boardId: string): Promise<ProjBoardRaw> {
  const data = await mondayFetch<{ boards: ProjBoardRaw[] }>(projBoardsQuery(boardId));
  const board = data.boards?.[0];
  if (!board) throw new Error(`Board ${boardId} no encontrado`);
  return board;
}

/** De dónde se leen AHORA los datos de Monday en este servidor: la fuente configurada
 *  (FUENTE_DATOS), salvo que sea «tableros» y la última sincronización correcta sea vieja o no se
 *  pueda consultar → Monday (respaldo automático; ver lib/fuenteDatos.ts). */
export async function fuenteEfectiva(): Promise<FuenteEfectiva> {
  const configurada = fuenteDatos();
  if (configurada === "monday") return decidirFuente(configurada, null);
  let ultima: string | null;
  try {
    const { ultimaSincronizacion } = await import("@/features/tableros/datos/fuente-dashboard");
    ultima = await ultimaSincronizacion();
  } catch (e) {
    console.error("FUENTE_DATOS=tableros: no se pudo consultar la última sincronización; se lee de Monday.", e);
    return { configurada, fuente: "monday", actualizadoAl: null, motivo: "No se pudo consultar la última sincronización." };
  }
  const f = decidirFuente(configurada, ultima);
  if (f.fuente !== configurada) console.warn(`FUENTE_DATOS=tableros, pero se lee de Monday: ${f.motivo}`);
  return f;
}

/** Todo lo que necesita el refresh de UN board de Proyectos: la lista de todos
 *  los boards, los items de ese board, Iniciativas y el Directorio RH. Con
 *  FUENTE_DATOS=tableros sale de los tableros de Supabase (`projRaw` null = no
 *  existe ese proyecto); si no, de Monday. */
export async function fetchProjBoardConContexto(boardId: string): Promise<{
  allBoardsMeta: { id: string; name: string }[]; projRaw: ProjBoardRaw | null; iniItems: MondayItem[]; hrItems: MondayItem[];
}> {
  if ((await fuenteEfectiva()).fuente === "tableros") {
    const { proyectoDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
    return proyectoDesdeTableros(boardId);
  }
  // Un proyecto cuya fuente es la app (nacido de una Iniciativa, o traído de Monday y cortado) se lee de su tablero, no de Monday.
  const propios = await proyectosPropios(boardId); // la lista de todos, con los items solo del que se pide
  const esPropio = propios.projBoards.some((b) => b.id === boardId);
  const [boardsMonday, projRaw, { iniItems, hrItems }] = await Promise.all([
    discoverProjBoards(),
    esPropio ? Promise.resolve(propios.projRaw[0] ?? null) : fetchProjBoardRaw(boardId),
    fetchIniAndHrRaw(),
  ]);
  return { allBoardsMeta: conLosDeLaApp(boardsMonday, propios.projBoards), projRaw, iniItems, hrItems };
}

/**
 * Los proyectos cuya fuente es la app aunque lo demás se lea de Monday: los nacidos de una Iniciativa aprobada (sin board en Monday) y
 * los traídos de Monday ya cortados (ver proyectosDeIniciativas). Nunca lanza: si falla, se avisa y la app sigue solo con Monday.
 */
async function proyectosPropios(soloId?: string): Promise<{ projBoards: { id: string; name: string }[]; projRaw: ProjBoardRaw[] }> {
  try {
    const { proyectosDeIniciativas } = await import("@/features/tableros/datos/fuente-dashboard");
    return await proyectosDeIniciativas(soloId);
  } catch (e) {
    console.error("No se pudieron leer los proyectos nacidos de Iniciativas (se siguen mostrando los de Monday).", e);
    return { projBoards: [], projRaw: [] };
  }
}

/** Iniciativas + Directorio RH — lo que necesita `buildIniLookup` para
 *  enriquecer un board (Estrategia/Sponsor/CKU/Benefit Type). Mismo fetch que
 *  hace el dashboard completo, aislado para el refresh de un solo board. */
export async function fetchIniAndHrRaw(): Promise<{ iniItems: MondayItem[]; hrItems: MondayItem[] }> {
  type BoardsResp = { boards: { items_page: { items: MondayItem[] } }[] };
  const [iniData, hrData, cortes] = await Promise.all([
    mondayFetch<BoardsResp>(richBoardQuery(env("MONDAY_INI_BOARD_ID"))),
    mondayFetch<BoardsResp>(boardItemsQuery(env("MONDAY_RH_BOARD_ID"))),
    cortesDeTableros(),
  ]);
  return {
    iniItems: cortes.iniItems ?? iniData.boards[0]?.items_page.items ?? [],
    hrItems: cortes.hrItems ?? hrData.boards[0]?.items_page.items ?? [],
  };
}

/**
 * Iniciativas, Estrategia, PML (su tablero dejó de sincronizarse) y el Directorio RH ya cortados de Monday: salen de la app aunque
 * lo demás se lea de Monday, porque su board de Monday quedó congelado. Nunca lanza: si falla, se avisa y se usa Monday.
 */
async function cortesDeTableros(): Promise<{ iniItems?: MondayItem[]; estrategiaItems?: MondayItem[]; reqItems?: MondayItem[]; hrItems?: MondayItem[] }> {
  try {
    const { cortadosDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
    return await cortadosDesdeTableros();
  } catch (e) {
    console.error("No se pudieron leer Iniciativas/Estrategia/PML de la app (corte); se usan los de Monday, que pueden estar congelados.", e);
    return {};
  }
}

// El Directorio RH cambia poco y se consulta en cada acción de encuestas (¿quién es CKU?, su correo): se guarda unos
// minutos en memoria, con una sola consulta en vuelo a la vez y, ante un fallo transitorio, la última copia buena.
const HR_TTL_MS = 5 * 60_000;
let hrCache: { items: MondayItem[]; at: number } | null = null;
let hrInflight: Promise<MondayItem[]> | null = null;

/** Solo el Directorio RH (para saber el Role de quien envía una encuesta). De Monday, con caché de HR_TTL_MS;
 *  con FUENTE_DATOS=tableros (y la sincronización al día), el directorio de la app (`personas`, misma forma). */
export async function fetchHrItems(): Promise<MondayItem[]> {
  if ((await fuenteEfectiva()).fuente === "tableros") {
    const { hrItemsDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
    return hrItemsDesdeTableros();
  }
  // Directorio RH cortado de Monday: manda la app, también cuando lo demás se lee de Monday.
  try {
    const { directorioCortado } = await import("@/features/tableros/datos/personas");
    if (await directorioCortado()) {
      const { hrItemsDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
      return hrItemsDesdeTableros();
    }
  } catch (e) {
    console.error("No se pudo revisar el corte del Directorio RH; se lee de Monday.", e);
  }
  if (hrCache && Date.now() - hrCache.at < HR_TTL_MS) return hrCache.items;
  if (hrInflight) return hrInflight;
  hrInflight = (async () => {
    try {
      const data = await mondayFetch<{ boards: { items_page: { items: MondayItem[] } }[] }>(
        boardItemsQuery(env("MONDAY_RH_BOARD_ID")),
      );
      const items = data.boards[0]?.items_page.items ?? [];
      hrCache = { items, at: Date.now() };
      return items;
    } catch (err) {
      if (hrCache) return hrCache.items;
      throw err;
    } finally {
      hrInflight = null;
    }
  })();
  return hrInflight;
}

// ── Copia del dashboard (cacheServidor) ──────────────────────────────────
// Leer los tableros (o Monday) y los Apps Script es la parte cara. Al ABRIR la app se sirve la última copia: de menos de 1 min,
// tal cual; de 1 a 15 min, al instante y se renueva en segundo plano (la carga siguiente ya trae lo nuevo); más vieja, se
// espera a la fuente. La copia vive en memoria y, comprimida, en cache_externo: en Vercel cada función arranca sin memoria y
// sin ella la primera carga siempre esperaba a la fuente. Una sola lectura a la fuente a la vez; si falla, se sirve la copia.
// «Actualizar» y la recarga tras guardar algo piden `sinCopia` (ver DataContext): ven lo último.
const COPIA_DASHBOARD = { clave: "dashboard-raw", frescoMs: MINUTO, vigenteMs: 15 * MINUTO, persistir: true, comprimir: true } as const;

/** Single Fetch con la copia de arriba. `fresco` (el cron del histórico semanal): todo de la fuente, sin ninguna copia. */
export async function fetchDashboardRaw(opciones: OpcionesFuente = {}): Promise<DashboardRaw> {
  if (opciones.fresco) return fetchDashboardRawUncached(opciones);
  return conCache({ ...COPIA_DASHBOARD, forzar: opciones.sinCopia, traer: () => fetchDashboardRawUncached() });
}

/** Lo que el route handler llena desde Supabase (bases, atribuciones, On Hold…). */
const DATOS_DE_LA_APP_VACIOS = {
  baselines: {}, projItemBaselines: {}, npsRecords: [], delayAttributions: {}, reprocesoAttributions: {},
  metodologiaCalifs: {}, atrasoDetalles: {}, boardAlcance: {}, onHold: { proyectos: {}, pml: {} }, clases: {},
} satisfies Partial<DashboardRaw>;

/** FUENTE_DATOS=tableros (Fase 6): lo de Monday sale de los tableros de Supabase, que la
 *  sincronización mantiene al día; calendario, hoja y recordatorios, de Apps Script como siempre.
 *  `fetchedAt` es cuándo empezó la última sincronización (de cuándo son los datos de Monday). */
async function fetchDashboardRawDeTableros(opciones: OpcionesFuente): Promise<DashboardRaw> {
  const { fuenteMondayDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
  const [{ fuente, actualizadoAl }, webApp, reminderLog] = await Promise.all([
    fuenteMondayDesdeTableros(), fetchWebApp(opciones), fetchReminderLog(opciones),
  ]);
  if (!fuente.iniItems.length) throw new Error("Iniciativas: el tablero está vacío o no existe en Supabase");
  if (!fuente.reqItems.length) throw new Error("REQ: el tablero de PML está vacío o no existe en Supabase");
  return {
    ...fuente,
    calData: webApp.calData,
    sheetRows: webApp.sheetRows,
    ...DATOS_DE_LA_APP_VACIOS,
    reminderLog,
    fetchedAt: actualizadoAl ?? new Date().toISOString(),
  };
}

/** Trae TODO de Monday/Apps Script en paralelo y devuelve datos crudos serializables.
 *  Degrada con parciales: las fuentes de enriquecimiento (RH, Estrategia, calendario,
 *  boards de Proyectos) que fallen quedan vacías; Iniciativas y REQ son obligatorias. */
async function fetchDashboardRawUncached(opciones: OpcionesFuente = {}): Promise<DashboardRaw> {
  if ((await fuenteEfectiva()).fuente === "tableros") {
    // Si leer los tableros falla, se cae a Monday en vez de dejar la app sin datos.
    try { return await fetchDashboardRawDeTableros(opciones); }
    catch (e) { console.error("FUENTE_DATOS=tableros: no se pudo leer de los tableros; se lee de Monday.", e); }
  }
  const iniId = env("MONDAY_INI_BOARD_ID");
  const reqId = env("MONDAY_REQ_BOARD_ID");
  // Board "Directorio RH": el nombre del item es el nombre del recurso; email en email_mkz5qg4v.
  const rhId  = env("MONDAY_RH_BOARD_ID");
  // Board "Estrategia 🔝": fuente de U Neg/País. Configurable; default al id descubierto.
  const estId = process.env.MONDAY_EST_BOARD_ID || "18291587533";
  // Lo ya cortado de Monday (Iniciativas / Estrategia) sale de la app: se pide en paralelo con lo demás.
  const cortesP = cortesDeTableros();

  // 1ª tanda en paralelo: ini, req, RH, Estrategia, web app (calendario + hoja) y descubrir boards.
  // allSettled → una fuente que falle no tumba todo el dashboard.
  type BoardsResp = { boards: { items_page: { items: MondayItem[] } }[] };
  const emptyBoards: BoardsResp = { boards: [] };
  const [iniR, reqR, rhR, estR, webAppR, projBoardsR, reminderLogR] = await Promise.allSettled([
    mondayFetch<BoardsResp>(richBoardQuery(iniId)),
    mondayFetch<BoardsResp>(richBoardQuery(reqId)),
    mondayFetch<BoardsResp>(boardItemsQuery(rhId)),
    mondayFetch<BoardsResp>(estBoardQuery(estId)),
    fetchWebApp(opciones),
    discoverProjBoards(),
    fetchReminderLog(opciones),
  ]);

  // Iniciativas y REQ son obligatorias: si fallan, se propaga el error
  // (el wrapper con caché servirá la última copia buena si existe).
  const reason = (r: PromiseRejectedResult) => (r.reason instanceof Error ? r.reason.message : String(r.reason));
  // (Tras el corte, Iniciativas sale de la app: que el board congelado de Monday falle ya no importa.)
  if (iniR.status === "rejected" && !(await cortesP).iniItems) throw new Error(`Iniciativas: ${reason(iniR)}`);
  if (reqR.status === "rejected" && !(await cortesP).reqItems) throw new Error(`REQ: ${reason(reqR)}`);
  const iniData = iniR.status === "fulfilled" ? iniR.value : emptyBoards;
  const reqData = reqR.status === "fulfilled" ? reqR.value : emptyBoards;

  // Enriquecimiento opcional: si falla, se degrada a vacío (con aviso).
  const soft = <T>(r: PromiseSettledResult<T>, fallback: T, label: string): T => {
    if (r.status === "fulfilled") return r.value;
    console.warn(`${label} falló; se degrada a vacío:`, r.reason);
    return fallback;
  };
  const rhData = soft(rhR, emptyBoards, "Directorio RH");
  const estData = soft(estR, emptyBoards, "Estrategia");
  const webApp = soft(webAppR, { calData: [] as CalMeetingRaw[], sheetRows: [] as SheetRow[] }, "WebApp");
  const projBoards = soft(projBoardsR, [] as { id: string; name: string }[], "Boards de Proyectos");
  const reminderLog = soft(reminderLogR, [] as ReminderEnvio[], "Registro de recordatorios");

  // 2ª tanda: items de todos los boards de proyectos (depende del descubrimiento).
  let projRaw: ProjBoardRaw[] = [];
  if (projBoards.length) {
    const ids = projBoards.map((b) => b.id).join(",");
    const data = await mondayFetch<{ boards: ProjBoardRaw[] }>(projBoardsQuery(ids));
    projRaw = data.boards ?? [];
  }

  const cortes = await cortesP;
  // Los proyectos cuya fuente es la app (nacidos de una Iniciativa, o traídos de Monday y cortados) se suman a los de Monday; un cortado
  // reemplaza en su lugar la copia congelada que todavía devuelve Monday (mismo id de board).
  const propios = await proyectosPropios();
  return {
    iniItems: cortes.iniItems ?? iniData.boards[0]?.items_page.items ?? [],
    reqItems: cortes.reqItems ?? reqData.boards[0]?.items_page.items ?? [],
    hrItems: cortes.hrItems ?? rhData.boards[0]?.items_page.items ?? [],
    estrategiaItems: cortes.estrategiaItems ?? estData.boards[0]?.items_page.items ?? [],
    projBoards: conLosDeLaApp(projBoards, propios.projBoards),
    projRaw: conLosDeLaApp(projRaw, propios.projRaw),
    calData: webApp.calData,
    sheetRows: webApp.sheetRows,
    baselines: {},          // el route handler inyecta los baselines de REQ desde Supabase
    projItemBaselines: {}, // el route handler inyecta los baselines de Proyectos desde Supabase
    npsRecords: [],        // el route handler inyecta las respuestas de encuestas desde Supabase
    delayAttributions: {}, // el route handler inyecta los responsables de atraso desde Supabase
    reprocesoAttributions: {}, // el route handler inyecta los responsables de reproceso desde Supabase
    metodologiaCalifs: {}, // el route handler inyecta las notas de Metodología VALOR desde Supabase
    atrasoDetalles: {},     // el route handler inyecta el detalle de atrasos desde Supabase
    boardAlcance: {},       // el route handler inyecta el Alcance de proyectos desde Supabase
    onHold: { proyectos: {}, pml: {} }, // el route handler inyecta los Proyectos y PML en On Hold desde Supabase
    clases: {},             // el route handler inyecta la Clase A/B/C de Proyectos y PML desde Supabase
    reminderLog,
    fetchedAt: new Date().toISOString(),
  };
}

/** Con FUENTE_DATOS=tableros, tras escribir en Monday (status) se trae ese board a su tablero
 *  para que el refresh que sigue ya lo vea. Con Monday como fuente no hace nada. Nunca lanza:
 *  si falla, el cambio llega igual con la sincronización de cada hora. */
export async function reflejarEscrituraEnTableros(itemId: string): Promise<{ reflejado: boolean; aviso?: string }> {
  if (fuenteDatos() !== "tableros") return { reflejado: true };
  try {
    const { sincronizarProyectoDeItem } = await import("@/features/tableros/datos/sincronizar");
    await sincronizarProyectoDeItem(itemId);
    return { reflejado: true };
  } catch (e) {
    const aviso = e instanceof Error ? e.message : String(e);
    console.warn("No se pudo traer el cambio al tablero:", aviso);
    return { reflejado: false, aviso };
  }
}

const changeStatusMutation = `mutation ($boardId: ID!, $itemId: ID!, $columnId: String!, $label: String!) {
  change_simple_column_value(board_id: $boardId, item_id: $itemId, column_id: $columnId, value: $label) { id }
}`;

/** Escribe un nuevo status en Monday para un item/hito de Proyectos (mutación
 *  change_simple_column_value — acepta el label tal cual, sin crear labels
 *  nuevos). `boardId` debe ser el board REAL dueño del item: para un hito
 *  (subitem) es el board OCULTO de subitems (ProjSubitem.statusBoardId), nunca
 *  el board del proyecto. */
export async function changeProjStatus(boardId: string, itemId: string, columnId: string, label: string): Promise<void> {
  await mondayFetch<{ change_simple_column_value: { id: string } | null }>(changeStatusMutation, {
    boardId, itemId, columnId, label,
  });
}

interface RawUpdate {
  id: string;
  text_body: string | null;
  created_at: string;
  creator: { name: string } | null;
}

const projUpdatesQuery = `query ($itemId: ID!) {
  items(ids: [$itemId]) { updates(limit: 25) { id text_body created_at creator { name } } }
}`;

/** Bitácora (Updates) de Monday de UN item/hito — no necesita boardId: a
 *  diferencia del status, las Updates se leen/escriben solo por item_id. */
export async function fetchProjUpdates(itemId: string): Promise<{ id: string; textBody: string; createdAt: string; creatorName: string }[]> {
  const data = await mondayFetch<{ items: { updates: RawUpdate[] }[] }>(projUpdatesQuery, { itemId });
  const updates = data.items?.[0]?.updates ?? [];
  return updates.map((u) => ({ id: u.id, textBody: u.text_body ?? "", createdAt: u.created_at, creatorName: u.creator?.name ?? "—" }));
}

const createProjUpdateMutation = `mutation ($itemId: ID!, $body: String!) {
  create_update(item_id: $itemId, body: $body) { id }
}`;

/** Publica un comentario en la bitácora (Updates) de un item/hito de Proyectos. */
export async function createProjUpdate(itemId: string, body: string): Promise<void> {
  await mondayFetch<{ create_update: { id: string } | null }>(createProjUpdateMutation, { itemId, body });
}
