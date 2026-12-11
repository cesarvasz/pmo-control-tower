// src/lib/cacheServidor.ts
// SOLO SERVIDOR. Caché «stale-while-revalidate» para fuentes externas lentas (los Apps Script de Google tardan de 4 a 25 s):
// - Copia FRESCA (menos de `frescoMs`): se sirve tal cual, sin ir a la fuente.
// - Copia VIGENTE (más vieja, pero menos de `vigenteMs`): se sirve AL INSTANTE y se renueva en segundo plano para la próxima.
// - Sin copia, o VENCIDA: se espera a la fuente (como antes de esta caché).
// Si la fuente falla y hay una copia (de cualquier edad), se sirve esa: mejor un dato un poco viejo que una pantalla en error.
// Una sola petición a la fuente a la vez por clave. Con `persistir`, la última copia también se guarda en Supabase
// (tabla cache_externo): en Vercel cada función arranca sin memoria y, sin ella, la primera carga tras un rato sin uso esperaba
// a la fuente. Solo para datos chicos (el ROI crudo pesa ~5 MB: ese va solo en memoria).

import { after } from "next/server";
import type { Json } from "@/types/supabase";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const MINUTO = 60_000;
export const HORA = 60 * MINUTO;

export type EstadoCopia = "fresca" | "vigente" | "vencida";

/** Qué tan útil es una copia de esa edad (null = no hay copia). */
export function estadoCopia(edadMs: number | null, frescoMs: number, vigenteMs: number): EstadoCopia {
  if (edadMs === null || edadMs >= vigenteMs) return "vencida";
  return edadMs < frescoMs ? "fresca" : "vigente";
}

export interface OpcionesCache<T> {
  clave: string;
  frescoMs: number;
  vigenteMs: number;
  persistir?: boolean;
  /** Ir a la fuente aunque la copia esté fresca (p. ej. el botón «Actualizar» de la página). */
  forzar?: boolean;
  traer: () => Promise<T>;
}

interface Copia {
  datos: unknown;
  at: number;
}

// En globalThis: Next puede cargar este módulo por separado en cada ruta (y lo recarga en desarrollo); así todas las rutas del
// mismo proceso comparten la copia y la petición en vuelo.
const compartido = globalThis as typeof globalThis & { __cacheServidor?: { memoria: Map<string, Copia>; enVuelo: Map<string, Promise<unknown>> } };
const { memoria, enVuelo } = (compartido.__cacheServidor ??= { memoria: new Map(), enVuelo: new Map() });

/** Corre `tarea` después de responder (en Vercel, la función sigue viva hasta que termine). Fuera de una petición
 *  (scripts, pruebas) se corre al momento sin esperarla. Nunca lanza. */
export function enSegundoPlano(tarea: () => Promise<unknown>, etiqueta: string): void {
  const segura = () => tarea().catch((e) => console.warn(`[${etiqueta}] falló en segundo plano:`, e instanceof Error ? e.message : e));
  try { after(segura); } catch { void segura(); }
}

async function leerPersistida(clave: string): Promise<Copia | null> {
  try {
    const { data, error } = await getSupabaseAdmin().from("cache_externo").select("datos, guardado_at").eq("clave", clave).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? { datos: data.datos, at: Date.parse(data.guardado_at) } : null;
  } catch (e) {
    // Sin la copia guardada se sigue como si no hubiera (se va a la fuente): la caché nunca tumba la pantalla.
    console.warn(`[cache ${clave}] no se pudo leer la copia guardada:`, e instanceof Error ? e.message : e);
    return null;
  }
}

async function guardarPersistida(clave: string, copia: Copia): Promise<void> {
  const { error } = await getSupabaseAdmin().from("cache_externo")
    .upsert({ clave, datos: copia.datos as Json, guardado_at: new Date(copia.at).toISOString() });
  if (error) console.warn(`[cache ${clave}] no se pudo guardar la copia:`, error.message);
}

/** Va a la fuente (una sola vez a la vez por clave) y deja la copia en memoria y, si se pide, en Supabase. */
function renovar<T>(o: OpcionesCache<T>): Promise<T> {
  const ya = enVuelo.get(o.clave);
  if (ya) return ya as Promise<T>;
  const p = (async () => {
    try {
      const datos = await o.traer();
      const copia = { datos, at: Date.now() };
      memoria.set(o.clave, copia);
      if (o.persistir) await guardarPersistida(o.clave, copia);
      return datos;
    } finally {
      enVuelo.delete(o.clave);
    }
  })();
  enVuelo.set(o.clave, p);
  return p;
}

export async function conCache<T>(o: OpcionesCache<T>): Promise<T> {
  let copia = memoria.get(o.clave) ?? null;
  if (!copia && o.persistir) {
    copia = await leerPersistida(o.clave);
    if (copia) memoria.set(o.clave, copia);
  }
  const estado = o.forzar ? "vencida" : estadoCopia(copia ? Date.now() - copia.at : null, o.frescoMs, o.vigenteMs);
  if (copia && estado === "fresca") return copia.datos as T;
  if (copia && estado === "vigente") {
    enSegundoPlano(() => renovar(o), `cache ${o.clave}`);
    return copia.datos as T;
  }
  try {
    return await renovar(o);
  } catch (e) {
    if (!copia) throw e;
    console.warn(`[cache ${o.clave}] la fuente falló; se sirve la copia de hace ${Math.round((Date.now() - copia.at) / MINUTO)} min:`,
      e instanceof Error ? e.message : e);
    return copia.datos as T;
  }
}

/** Solo para pruebas: olvida lo guardado en memoria. */
export function vaciarCacheEnMemoria(): void {
  memoria.clear();
  enVuelo.clear();
}
