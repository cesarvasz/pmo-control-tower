// src/lib/cacheServidor.ts
// SOLO SERVIDOR. Caché «stale-while-revalidate» para fuentes externas lentas (los Apps Script de Google tardan de 4 a 25 s):
// - Copia FRESCA (menos de `frescoMs`): se sirve tal cual, sin ir a la fuente.
// - Copia VIGENTE (más vieja, pero menos de `vigenteMs`): se sirve AL INSTANTE y se renueva en segundo plano para la próxima.
// - Sin copia, o VENCIDA: se espera a la fuente (como antes de esta caché).
// Si la fuente falla y hay una copia (de cualquier edad), se sirve esa: mejor un dato un poco viejo que una pantalla en error.
// Una sola petición a la fuente a la vez por clave. Con `persistir`, la última copia también se guarda en Supabase
// (tabla cache_externo): en Vercel cada función arranca sin memoria y, sin ella, la primera carga tras un rato sin uso esperaba
// a la fuente. Solo para datos chicos, salvo con `comprimir` (el dashboard y las hojas de ROI, ver roiConCache).

import { gunzipSync, gzipSync } from "node:zlib";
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
  /** Con `persistir`, para datos grandes (el dashboard: ~4 MB de JSON → ~0.4 MB): la copia se guarda en gzip y DESPUÉS de
   *  responder, para no sumarle al que espera el tiempo de comprimir y subirla. */
  comprimir?: boolean;
  /** Ir a la fuente aunque la copia esté fresca (p. ej. el botón «Actualizar» de la página). */
  forzar?: boolean;
  /** Con `forzar`: qué tan atrás (ms) pudo EMPEZAR una lectura de la fuente para que sirva. Se une a la que va en camino, o
   *  sirve la copia en memoria, solo si esa lectura empezó hace a lo más esto; si empezó antes, pudo no ver un cambio que se
   *  guardó después y se pide otra. Sin valor = se une a cualquiera que vaya en camino (y no sirve la copia). Lo usa el
   *  dashboard: tras guardar algo, 0; la recarga en vivo, lo que pasó desde lo último que vio guardado (msParaUnirse en
   *  lib/enVivoRecarga.ts): así varias pantallas abiertas comparten una lectura. */
  unirseMs?: number;
  traer: () => Promise<T>;
}

interface Copia {
  datos: unknown;
  at: number;
  /** Cuándo empezó la lectura que la trajo (solo las de este proceso): de dos lecturas traslapadas gana la que empezó después. */
  desde?: number;
}

interface EnVuelo {
  p: Promise<unknown>;
  desde: number;
}

// En globalThis: Next puede cargar este módulo por separado en cada ruta (y lo recarga en desarrollo); así todas las rutas del
// mismo proceso comparten la copia y la petición en vuelo.
const compartido = globalThis as typeof globalThis & { __cacheServidor2?: { memoria: Map<string, Copia>; enVuelo: Map<string, EnVuelo> } };
const { memoria, enVuelo } = (compartido.__cacheServidor2 ??= { memoria: new Map(), enVuelo: new Map() });

/** Corre `tarea` después de responder (en Vercel, la función sigue viva hasta que termine). Fuera de una petición
 *  (scripts, pruebas) se corre al momento sin esperarla. Nunca lanza. */
export function enSegundoPlano(tarea: () => Promise<unknown>, etiqueta: string): void {
  const segura = () => tarea().catch((e) => console.warn(`[${etiqueta}] falló en segundo plano:`, e instanceof Error ? e.message : e));
  try { after(segura); } catch { void segura(); }
}

/** Lo que se guarda en cache_externo.datos cuando se pide `comprimir`. */
interface Empacado { gz: string }

/** JSON → gzip → base64, para guardarlo como un solo texto. */
export function empacar(datos: unknown): Empacado {
  return { gz: gzipSync(JSON.stringify(datos)).toString("base64") };
}

/** Lo inverso de empacar. Una copia vieja guardada sin comprimir pasa tal cual. */
export function desempacar(guardado: unknown): unknown {
  const gz = (guardado as Partial<Empacado> | null)?.gz;
  return typeof gz === "string" ? JSON.parse(gunzipSync(Buffer.from(gz, "base64")).toString("utf8")) : guardado;
}

async function leerPersistida(clave: string, comprimir = false): Promise<Copia | null> {
  try {
    const { data, error } = await getSupabaseAdmin().from("cache_externo").select("datos, guardado_at").eq("clave", clave).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? { datos: comprimir ? desempacar(data.datos) : data.datos, at: Date.parse(data.guardado_at) } : null;
  } catch (e) {
    // Sin la copia guardada se sigue como si no hubiera (se va a la fuente): la caché nunca tumba la pantalla.
    console.warn(`[cache ${clave}] no se pudo leer la copia guardada:`, e instanceof Error ? e.message : e);
    return null;
  }
}

async function guardarPersistida(clave: string, copia: Copia, comprimir = false): Promise<void> {
  const datos = (comprimir ? empacar(copia.datos) : copia.datos) as Json;
  const { error } = await getSupabaseAdmin().from("cache_externo")
    .upsert({ clave, datos, guardado_at: new Date(copia.at).toISOString() });
  if (error) console.warn(`[cache ${clave}] no se pudo guardar la copia:`, error.message);
}

/** Va a la fuente (una sola vez a la vez por clave, salvo que la que va en camino haya empezado hace más de `unirseMs`) y
 *  deja la copia en memoria y, si se pide, en Supabase. */
function renovar<T>(o: OpcionesCache<T>, unirseMs = Infinity): Promise<T> {
  const ya = enVuelo.get(o.clave);
  if (ya && Date.now() - ya.desde <= unirseMs) return ya.p as Promise<T>;
  const vuelo = { desde: Date.now() } as EnVuelo;
  enVuelo.set(o.clave, vuelo); // antes de llamar a traer: si lanzara al momento, el finally ya la encuentra
  vuelo.p = (async () => {
    try {
      const datos = await o.traer();
      const copia: Copia = { datos, at: Date.now(), desde: vuelo.desde };
      // Dos lecturas traslapadas (una forzada no quiso unirse a la que iba): la que empezó antes no pisa a la otra.
      const actual = memoria.get(o.clave);
      if (!actual || (actual.desde ?? -Infinity) <= vuelo.desde) {
        memoria.set(o.clave, copia);
        if (o.persistir && o.comprimir) enSegundoPlano(() => guardarPersistida(o.clave, copia, true), `cache ${o.clave}`);
        else if (o.persistir) await guardarPersistida(o.clave, copia);
      }
      return datos;
    } finally {
      if (enVuelo.get(o.clave) === vuelo) enVuelo.delete(o.clave);
    }
  })();
  return vuelo.p as Promise<T>;
}

export async function conCache<T>(o: OpcionesCache<T>): Promise<T> {
  let copia = memoria.get(o.clave) ?? null;
  // Forzada con ventana: la copia en memoria sirve si la lectura que la trajo empezó dentro de ella (una persistida no sabe
  // cuándo empezó la suya: no sirve).
  if (o.forzar && o.unirseMs !== undefined && copia?.desde !== undefined && Date.now() - copia.desde <= o.unirseMs) {
    return copia.datos as T;
  }
  if (!copia && o.persistir) {
    copia = await leerPersistida(o.clave, o.comprimir);
    if (copia) memoria.set(o.clave, copia);
  }
  const estado = o.forzar ? "vencida" : estadoCopia(copia ? Date.now() - copia.at : null, o.frescoMs, o.vigenteMs);
  if (copia && estado === "fresca") return copia.datos as T;
  if (copia && estado === "vigente") {
    enSegundoPlano(() => renovar(o), `cache ${o.clave}`);
    return copia.datos as T;
  }
  try {
    return await renovar(o, o.forzar ? o.unirseMs : undefined);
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
