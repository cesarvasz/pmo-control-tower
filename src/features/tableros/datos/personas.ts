// SOLO SERVIDOR. Directorio de personas en Supabase (tabla personas). Antes se importaba del Directorio RH de Monday; desde su
// corte las personas se dan de alta y se editan solo aquí.

import { getSupabaseAdmin, selectAll, unwrap } from "@/lib/supabase-admin";
import type { Json, Tables, TablesUpdate } from "@/types/supabase";
import {
  normalizarEmail, validarCampoPersona, validarPersonaNueva, CAMPOS_PERSONA, type CampoPersona, type Persona,
} from "../dominio/personas";
import { claveRol, validarCostoHora, type CostoRol } from "../dominio/costos-rol";
import { validarDefinicionCampo, validarValorCampo, type CampoDirectorio, type TipoCampoDirectorio } from "../dominio/directorio-campos";
import { ErrorTablero } from "./errores";

function aPersona(r: Tables<"personas">): Persona {
  return {
    id: r.id,
    nombre: r.nombre,
    email: r.email,
    grupo: r.grupo,
    rol: r.rol,
    tld: r.tld,
    hrsMes: r.hrs_mes,
    activo: r.activo,
    appUserId: r.app_user_id,
    mondayItemId: r.monday_item_id,
  };
}

export interface PersonaConUsuario extends Persona {
  /** Correo del usuario de la app ligado (para mostrarlo). */
  usuarioEmail: string | null;
  /** Campos propios del directorio: { id del campo: valor }. */
  extra: Record<string, unknown>;
}

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export async function listarPersonas(): Promise<PersonaConUsuario[]> {
  const db = getSupabaseAdmin();
  const [filas, usuarios] = await Promise.all([
    selectAll<Tables<"personas">>((d, h) => db.from("personas").select("*").order("id").range(d, h)),
    selectAll<{ id: string; email: string }>((d, h) => db.from("app_users").select("id, email").order("id").range(d, h)),
  ]);
  const emailDe = new Map(usuarios.map((u) => [u.id, u.email]));
  return filas
    .map((r) => ({ ...aPersona(r), usuarioEmail: r.app_user_id ? emailDe.get(r.app_user_id) ?? null : null, extra: objeto(r.extra) }))
    .sort((a, b) => (a.grupo ?? "").localeCompare(b.grupo ?? "", "es") || a.nombre.localeCompare(b.nombre, "es"));
}

/** Liga (o desliga, con null) una persona a un usuario de la app a mano. */
export async function ligarPersona(personaId: string, appUserId: string | null): Promise<void> {
  const db = getSupabaseAdmin();
  const ahora = new Date().toISOString();
  // Un usuario solo puede estar ligado a una persona: se suelta de cualquier otra.
  if (appUserId) unwrap(await db.from("personas").update({ app_user_id: null, actualizado_at: ahora }).eq("app_user_id", appUserId).neq("id", personaId));
  const r = unwrap(await db.from("personas").update({ app_user_id: appUserId, actualizado_at: ahora }).eq("id", personaId).select("id"));
  if (!r?.length) throw new Error("persona-no-encontrada");
}

export async function listarUsuariosApp(): Promise<{ id: string; email: string; nombre: string }[]> {
  const db = getSupabaseAdmin();
  const filas = await selectAll<{ id: string; email: string; display_name: string }>((d, h) =>
    db.from("app_users").select("id, email, display_name").order("id").range(d, h));
  return filas.map((u) => ({ id: u.id, email: u.email, nombre: u.display_name || u.email })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

// ── Campos propios del directorio ───────────────────────────────────────────
// Se agregan en la app (la sincronización con el Directorio RH no los toca: solo escribe los
// campos fijos). Sus valores viven en personas.extra.

function aCampo(r: Tables<"directorio_campos">): CampoDirectorio {
  const opciones = Array.isArray(r.opciones) ? r.opciones.filter((o): o is string => typeof o === "string") : [];
  return { id: r.id, titulo: r.titulo, tipo: r.tipo as TipoCampoDirectorio, opciones, orden: r.orden };
}

/** Los campos propios vigentes, en orden. */
export async function listarCamposDirectorio(): Promise<CampoDirectorio[]> {
  const filas = unwrap(await getSupabaseAdmin().from("directorio_campos").select("*").is("archivado_at", null).order("orden").order("creado_at")) ?? [];
  return filas.map(aCampo);
}

/** Agrega un campo al directorio (al final). */
export async function crearCampoDirectorio(d: { titulo?: unknown; tipo?: unknown; opciones?: unknown }, autor: string): Promise<CampoDirectorio> {
  const existentes = await listarCamposDirectorio();
  const v = validarDefinicionCampo(d, existentes);
  if ("error" in v) throw new ErrorTablero(400, v.error);
  const orden = existentes.reduce((m, c) => Math.max(m, c.orden + 1), 0);
  const fila = unwrap(await getSupabaseAdmin().from("directorio_campos")
    .insert({ titulo: v.titulo, tipo: v.tipo, opciones: v.opciones as Json, orden, creado_por: autor }).select("*").single());
  return aCampo(fila!);
}

/** Cambia el título o las opciones de un campo. El tipo no cambia (los valores ya guardados dejarían de servir). */
export async function editarCampoDirectorio(campoId: string, d: { titulo?: unknown; opciones?: unknown }): Promise<CampoDirectorio> {
  const existentes = await listarCamposDirectorio();
  const c = existentes.find((x) => x.id === campoId);
  if (!c) throw new ErrorTablero(404, "El campo ya no existe");
  const v = validarDefinicionCampo({ titulo: d.titulo ?? c.titulo, tipo: c.tipo, opciones: d.opciones ?? c.opciones }, existentes, c.id);
  if ("error" in v) throw new ErrorTablero(400, v.error);
  const fila = unwrap(await getSupabaseAdmin().from("directorio_campos")
    .update({ titulo: v.titulo, opciones: v.opciones as Json }).eq("id", campoId).select("*").single());
  return aCampo(fila!);
}

/** Quita un campo (se archiva; sus valores se quedan guardados por si se vuelve a necesitar). */
export async function archivarCampoDirectorio(campoId: string): Promise<void> {
  const r = unwrap(await getSupabaseAdmin().from("directorio_campos").update({ archivado_at: new Date().toISOString() })
    .eq("id", campoId).is("archivado_at", null).select("id"));
  if (!r?.length) throw new ErrorTablero(404, "El campo ya no existe");
}

/** Guarda el valor de un campo propio para una persona (vacío = se borra). */
export async function guardarValorCampo(personaId: string, campoId: string, valor: unknown): Promise<unknown> {
  const db = getSupabaseAdmin();
  const campo = (await listarCamposDirectorio()).find((c) => c.id === campoId);
  if (!campo) throw new ErrorTablero(404, "El campo ya no existe");
  let limpio: string | number | null;
  try { limpio = validarValorCampo(campo, valor); }
  catch (e) { throw new ErrorTablero(400, e instanceof Error ? e.message : "Valor no válido"); }
  const p = unwrap(await db.from("personas").select("extra").eq("id", personaId).maybeSingle());
  if (!p) throw new ErrorTablero(404, "La persona ya no existe");
  const extra = { ...objeto(p.extra) };
  if (limpio === null) delete extra[campoId];
  else extra[campoId] = limpio;
  unwrap(await db.from("personas").update({ extra: extra as Json, actualizado_at: new Date().toISOString() }).eq("id", personaId));
  return limpio;
}

// ── Alta y edición de personas ──────────────────────────────────────────────

/** Si hay un usuario de la app con ese correo y no está ligado a otra persona, su id (para ligarlo solo). */
async function usuarioLibrePorCorreo(email: string | null, personaId: string | null): Promise<string | null> {
  if (!email) return null;
  const db = getSupabaseAdmin();
  const u = unwrap(await db.from("app_users").select("id").ilike("email", email).maybeSingle());
  if (!u) return null;
  const otra = unwrap(await db.from("personas").select("id").eq("app_user_id", u.id).maybeSingle());
  return otra && otra.id !== personaId ? null : u.id;
}

async function correos(excepto: string | null): Promise<(string | null)[]> {
  const filas = await selectAll<{ id: string; email: string | null }>((d, h) => getSupabaseAdmin().from("personas").select("id, email").order("id").range(d, h));
  return filas.filter((f) => f.id !== excepto).map((f) => f.email);
}

/** Da de alta a una persona (nace en la app, sin item de Monday). Si su correo es el de un usuario de la app, se liga sola. */
export async function crearPersona(d: Record<string, unknown>): Promise<string> {
  let p;
  try { p = validarPersonaNueva(d, await correos(null)); }
  catch (e) { throw new ErrorTablero(400, e instanceof Error ? e.message : "Datos no válidos"); }
  const appUserId = await usuarioLibrePorCorreo(p.email, null);
  const fila = unwrap(await getSupabaseAdmin().from("personas").insert({
    nombre: p.nombre, email: p.email, grupo: p.grupo, rol: p.rol, tld: p.tld, hrs_mes: p.hrsMes, activo: p.activo,
    app_user_id: appUserId, actualizado_at: new Date().toISOString(),
  }).select("id").single());
  return fila!.id;
}

const COLUMNA: Record<CampoPersona, "nombre" | "email" | "grupo" | "rol" | "tld" | "hrs_mes" | "activo"> = {
  nombre: "nombre", email: "email", grupo: "grupo", rol: "rol", tld: "tld", hrsMes: "hrs_mes", activo: "activo",
};

/** Cambia UN campo fijo de una persona. Las personas no se borran: se dejan inactivas (pueden estar en tableros). */
export async function editarCampoPersona(personaId: string, campo: unknown, valor: unknown): Promise<unknown> {
  if (!(CAMPOS_PERSONA as readonly unknown[]).includes(campo)) throw new ErrorTablero(400, "Campo no válido");
  const c = campo as CampoPersona;
  let limpio;
  try { limpio = validarCampoPersona(c, valor); }
  catch (e) { throw new ErrorTablero(400, e instanceof Error ? e.message : "Valor no válido"); }
  const db = getSupabaseAdmin();
  const previa = unwrap(await db.from("personas").select("id, app_user_id").eq("id", personaId).maybeSingle());
  if (!previa) throw new ErrorTablero(404, "La persona ya no existe");
  const cambios = { [COLUMNA[c]]: limpio, actualizado_at: new Date().toISOString() } as TablesUpdate<"personas">;
  if (c === "email") {
    if (limpio && (await correos(personaId)).some((e) => normalizarEmail(e) === limpio)) throw new ErrorTablero(400, "Ya hay una persona con ese correo");
    // Sin usuario ligado todavía: si el correo nuevo es el de un usuario de la app, se liga solo.
    if (!previa.app_user_id) cambios.app_user_id = await usuarioLibrePorCorreo(limpio as string | null, personaId);
  }
  unwrap(await db.from("personas").update(cambios).eq("id", personaId));
  return limpio;
}

// ---------- Costo por hora por rol ----------

/** Los costos por hora asignados a cada rol. */
export async function listarCostosRol(): Promise<CostoRol[]> {
  const filas = unwrap(await getSupabaseAdmin().from("directorio_costos_rol").select("rol, costo_hora").order("rol")) ?? [];
  return filas.map((r) => ({ rol: r.rol, costoHora: Number(r.costo_hora) }));
}

/** Guarda el costo por hora de un rol (vacío = se quita). Devuelve el costo guardado (null si se quitó). */
export async function guardarCostoRol(rol: unknown, costo: unknown, autor: string): Promise<number | null> {
  const clave = claveRol(rol);
  if (!clave) throw new ErrorTablero(400, "Falta el rol");
  const v = validarCostoHora(costo);
  if ("error" in v) throw new ErrorTablero(400, v.error);
  const db = getSupabaseAdmin();
  if (v.costoHora === null) {
    unwrap(await db.from("directorio_costos_rol").delete().eq("rol", clave));
    return null;
  }
  unwrap(await db.from("directorio_costos_rol")
    .upsert({ rol: clave, costo_hora: v.costoHora, actualizado_at: new Date().toISOString(), actualizado_por: autor }));
  return v.costoHora;
}
