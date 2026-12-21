// SOLO SERVIDOR. Tableros en Supabase: listar, crear y leer uno completo.

import { enTrozos, getSupabaseAdmin, leerFilas, selectAll, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import type { Json, Tables } from "@/types/supabase";
import {
  categoriaValida, columnasPorDefecto, COLORES_GRUPO, elementosVisibles, FASES_VALOR, limpiarTexto, MAX_NOMBRE, porOrden,
  type Columna, type Elemento, type FaseValor, type Grupo, type Tablero, type TableroCompleto,
} from "../dominio/tablero";
import { puede, type ReglaPermiso, type UsuarioTableros } from "../dominio/permisos";
import { listarReglas } from "./permisos";
import { listarCostosRol } from "./personas";
import { claveRol } from "../dominio/costos-rol";
import { usuarioTableros } from "./puerta";

// ── Filas → dominio ──────────────────────────────────────────────────────────

export function aTablero(r: Tables<"tableros">): Tablero {
  return {
    id: r.id, nombre: r.nombre, codigo: r.codigo, categoria: r.categoria, descripcion: r.descripcion,
    plantillaId: r.plantilla_id, mondayBoardId: r.monday_board_id, sincronizaMonday: r.sincroniza_monday, desdeIniciativa: r.desde_iniciativa, fechaInicio: r.fecha_inicio, ocultoAt: r.oculto_at, actualizadoAt: r.actualizado_at,
  };
}

export function aGrupo(r: Tables<"tablero_grupos">): Grupo {
  const fase = (FASES_VALOR as readonly string[]).includes(r.fase ?? "") ? (r.fase as FaseValor) : null;
  return { id: r.id, titulo: r.titulo, color: r.color, orden: r.orden, fase, mondayGrupo: r.monday_group_id };
}

export function aColumna(r: Tables<"tablero_columnas">): Columna {
  return {
    id: r.id, nivel: r.nivel === "sub" ? "sub" : "item", titulo: r.titulo, tipo: r.tipo, rol: r.rol, config: r.config,
    orden: r.orden, ancho: r.ancho, oculta: r.oculta, mondayColumnId: r.monday_column_id,
  };
}

export function aElemento(r: Tables<"elementos">): Elemento {
  return {
    id: r.id, grupoId: r.grupo_id, parentId: r.parent_id, nombre: r.nombre, orden: r.orden,
    valores: (r.valores && typeof r.valores === "object" && !Array.isArray(r.valores) ? r.valores : {}) as Record<string, unknown>,
    responsables: r.responsables, responsableRol: r.responsable_rol, atrasoRol: r.atraso_rol, atrasoDetalle: r.atraso_detalle,
    mondayItemId: r.monday_item_id, actualizadoAt: r.actualizado_at,
  };
}

// ── Acceso ───────────────────────────────────────────────────────────────────

export interface Acceso {
  usuario: UsuarioTableros;
  /** Solo las reglas del rol del usuario (lo único que necesita el motor). */
  reglas: ReglaPermiso[];
}

export async function accesoDe(me: AppUser): Promise<Acceso> {
  const [usuario, reglas] = await Promise.all([usuarioTableros(me), listarReglas()]);
  return { usuario, reglas: reglas.filter((r) => r.rolId === me.roleId) };
}

// ── Lectura ──────────────────────────────────────────────────────────────────

export interface TableroResumen extends Tablero {
  elementos: number;
}

/** Tableros vigentes que el usuario puede ver. */
export async function listarTableros(acceso: Acceso): Promise<TableroResumen[]> {
  const db = getSupabaseAdmin();
  const filas = unwrap(await db.from("tableros").select("*").is("archivado_at", null).order("nombre")) ?? [];
  const visibles = filas.map(aTablero).filter((t) => puede(acceso.usuario, "ver", t, acceso.reglas));
  if (!visibles.length) return [];
  const conteo = await selectAll<{ tablero_id: string }>((d, h) => db.from("elementos")
    .select("tablero_id").in("tablero_id", visibles.map((t) => t.id)).is("archivado_at", null).is("parent_id", null)
    .order("id").range(d, h));
  const n = new Map<string, number>();
  for (const c of conteo) n.set(c.tablero_id, (n.get(c.tablero_id) ?? 0) + 1);
  return visibles.map((t) => ({ ...t, elementos: n.get(t.id) ?? 0 }));
}

export async function leerTableroFila(id: string): Promise<Tablero | null> {
  const r = unwrap(await getSupabaseAdmin().from("tableros").select("*").eq("id", id).is("archivado_at", null).maybeSingle());
  return r ? aTablero(r) : null;
}

/** El tablero completo (vigente), con "solo lo mío" ya aplicado. */
export async function leerTablero(id: string, acceso: Acceso): Promise<TableroCompleto | null> {
  const db = getSupabaseAdmin();
  // Las cuatro lecturas salen juntas (una vuelta a la base, no cuatro); si no existe o no lo puede ver, lo demás se descarta.
  const [tablero, grupos, columnas, elementos] = await Promise.all([
    leerTableroFila(id),
    leerFilas(db.from("tablero_grupos").select("*").eq("tablero_id", id).is("archivado_at", null)),
    leerFilas(db.from("tablero_columnas").select("*").eq("tablero_id", id).is("archivada_at", null)),
    selectAll<Tables<"elementos">>((d, h) => db.from("elementos").select("*").eq("tablero_id", id).is("archivado_at", null).order("id").range(d, h)),
  ]);
  if (!tablero || !puede(acceso.usuario, "ver", tablero, acceso.reglas)) return null;
  return {
    tablero,
    grupos: grupos.map(aGrupo).sort(porOrden),
    columnas: columnas.map(aColumna).sort(porOrden),
    elementos: elementosVisibles(acceso.usuario, tablero, acceso.reglas, elementos.map(aElemento)).sort(porOrden),
  };
}

export interface PersonaTablero {
  id: string; nombre: string; activo: boolean;
  tld: string | null; rol: string | null; email: string | null; grupo: string | null; hrsMes: number | null;
  /** Costo por hora de su rol (Directorio → «Costo Hora»); null = su rol no tiene. */
  costoHora: number | null;
  /** Campos propios del directorio: { id del campo: valor }. */
  extra: Record<string, unknown>;
}

/** El directorio con lo que necesitan las celdas Persona y los Espejos (TLD, rol…). */
export async function listarPersonasCorto(): Promise<PersonaTablero[]> {
  const db = getSupabaseAdmin();
  const [filas, costos] = await Promise.all([
    selectAll<Tables<"personas">>((d, h) => db.from("personas").select("*").order("id").range(d, h)),
    listarCostosRol(),
  ]);
  const costoDe = new Map(costos.map((c) => [c.rol, c.costoHora]));
  return filas
    .map((p) => ({
      id: p.id, nombre: p.nombre, activo: p.activo, tld: p.tld, rol: p.rol, email: p.email, grupo: p.grupo, hrsMes: p.hrs_mes === null ? null : Number(p.hrs_mes),
      costoHora: costoDe.get(claveRol(p.rol) ?? "") ?? null,
      extra: p.extra && typeof p.extra === "object" && !Array.isArray(p.extra) ? (p.extra as Record<string, unknown>) : {},
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

export interface ArchivoTablero { id: string; elementoId: string; columnaId: string | null; nombre: string; tamano: number | null; tipoMime: string | null; creadoAt: string }

export type Ligados = Record<string, { nombre: string; columnas: Columna[]; elementos: { id: string; nombre: string; valores: Record<string, unknown> }[] }>;

/** Los tableros a los que `t` se liga por columnas Relación (sin contarse a sí mismo). */
function destinosDe(t: TableroCompleto): string[] {
  return [...new Set(t.columnas.filter((c) => c.tipo === "relacion")
    .map((c) => (c.config as { tableroId?: string } | null)?.tableroId).filter((x): x is string => !!x && x !== t.tablero.id))];
}

/** Lo de los tableros ligados que usan fórmulas y espejos. Un tablero ligado a sí mismo usa sus propios elementos. */
function armarLigados(t: TableroCompleto, lista: (readonly [string, TableroCompleto | null])[]): Ligados {
  const ligados: Ligados = {};
  for (const [id, l] of lista) if (l) ligados[id] = { nombre: l.tablero.nombre, columnas: l.columnas, elementos: l.elementos.map((e) => ({ id: e.id, nombre: e.nombre, valores: e.valores })) };
  if (t.columnas.some((c) => c.tipo === "relacion" && (c.config as { tableroId?: string } | null)?.tableroId === t.tablero.id)) {
    ligados[t.tablero.id] = { nombre: t.tablero.nombre, columnas: t.columnas, elementos: t.elementos.map((e) => ({ id: e.id, nombre: e.nombre, valores: e.valores })) };
  }
  return ligados;
}

/** Los archivos de los elementos que `t` deja ver. */
function archivosVisibles(t: TableroCompleto, filas: Tables<"elemento_archivos">[]): ArchivoTablero[] {
  const visibles = new Set(t.elementos.map((e) => e.id));
  return filas.filter((a) => visibles.has(a.elemento_id)).map((a): ArchivoTablero => ({
    id: a.id, elementoId: a.elemento_id, columnaId: a.columna_id, nombre: a.nombre, tamano: a.tamano, tipoMime: a.tipo_mime, creadoAt: a.creado_at,
  }));
}

/** Archivos listos (no de comentarios) de esos tableros. */
const consultaArchivos = (tableroIds: string[]) => (d: number, h: number) => getSupabaseAdmin().from("elemento_archivos").select("*")
  .in("tablero_id", tableroIds).eq("estado", "listo").is("borrado_at", null).is("comentario_id", null).order("id").range(d, h);

/** Lo que acompaña al tablero para mostrarlo: tableros ligados (Relación), archivos y cuántos comentarios tiene cada elemento. */
export async function leerExtras(t: TableroCompleto, acceso: Acceso) {
  const db = getSupabaseAdmin();
  const [ligadosLista, archivos, comentarios] = await Promise.all([
    Promise.all(destinosDe(t).map(async (id) => [id, await leerTablero(id, acceso)] as const)),
    selectAll<Tables<"elemento_archivos">>(consultaArchivos([t.tablero.id])),
    selectAll<{ elemento_id: string }>((d, h) => db.from("elemento_comentarios").select("elemento_id")
      .eq("tablero_id", t.tablero.id).is("borrado_at", null).order("id").range(d, h)),
  ]);
  const visibles = new Set(t.elementos.map((e) => e.id));
  const conteo: Record<string, number> = {};
  for (const c of comentarios) if (visibles.has(c.elemento_id)) conteo[c.elemento_id] = (conteo[c.elemento_id] ?? 0) + 1;
  return { ligados: armarLigados(t, ligadosLista), archivos: archivosVisibles(t, archivos), comentarios: conteo };
}

// ── Lectura en lote (el dashboard) ───────────────────────────────────────────

/** Varios tableros leídos juntos, con lo que el dashboard necesita de cada uno. */
export interface LoteTableros {
  /** El tablero completo, como leerTablero (null si no existe o no se puede ver). */
  tablero(id: string): Promise<TableroCompleto | null>;
  /** Ligados y archivos, como leerExtras (sin el conteo de comentarios, que el dashboard no usa). */
  extras(t: TableroCompleto): Promise<{ ligados: Ligados; archivos: ArchivoTablero[] }>;
}

/** Agrupa filas por tablero_id. */
function porTablero<T extends { tablero_id: string }>(filas: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const f of filas) { const l = m.get(f.tablero_id); if (l) l.push(f); else m.set(f.tablero_id, [f]); }
  return m;
}

/**
 * Lee `ids` de una vez: UNA consulta por tabla para todos (tableros, grupos, columnas, elementos y archivos), no 4–6 por tablero.
 * El dashboard lee ~26 tableros: sueltas eran más de 150 consultas al mismo tiempo, que hacían fila en la base (~2 s cada tablero,
 * contra ~0.2 s de uno solo). Mismo resultado que leerTablero + leerExtras. Un tablero fuera de `ids` (p. ej. uno ligado) se lee
 * suelto y se recuerda: cada uno se trae una sola vez por lote.
 */
export async function abrirLoteTableros(ids: string[], acceso: Acceso): Promise<LoteTableros> {
  const unicos = [...new Set(ids)];
  const db = getSupabaseAdmin();
  const vacio = Promise.resolve([]);
  // Los elementos son lo más pesado: en trozos de tableros, en paralelo (cada trozo pagina por su cuenta).
  const [filasTablero, grupos, columnas, elementos, archivos] = unicos.length ? await Promise.all([
    leerFilas(db.from("tableros").select("*").in("id", unicos).is("archivado_at", null)),
    selectAll<Tables<"tablero_grupos">>((d, h) => db.from("tablero_grupos").select("*").in("tablero_id", unicos).is("archivado_at", null).order("id").range(d, h)),
    selectAll<Tables<"tablero_columnas">>((d, h) => db.from("tablero_columnas").select("*").in("tablero_id", unicos).is("archivada_at", null).order("id").range(d, h)),
    Promise.all(enTrozos(unicos, 6).map((trozo) => selectAll<Tables<"elementos">>((d, h) =>
      db.from("elementos").select("*").in("tablero_id", trozo).is("archivado_at", null).order("id").range(d, h)))).then((x) => x.flat()),
    selectAll<Tables<"elemento_archivos">>(consultaArchivos(unicos)),
  ]) : await Promise.all([vacio, vacio, vacio, vacio, vacio]);

  const gruposDe = porTablero(grupos), columnasDe = porTablero(columnas), elementosDe = porTablero(elementos), archivosDe = porTablero(archivos);
  const leidos = new Map<string, Promise<TableroCompleto | null>>();
  for (const fila of filasTablero) {
    const tablero = aTablero(fila);
    leidos.set(tablero.id, Promise.resolve(puede(acceso.usuario, "ver", tablero, acceso.reglas) ? {
      tablero,
      grupos: (gruposDe.get(tablero.id) ?? []).map(aGrupo).sort(porOrden),
      columnas: (columnasDe.get(tablero.id) ?? []).map(aColumna).sort(porOrden),
      elementos: elementosVisibles(acceso.usuario, tablero, acceso.reglas, (elementosDe.get(tablero.id) ?? []).map(aElemento)).sort(porOrden),
    } : null));
  }
  for (const id of unicos) if (!leidos.has(id)) leidos.set(id, Promise.resolve(null)); // archivado o inexistente

  const tablero = (id: string) => {
    let p = leidos.get(id);
    if (!p) { p = leerTablero(id, acceso); leidos.set(id, p); }
    return p;
  };
  return {
    tablero,
    async extras(t) {
      const enLote = unicos.includes(t.tablero.id);
      const [ligadosLista, filas] = await Promise.all([
        Promise.all(destinosDe(t).map(async (id) => [id, await tablero(id)] as const)),
        enLote ? Promise.resolve(archivosDe.get(t.tablero.id) ?? []) : selectAll<Tables<"elemento_archivos">>(consultaArchivos([t.tablero.id])),
      ]);
      return { ligados: armarLigados(t, ligadosLista), archivos: archivosVisibles(t, filas) };
    },
  };
}

export async function leerHistorial(tableroId: string, elementoId: string) {
  const filas = unwrap(await getSupabaseAdmin().from("tablero_historial")
    .select("id, columna_id, campo, antes, despues, usuario_email, creado_at")
    .eq("tablero_id", tableroId).eq("elemento_id", elementoId)
    .order("creado_at", { ascending: false }).limit(200)) ?? [];
  return filas.map((h) => ({
    id: h.id, columnaId: h.columna_id, campo: h.campo, antes: h.antes, despues: h.despues, usuario: h.usuario_email, fecha: h.creado_at,
  }));
}

// ── Crear ────────────────────────────────────────────────────────────────────

/** Crea un tablero con un grupo y las columnas que su categoría necesita. Devuelve su id. */
export async function crearTablero(datos: { nombre?: unknown; codigo?: unknown; categoria?: unknown }, me: AppUser): Promise<string> {
  const nombre = limpiarTexto(datos.nombre, MAX_NOMBRE);
  if (!nombre) throw new Error("tablero-sin-nombre");
  const categoria = categoriaValida(datos.categoria);
  const db = getSupabaseAdmin();
  const t = unwrap(await db.from("tableros").insert({
    nombre, codigo: limpiarTexto(datos.codigo, 30), categoria, creado_por: me.uid,
  }).select("id").single())!;

  try {
    unwrap(await db.from("tablero_grupos").insert({ tablero_id: t.id, titulo: "Grupo 1", color: COLORES_GRUPO[0], orden: 0 }));
    const cols = columnasPorDefecto(categoria).map((c, i) => ({
      tablero_id: t.id, nivel: c.nivel, titulo: c.titulo, tipo: c.tipo, rol: c.rol, config: c.config as Json, orden: i,
    }));
    if (cols.length) unwrap(await db.from("tablero_columnas").insert(cols));
  } catch (e) {
    await db.from("tableros").delete().eq("id", t.id); // no dejar tableros a medias
    throw e;
  }
  return t.id;
}
