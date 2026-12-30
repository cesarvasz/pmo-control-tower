// SOLO SERVIDOR. El CPM CALCULADO de los elementos con subelementos (2026-12-30, pedido del usuario; regla 1 de dominio/reglas-cpm.ts):
// del primer inicio al último fin de los CPM de sus subelementos. Se GUARDA (no solo se muestra) para que todo lo que lee el CPM
// guardado —el EVM, el CPM / Status Card, Prioridades, las métricas— vea lo mismo que el tablero. Lo escribe la app sola:
//   · al cambiar el CPM de un subelemento, y al archivar uno (datos/operaciones.ts);
//   · al crear un proyecto desde una plantilla y al actualizarlo a su plantilla;
//   · una vez para todos los tableros, al estrenar la regla (2026-12-30: 41 elementos, con un script suelto que llamó a
//     recalcularCpmCalculado con quien = la app).
// Cada cambio queda en el historial del elemento, a nombre de quien hizo el cambio que lo provocó.

import { getSupabaseAdmin, selectAll, unwrap } from "@/lib/supabase-admin";
import type { Json } from "@/types/supabase";
import { cambiosCpmCalculado, type CambioCpmCalculado } from "../dominio/reglas-cpm";
import { aColumna } from "./tableros";

const db = () => getSupabaseAdmin();
const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** Quién queda en el historial (null = la app, sin usuario: el recálculo de una sola vez). */
export interface QuienCambiaCpm { uid: string | null; email: string | null }

/** Los CPM calculados que hoy no coinciden con lo guardado en un tablero (o solo en esos elementos). No escribe nada. */
export async function cpmCalculadoPendiente(tableroId: string, padres?: string[]): Promise<CambioCpmCalculado[]> {
  if (padres && !padres.length) return [];
  const ids = padres ? [...new Set(padres)] : null;
  const [columnas, elementos] = await Promise.all([
    (async () => (unwrap(await db().from("tablero_columnas").select("*").eq("tablero_id", tableroId).is("archivada_at", null)) ?? []).map(aColumna))(),
    selectAll<{ id: string; parent_id: string | null; valores: Json }>((d, h) => {
      const q = db().from("elementos").select("id, parent_id, valores").eq("tablero_id", tableroId).is("archivado_at", null);
      return (ids ? q.or(`id.in.(${ids.join(",")}),parent_id.in.(${ids.join(",")})`) : q).order("id").range(d, h);
    }),
  ]);
  return cambiosCpmCalculado(columnas, elementos.map((e) => ({ id: e.id, parentId: e.parent_id, valores: objeto(e.valores) })), ids ? new Set(ids) : undefined);
}

/** Vuelve a escribir los CPM calculados que no coinciden (todo el tablero, o solo esos elementos). Devuelve lo que cambió. */
export async function recalcularCpmCalculado(tableroId: string, quien: QuienCambiaCpm, padres?: string[]): Promise<CambioCpmCalculado[]> {
  const cambios = await cpmCalculadoPendiente(tableroId, padres);
  for (const c of cambios) {
    unwrap(await db().rpc("tablero_cambiar_valor", {
      p_elemento: c.elementoId, p_columna: c.columnaId, p_valor: c.valor as unknown as Json,
      p_usuario: quien.uid as string, p_email: quien.email as string, // null = la app (la función lo acepta)
    }));
  }
  return cambios;
}
