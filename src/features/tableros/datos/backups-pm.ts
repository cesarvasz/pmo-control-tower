// SOLO SERVIDOR. Backup de PM (2026-12-21): quién cubre a quién (tabla pm_backups). Las reglas están en dominio/backups-pm.ts; el
// efecto (ver y editar las iniciativas del PM cubierto) lo da el motor de permisos con cubreA (función tableros_usuario).

import { getSupabaseAdmin, leerFilas, unwrap } from "@/lib/supabase-admin";
import type { PmDeLaLista } from "../dominio/backups-pm";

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

/** Los PM y sus backups: { pms, backups: pm → [backups] }. */
export async function leerBackups(): Promise<{ pms: PmDeLaLista[]; backups: Record<string, string[]> }> {
  const db = getSupabaseAdmin();
  const [pms, filas] = await Promise.all([listarPms(), leerFilas(db.from("pm_backups").select("pm_persona_id, backup_persona_id").order("creado_at"))]);
  const backups: Record<string, string[]> = {};
  for (const f of filas) (backups[f.pm_persona_id] ??= []).push(f.backup_persona_id);
  return { pms, backups };
}

/** Deja los backups de un PM como esa lista (ya validada con validarBackups): quita los que sobran y agrega los nuevos. */
export async function guardarBackups(pmPersonaId: string, nuevos: string[], porEmail: string | null): Promise<string[]> {
  const db = getSupabaseAdmin();
  const actuales = (unwrap(await db.from("pm_backups").select("backup_persona_id").eq("pm_persona_id", pmPersonaId)) ?? []).map((f) => f.backup_persona_id);
  const quitar = actuales.filter((x) => !nuevos.includes(x));
  const agregar = nuevos.filter((x) => !actuales.includes(x));
  if (quitar.length) unwrap(await db.from("pm_backups").delete().eq("pm_persona_id", pmPersonaId).in("backup_persona_id", quitar));
  if (agregar.length) {
    unwrap(await db.from("pm_backups").insert(agregar.map((b) => ({ pm_persona_id: pmPersonaId, backup_persona_id: b, creado_por: porEmail }))));
  }
  return nuevos;
}
