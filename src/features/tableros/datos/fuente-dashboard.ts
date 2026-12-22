// SOLO SERVIDOR. La parte del dashboard que antes venía de Monday (Estrategia, Iniciativas, PML, Proyectos y el Directorio RH),
// leída de los tableros de la app y del directorio (`personas`), con la forma de los boards de Monday (MondayItem) para que los
// procesadores de la app no cambien. La usa lib/monday.ts (fetchDashboardRaw, fetchProjBoardConContexto, fetchHrItems).

import { getSupabaseAdmin, leer, leerFilas, selectAll } from "@/lib/supabase-admin";
import type { DashboardRaw, MondayItem, ProjBoardRaw } from "@/types";
import type { Tables } from "@/types/supabase";
import { nombreBoard, tableroAMondayItems, type OpcionesMedicion, type PersonaMetricas } from "../dominio/metricas";
import { rolesDelProyecto } from "./roles-proyecto";
import { personasAHrItems, soloLoDeMonday } from "../dominio/dashboard";
import { seMidePorItem, type TableroCompleto } from "../dominio/tablero";
import { abrirLoteTableros, listarPersonasCorto, type Acceso, type LoteTableros } from "./tableros";

const ACCESO_SISTEMA: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };

/** La parte de DashboardRaw que hoy sale de Monday. */
export type FuenteMonday = Pick<DashboardRaw, "iniItems" | "reqItems" | "hrItems" | "estrategiaItems" | "projBoards" | "projRaw">;

// ── Desde los tableros de la app ─────────────────────────────────────────────

export interface FuenteTableros extends FuenteMonday {
  /** Ids de board de los tableros de proyecto que nacieron en la app (sin board en Monday). */
  soloEnLaApp: Set<string>;
}

export interface OpcionesFuente {
  /** Solo ese proyecto (id de Monday o del tablero), más Iniciativas y el directorio: lo que
   *  necesita el refresh de un board. Estrategia y PML quedan vacíos; `projBoards` lista todos. */
  soloProyecto?: string;
  /** Para la app: sin los tableros de proyecto nacidos en la app (salvo los creados desde una Iniciativa; ver más abajo). */
  paraLaApp?: boolean;
}

/** El directorio (`personas`) con la forma del board Directorio RH. */
async function leerHrItems(): Promise<MondayItem[]> {
  const db = getSupabaseAdmin();
  const [personas, rh] = await Promise.all([
    selectAll<Tables<"personas">>((d, h) => db.from("personas").select("*").order("id").range(d, h)),
    leer(db.from("monday_boards").select("columnas").eq("tipo", "rh").eq("activo", true).limit(1).maybeSingle()),
  ]);
  return personasAHrItems(personas.map((p) => ({
    id: p.id, nombre: p.nombre, email: p.email, grupo: p.grupo, rol: p.rol, tld: p.tld,
    hrsMes: p.hrs_mes === null ? null : Number(p.hrs_mes), activo: p.activo, mondayItemId: p.monday_item_id,
  })), (rh?.columnas ?? {}) as Record<string, { title: string }>);
}

/** Fase 6: el Directorio RH leído del directorio de la app (p. ej. para las encuestas). */
export const hrItemsDesdeTableros = leerHrItems;

/** Un tablero completo con la forma de Monday (MondayItem[]), con sus ligados y archivos para fórmulas y espejos.
 *  Sale del lote (abrirLoteTableros): todos los tableros del armado se leen juntos, y cada uno una sola vez aunque varios
 *  proyectos se liguen a él (Iniciativas, PML). Nadie modifica lo leído (soloLoDeMonday y tableroAMondayItems devuelven
 *  objetos nuevos), así que compartirlo es seguro. */
async function itemsDeTablero(
  id: string, mapaPersonas: Map<string, PersonaMetricas>, paraLaApp: boolean, lote: LoteTableros,
): Promise<{ t: TableroCompleto; items: MondayItem[] } | null> {
  const completo = await lote.tablero(id);
  if (!completo) return null;
  // Durante la convivencia solo cuenta lo que viene de Monday (ver soloLoDeMonday); tras el corte, todo.
  const t = paraLaApp ? soloLoDeMonday(completo) : completo;
  const [extras, medicion] = await Promise.all([lote.extras(t), medicionDeProyecto(t, mapaPersonas)]);
  return { t, items: tableroAMondayItems(t, mapaPersonas, { ligados: extras.ligados, archivos: extras.archivos.map((a) => ({ ...a })) }, medicion) };
}

/**
 * Un proyecto que nació de una Iniciativa y vive solo en la app (plantilla nueva) se mide por item (lib/medicionItem.ts): Cumplimiento y Calidad
 * de cada item y subitem. Devuelve los CKU del proyecto (a ellos les cuenta lo que se carga al rol CKU); sin CKU, lista vacía. Los demás
 * tableros (los de Monday, Iniciativas, PML…) devuelven undefined y se miden como siempre.
 */
async function medicionDeProyecto(t: TableroCompleto, mapaPersonas: Map<string, PersonaMetricas>): Promise<OpcionesMedicion | undefined> {
  const { tablero } = t;
  if (!seMidePorItem(tablero)) return undefined;
  const roles = await rolesDelProyecto(tablero).catch(() => null);
  return { ckus: (roles?.cku ?? []).map((id) => mapaPersonas.get(id)?.nombre ?? "").filter(Boolean) };
}

export async function leerFuenteTableros(opciones: OpcionesFuente = {}): Promise<FuenteTableros> {
  const { soloProyecto, paraLaApp = false } = opciones;
  const db = getSupabaseAdmin();
  const [todas, personasCorto, hrItems, ordenCarpeta] = await Promise.all([
    leerFilas(db.from("tableros").select("id, categoria, monday_board_id, nombre, codigo, desde_iniciativa").is("archivado_at", null)
      .in("categoria", ["estrategia", "iniciativas", "pml", "proyecto"])),
    listarPersonasCorto(),
    leerHrItems(),
    leerFilas(db.from("monday_boards").select("id, orden").eq("tipo", "proj")),
  ]);
  const mapaPersonas = new Map<string, PersonaMetricas>(personasCorto.map((p) => [p.id, p]));
  const idBoard = (f: { id: string; monday_board_id: string | null }) => f.monday_board_id ?? f.id;
  const soloEnLaApp = new Set(todas.filter((f) => f.categoria === "proyecto" && !f.monday_board_id).map((f) => f.id));
  // Mientras dure la convivencia, a las páginas solo llega lo que viene de Monday: un tablero nacido en
  // la app (de cualquier categoría: un segundo de Iniciativas o de PML también) es modelado en curso.
  // La excepción: el proyecto que nació de una Iniciativa aprobada (desde_iniciativa) vive solo en la app y SÍ cuenta.
  const filas = paraLaApp ? todas.filter((f) => !!f.monday_board_id || (f.categoria === "proyecto" && !!f.desde_iniciativa)) : todas;
  // Los proyectos en el orden de la carpeta de Monday (como la app de hoy); lo demás, por nombre al final.
  const posicion = new Map(ordenCarpeta.map((b) => [b.id, b.orden ?? Number.MAX_SAFE_INTEGER]));
  const porCarpeta = (a: { id: string; name: string }, b: { id: string; name: string }) =>
    (posicion.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (posicion.get(b.id) ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name, "es");
  const proyectosMeta = filas.filter((f) => f.categoria === "proyecto")
    .map((f) => ({ id: idBoard(f), name: nombreBoard(f) }))
    .sort(porCarpeta);
  const aLeer = soloProyecto
    ? filas.filter((f) => f.categoria === "iniciativas" || (f.categoria === "proyecto" && idBoard(f) === soloProyecto))
    : filas;

  // Cada tablero completo, con lo que necesitan sus fórmulas y espejos (tableros ligados y archivos).
  const lote = await abrirLoteTableros(aLeer.map((f) => f.id), ACCESO_SISTEMA);
  const completos = (await Promise.all(aLeer.map((f) => itemsDeTablero(f.id, mapaPersonas, paraLaApp, lote))))
    .filter((x): x is { t: TableroCompleto; items: MondayItem[] } => !!x);

  const de = (categoria: string) => completos.filter((c) => c.t.tablero.categoria === categoria);
  const proyectos = de("proyecto");
  const projRaw: ProjBoardRaw[] = proyectos.map(({ t, items }) => ({
    id: t.tablero.mondayBoardId ?? t.tablero.id, name: nombreBoard(t.tablero), items_page: { items },
  })).sort(porCarpeta);

  return {
    iniItems: de("iniciativas").flatMap((c) => c.items),
    reqItems: de("pml").flatMap((c) => c.items),
    estrategiaItems: de("estrategia").flatMap((c) => c.items),
    hrItems,
    projRaw,
    projBoards: proyectosMeta,
    soloEnLaApp,
  };
}

// ── Lo que lee la app (lib/monday.ts): solo los tableros ─────────────────────

/** La parte del dashboard que antes venía de Monday (Iniciativas, PML, Estrategia, Directorio y Proyectos), leída de los tableros. */
export async function fuenteMondayDesdeTableros(): Promise<FuenteMonday> {
  const { soloEnLaApp: _ignorado, ...fuente } = await leerFuenteTableros({ paraLaApp: true });
  void _ignorado;
  return fuente;
}

/** Un solo proyecto (el refresh de un board): sus items, la lista de todos los boards, Iniciativas
 *  y el directorio — lo mismo que /api/dashboard/board/[boardId] pide a Monday. */
export async function proyectoDesdeTableros(boardId: string): Promise<{
  allBoardsMeta: { id: string; name: string }[]; projRaw: ProjBoardRaw | null; iniItems: MondayItem[]; hrItems: MondayItem[];
}> {
  const f = await leerFuenteTableros({ soloProyecto: boardId, paraLaApp: true });
  return { allBoardsMeta: f.projBoards, projRaw: f.projRaw[0] ?? null, iniItems: f.iniItems, hrItems: f.hrItems };
}

