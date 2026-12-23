// SOLO SERVIDOR. Backup de PM por proyecto o por iniciativa (2026-12-23): tabla pm_backups, una fila por proyecto (tablero_id) o por
// iniciativa (elemento_id) con su backup. Las reglas están en dominio/backups-pm.ts; el efecto (ver y editar eso como el PM) lo da el
// motor de permisos con backupTableros / backupElementos (función tableros_usuario).

import { getSupabaseAdmin, leerFilas, unwrap } from "@/lib/supabase-admin";
import type { MapaBackups, ObjetivoBackup, PmDeLaLista } from "../dominio/backups-pm";
import { ErrorTablero } from "./errores";

/** Nombre del rol de los PM en /roles (los roles son dinámicos: se busca por nombre). */
const ROL_PM = "PM";

/** Los PM: personas del directorio ligadas a un usuario con el rol «PM», por nombre. */
export async function listarPms(): Promise<PmDeLaLista[]> {
  const db = getSupabaseAdmin();
  const roles = unwrap(await db.from("roles").select("id").eq("name", ROL_PM)) ?? [];
  if (!roles.length) return [];
  const usuarios = unwrap(await db.from("app_users").select("id").in("role_id", roles.map((r) => r.id))) ?? [];
  if (!usuarios.length) return [];
  const personas = unwrap(await db.from("personas").select("id, nombre").in("app_user_id", usuarios.map((u) => u.id))) ?? [];
  return personas.map((p) => ({ id: p.id, nombre: p.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Los PM y los backups guardados (tablero → persona, iniciativa → persona). */
export async function leerBackups(): Promise<{ pms: PmDeLaLista[] } & MapaBackups> {
  const db = getSupabaseAdmin();
  const [pms, filas] = await Promise.all([listarPms(), leerFilas(db.from("pm_backups").select("tablero_id, elemento_id, backup_persona_id"))]);
  const tableros: Record<string, string> = {};
  const elementos: Record<string, string> = {};
  for (const f of filas) {
    if (f.tablero_id) tableros[f.tablero_id] = f.backup_persona_id;
    else if (f.elemento_id) elementos[f.elemento_id] = f.backup_persona_id;
  }
  return { pms, tableros, elementos };
}

/** Comprueba que el objetivo sea un proyecto o una iniciativa vigente y devuelve sus responsables (en una iniciativa, su PM; en un
 *  proyecto, vacío: su PM sale de tableros_usuario). 404 si no es ninguna de las dos. */
export async function leerObjetivo(o: ObjetivoBackup): Promise<{ responsables: string[] }> {
  const db = getSupabaseAdmin();
  if (o.tipo === "tablero") {
    const t = unwrap(await db.from("tableros").select("categoria").eq("id", o.id).is("archivado_at", null).maybeSingle());
    if (t?.categoria !== "proyecto") throw new ErrorTablero(404, "Ese proyecto ya no existe");
    return { responsables: [] };
  }
  const e = unwrap(await db.from("elementos").select("tablero_id, parent_id, responsables").eq("id", o.id).is("archivado_at", null).maybeSingle());
  const t = e && !e.parent_id
    ? unwrap(await db.from("tableros").select("categoria").eq("id", e.tablero_id).maybeSingle())
    : null;
  if (!e || t?.categoria !== "iniciativas") throw new ErrorTablero(404, "Esa iniciativa ya no existe");
  return { responsables: e.responsables ?? [] };
}

/** Deja el backup de ese proyecto o esa iniciativa (null = lo quita). */
export async function guardarBackup(o: ObjetivoBackup, backup: string | null, porEmail: string | null): Promise<void> {
  const db = getSupabaseAdmin();
  const columna = o.tipo === "tablero" ? "tablero_id" : "elemento_id";
  unwrap(await db.from("pm_backups").delete().eq(columna, o.id));
  if (backup) {
    const fila = {
      tablero_id: o.tipo === "tablero" ? o.id : null, elemento_id: o.tipo === "elemento" ? o.id : null,
      backup_persona_id: backup, creado_por: porEmail,
    };
    unwrap(await db.from("pm_backups").insert(fila));
  }
}
