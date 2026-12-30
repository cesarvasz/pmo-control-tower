// SOLO SERVIDOR. Acuerdos de Prioridades GG (2026-12-29): leer, registrar y cerrar los acuerdos de una prioridad. Las reglas
// (validación, estado calculado, orden) viven en dominio/acuerdos.ts; la tabla, en
// supabase/migrations/20261229180000_prioridad_acuerdos.sql. La pantalla se entera de los cambios de otros por los avisos en vivo.
// Desde el 2026-12-30 un acuerdo también puede ser un item «Acuerdo» del tablero de un proyecto (elemento_id): lo agrega y lo cierra
// datos/acuerdos-tablero.ts; el Done que se le pone en el tablero lo cumple aquí (cumplirAcuerdoDeElemento, desde valor.cambiar).

import { getSupabaseAdmin, leerFilas, unwrap, unwrapOne } from "@/lib/supabase-admin";
import type { Tables } from "@/types/supabase";
import {
  GERENCIA_GENERAL, ordenarAcuerdos, RESPONSABLE_GG, validarAcuerdo, type Acuerdo, type CierreAcuerdo, type EstadoGuardado,
  type AlertaAcuerdo, type ResponsableAcuerdo,
} from "../dominio/acuerdos";
import { ErrorTablero } from "./errores";
import { esPrioridad } from "./prioridades";

const db = () => getSupabaseAdmin();

/** Quién registra o cierra un acuerdo: un usuario de la app (AppUser cabe tal cual) o la vista pública (sin usuario: uid null). */
export interface AutorAcuerdo { uid: string | null; displayName?: string | null; email?: string | null }

/** La vista pública de la prioridad (/prioridad/<nombre>, 2026-12-29, decisión del usuario): ahí se registran y cierran acuerdos sin
 *  sesión, así que no se sabe quién fue; queda «Vista pública» en «Registrado por» / «marcado … por». */
export const AUTOR_VISTA_PUBLICA: AutorAcuerdo = { uid: null, displayName: "Vista pública" };

const nombreDe = (me: AutorAcuerdo) => (me.displayName || me.email || "").slice(0, 120);

/** Tope de acuerdos que la vista pública registra por prioridad en una hora. En una reunión no se acercan; frena a quien quiera
 *  llenar la prioridad de basura desde el enlace público. */
export const TOPE_PUBLICOS_POR_HORA = 20;

/** 429 si la vista pública ya registró el tope de acuerdos de esa prioridad en la última hora. */
export async function exigirCupoPublico(estrategiaId: string): Promise<void> {
  const { count, error } = await db().from("prioridad_acuerdos").select("id", { count: "exact", head: true })
    .eq("estrategia_id", estrategiaId).is("creado_por", null).gte("creado_at", new Date(Date.now() - 60 * 60_000).toISOString());
  if (error) throw new Error(error.message);
  if ((count ?? 0) >= TOPE_PUBLICOS_POR_HORA) {
    throw new ErrorTablero(429, "Se registraron muchos acuerdos en esta prioridad en la última hora. Intenta más tarde o pídele a la PMO que lo registre.");
  }
}

type FilaAcuerdo = Tables<"prioridad_acuerdos"> & { personas: { nombre: string } | null };

function aAcuerdo(f: FilaAcuerdo): Acuerdo {
  return {
    id: f.id, acuerdo: f.acuerdo, responsable: f.personas?.nombre || f.responsable_nombre,
    responsablePersonaId: f.responsable_persona_id, fecha: f.fecha, estado: f.estado as EstadoGuardado,
    creadoNombre: f.creado_nombre, creadoAt: f.creado_at, cerradoNombre: f.cerrado_nombre, cerradoAt: f.cerrado_at,
  };
}

/** Los acuerdos de la prioridad y los responsables para el formulario, en una sola vuelta a la base. */
export async function listarAcuerdos(estrategiaId: string): Promise<{ acuerdos: Acuerdo[]; responsables: ResponsableAcuerdo[] }> {
  const [filas, personas] = await Promise.all([
    leerFilas(db().from("prioridad_acuerdos").select("*, personas(nombre)").eq("estrategia_id", estrategiaId).limit(500)),
    leerFilas(db().from("personas").select("id, nombre").eq("activo", true).order("nombre").limit(2000)),
  ]);
  return {
    acuerdos: ordenarAcuerdos((filas as FilaAcuerdo[]).map(aAcuerdo)),
    responsables: personas.map((p) => ({ id: p.id, nombre: p.nombre })),
  };
}

export async function exigirPrioridad(estrategiaId: string) {
  if (!(await esPrioridad(estrategiaId))) throw new ErrorTablero(404, "Esa prioridad ya no está en el tablero Estrategia");
}

/** Registra un acuerdo «en curso». El responsable: Gerencia General o una persona ACTIVA del directorio. */
export async function crearAcuerdo(estrategiaId: string, me: AutorAcuerdo, d: Record<string, unknown>): Promise<string> {
  const v = validarAcuerdo(d);
  if (!v.ok) throw new ErrorTablero(400, v.error);
  await exigirPrioridad(estrategiaId);
  let persona: { id: string; nombre: string } | null = null;
  if (v.datos.responsable !== RESPONSABLE_GG) {
    persona = unwrap(await db().from("personas").select("id, nombre").eq("id", v.datos.responsable).eq("activo", true).maybeSingle());
    if (!persona) throw new ErrorTablero(400, "Ese responsable ya no está en el directorio");
  }
  const f = unwrapOne(await db().from("prioridad_acuerdos").insert({
    estrategia_id: estrategiaId, acuerdo: v.datos.acuerdo, fecha: v.datos.fecha,
    responsable_persona_id: persona?.id ?? null, responsable_nombre: (persona?.nombre ?? GERENCIA_GENERAL).slice(0, 120),
    creado_por: me.uid, creado_nombre: nombreDe(me),
  }).select("id").single());
  return f.id;
}

/** La campanita: los acuerdos «en curso» con la fecha ya pasada (`hoy` en AAAA-MM-DD) de los que la persona es responsable, de
 *  prioridades vigentes, el más viejo primero. Sin persona en el directorio, nada. */
export async function alertasAcuerdos(personaId: string | null, hoy: string): Promise<Omit<AlertaAcuerdo, "puedeAbrir">[]> {
  if (!personaId) return [];
  const filas = unwrap(await db().from("prioridad_acuerdos")
    .select("id, acuerdo, fecha, estrategia_id, elementos!inner(nombre, archivado_at)")
    .eq("responsable_persona_id", personaId).eq("estado", "en curso").lt("fecha", hoy).is("elementos.archivado_at", null)
    .order("fecha").limit(200)) ?? [];
  return filas.map((f) => ({ id: f.id, prioridadId: f.estrategia_id, prioridad: f.elementos.nombre, acuerdo: f.acuerdo, fecha: f.fecha }));
}

/** La prioridad de un acuerdo (null = el acuerdo no existe). */
export async function prioridadDelAcuerdo(id: string): Promise<string | null> {
  return unwrap(await db().from("prioridad_acuerdos").select("estrategia_id").eq("id", id).maybeSingle())?.estrategia_id ?? null;
}

/** Marca el acuerdo cumplido o desestimado. Solo si sigue «en curso»: un cierre no se revierte ni se cambia. Devuelve el item del
 *  tablero que es ese acuerdo (null = no tiene), para llevarle el cierre. */
export async function cerrarAcuerdo(id: string, estado: CierreAcuerdo, me: AutorAcuerdo): Promise<string | null> {
  const f = unwrap(await db().from("prioridad_acuerdos")
    .update({ estado, cerrado_nombre: nombreDe(me), cerrado_at: new Date().toISOString() })
    .eq("id", id).eq("estado", "en curso").select("id, elemento_id").maybeSingle());
  if (f) return f.elemento_id;
  const existe = unwrap(await db().from("prioridad_acuerdos").select("id").eq("id", id).maybeSingle());
  throw existe ? new ErrorTablero(409, "Ese acuerdo ya estaba cerrado") : new ErrorTablero(404, "El acuerdo ya no existe");
}

/** Done en el tablero → el acuerdo que es ese item queda cumplido (2026-12-30), si seguía «en curso». Nunca falla: el Done ya
 *  quedó; si no se pudo, se anota en el log y se cierra a mano en Prioridades. */
export async function cumplirAcuerdoDeElemento(elementoId: string, me: AutorAcuerdo): Promise<void> {
  try {
    const { error } = await db().from("prioridad_acuerdos")
      .update({ estado: "cumplido", cerrado_nombre: nombreDe(me), cerrado_at: new Date().toISOString() })
      .eq("elemento_id", elementoId).eq("estado", "en curso");
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("[acuerdos] no se marcó cumplido el acuerdo del item", elementoId, err);
  }
}
