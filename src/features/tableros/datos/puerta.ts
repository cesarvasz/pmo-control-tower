// SOLO SERVIDOR. La puerta única de Tableros: toda ruta de /api/tableros pasa por aquí antes de
// leer o escribir. Capa 1 (acciones globales) ahora; las capas 2 y 3 (por tablero, columna y
// elemento) usan dominio/permisos.ts con el usuario que devuelve `usuarioTableros`.

import { requireSession } from "@/lib/users";
import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import { ACCION_PUENTE, tieneAccionTableros } from "../dominio/acciones";
import type { UsuarioTableros } from "../dominio/permisos";

/** Verifica la sesión y que tenga la acción de Tableros. Lanza "forbidden" si no. */
export async function exigirAccion(request: Request, accion: string): Promise<AppUser> {
  const me = await requireSession(request.headers.get("authorization"));
  if (!tieneAccionTableros(me.permissions, accion)) throw new Error("forbidden");
  return me;
}

/** Página del menú desde la que se gestionan las Iniciativas (registry.ts). Abre SOLO los tableros de categoría Iniciativas. */
export const PAGINA_GESTION_INICIATIVAS = "gestion-iniciativas";

/** Página del menú desde la que se gestiona la Estrategia (registry.ts). Abre SOLO los tableros de categoría Estrategia. */
export const PAGINA_ESTRATEGIA = "estrategia";

/** Página del menú → categoría de tablero que abre. */
const CATEGORIA_POR_PAGINA: Record<string, string> = {
  [PAGINA_GESTION_INICIATIVAS]: "iniciativas",
  [PAGINA_ESTRATEGIA]: "estrategia",
};

/**
 * Puerta de UN tablero: quien tiene Tableros completo (tableros_ver) entra a cualquiera; quien tiene la página «Gestión de
 * Iniciativas» entra solo a los de categoría Iniciativas, y quien tiene «Estrategia», solo a los de categoría Estrategia. Qué ve y qué edita adentro lo sigue decidiendo el motor de permisos
 * (reglas por rol del tablero, «solo lo mío»). Lanza "forbidden" si no.
 */
export async function exigirAccesoTablero(request: Request, tableroId: string): Promise<AppUser> {
  const me = await requireSession(request.headers.get("authorization"));
  if (await puedeEntrarATablero(me, tableroId)) return me;
  throw new Error("forbidden");
}

/** La misma regla de `exigirAccesoTablero`, para un usuario ya identificado (p. ej. por el bot de Google Chat). */
export async function puedeEntrarATablero(me: AppUser, tableroId: string): Promise<boolean> {
  if (!me.roleId) return false;
  if (tieneAccionTableros(me.permissions, "tableros_ver")) return true;
  const categorias = Object.entries(CATEGORIA_POR_PAGINA).filter(([pagina]) => me.permissions.pages?.[pagina]).map(([, c]) => c);
  if (!categorias.length) return false;
  const t = unwrap(await getSupabaseAdmin().from("tableros").select("categoria").eq("id", tableroId).is("archivado_at", null).maybeSingle());
  return !!t && categorias.includes(t.categoria);
}

/** Página del menú del Directorio de personas (registry.ts). */
export const PAGINA_DIRECTORIO = "directorio";

/** Ver el directorio: Tableros completo o la página «Directorio». (Cambiarlo sigue pidiendo directorio_administrar.) */
export async function exigirVerDirectorio(request: Request): Promise<AppUser> {
  const me = await requireSession(request.headers.get("authorization"));
  if (tieneAccionTableros(me.permissions, "tableros_ver") || me.permissions.pages?.[PAGINA_DIRECTORIO]) return me;
  throw new Error("forbidden");
}

/** El usuario como lo ve el motor de permisos: su rol, si es Admin, su persona del directorio, los proyectos donde es el PM, las filas
 *  del PML (cortado) donde es el PM y los PM de quienes es backup (una sola vuelta a la base: función tableros_usuario). */
export async function usuarioTableros(me: AppUser): Promise<UsuarioTableros> {
  const [fila] = unwrap(await getSupabaseAdmin().rpc("tableros_usuario", { p_usuario: me.uid })) ?? [];
  return { rolId: me.roleId, esAdmin: !!me.permissions.actions[ACCION_PUENTE], personaId: fila?.persona_id ?? null, pmDe: fila?.pm_de ?? [],
    pmFilas: fila?.pm_filas ?? [], cubreA: fila?.cubre_a ?? [] };
}
