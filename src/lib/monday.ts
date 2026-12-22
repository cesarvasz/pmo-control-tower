// src/lib/monday.ts
// SOLO SERVIDOR. Usa MONDAY_API_KEY (sin NEXT_PUBLIC_) → nunca llega al cliente.
// Este módulo solo debe importarse desde Route Handlers / código de servidor.

import { conCache, HORA, MINUTO } from "@/lib/cacheServidor";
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

// ── Descubrir los boards de Proyectos en Monday ──────────────────────────
// Solo lo usa la copia de Monday (lib/mondayMirrorSync.ts) mientras siga corriendo; la app ya no lee de Monday.

/** Los boards de la carpeta de Proyectos de Monday (id + nombre, sin items). */
export async function discoverProjBoards(): Promise<{ id: string; name: string }[]> {
  const data = await mondayFetch<{
    folders: { children: { id: string; name: string }[] }[];
  }>(`{ folders(ids:[${env("MONDAY_PROJ_FOLDER_ID")}]) { children { id name } } }`);
  return soloBoardsDeProyecto(data.folders?.[0]?.children ?? []);
}

// ── Lectura de la app: solo los tableros ─────────────────────────────────
// Desde el corte del último proyecto (PM-013, 2026-12-22) ningún tablero se sincroniza con Monday: Iniciativas, PML,
// Estrategia, el Directorio RH y los proyectos se leen siempre de los tableros de Supabase. Ya no hay respaldo a Monday
// (antes, si la sincronización se atrasaba más de 2 h, la app volvía a leer de Monday): con todo cortado, Monday solo
// tiene una copia congelada.

/** Todo lo que necesita el refresh de UN board de Proyectos: la lista de todos los boards, los items de ese board
 *  (`projRaw` null = no existe ese proyecto), Iniciativas y el Directorio RH. */
export async function fetchProjBoardConContexto(boardId: string): Promise<{
  allBoardsMeta: { id: string; name: string }[]; projRaw: ProjBoardRaw | null; iniItems: MondayItem[]; hrItems: MondayItem[];
}> {
  const { proyectoDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
  return proyectoDesdeTableros(boardId);
}

/** El Directorio RH (para saber el Role de quien envía una encuesta): el directorio de la app (`personas`), con la forma del board. */
export async function fetchHrItems(): Promise<MondayItem[]> {
  const { hrItemsDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
  return hrItemsDesdeTableros();
}

// ── Copia del dashboard (cacheServidor) ──────────────────────────────────
// Leer los tableros y los Apps Script es la parte cara. Al ABRIR la app se sirve la última copia: de menos de 1 min,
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

/** Los tableros de Supabase (Iniciativas, PML, Estrategia, Directorio y Proyectos) + calendario, hoja y recordatorios de los
 *  Apps Script. Iniciativas y PML son obligatorios: si faltan, se lanza (el wrapper con caché sirve la última copia buena).
 *  `fetchedAt` es el momento de la lectura: los tableros siempre están al día. */
async function fetchDashboardRawUncached(opciones: OpcionesFuente = {}): Promise<DashboardRaw> {
  const { fuenteMondayDesdeTableros } = await import("@/features/tableros/datos/fuente-dashboard");
  const [fuente, webApp, reminderLog] = await Promise.all([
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
    fetchedAt: new Date().toISOString(),
  };
}
