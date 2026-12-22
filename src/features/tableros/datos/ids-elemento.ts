// SOLO SERVIDOR. El «ID» propio de cada entregable y actividad de un proyecto (PM-024-001; reglas en dominio/id-elemento.ts)
// en los proyectos que NO vienen de Monday (creados desde una plantilla, p. ej. al clasificar una iniciativa aprobada). Los traídos
// de Monday ya vienen numerados (los numeraba la sincronización, ya quitada). Aquí: al crear el tablero y cuando «Actualizar a la plantilla»
// le agrega elementos. Lo que se crea a mano en la app ya recibe su número solo (columna «ID automático», datos/operaciones.ts).
// Con ese ID se arma, entre otras cosas, la dirección de correo de su bitácora (datos/correo-bitacora.ts).

import { randomUUID } from "node:crypto";
import { getSupabaseAdmin, selectAll, unwrap } from "@/lib/supabase-admin";
import type { Json } from "@/types/supabase";
import { planIdsElementos, prefijoIdProyecto } from "../dominio/id-elemento";

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** Crea las columnas «ID» que falten y numera lo que aún no tenga número (sin historial: no es un cambio de datos, es su
 *  número). Solo proyectos con código que no se sincronizan con Monday; los demás no se tocan. Devuelve cuántos numeró. */
export async function asegurarIdsElementos(tableroId: string): Promise<number> {
  const db = getSupabaseAdmin();
  const t = unwrap(await db.from("tableros").select("codigo, nombre, categoria, sincroniza_monday").eq("id", tableroId).is("archivado_at", null).maybeSingle());
  if (!t || t.categoria !== "proyecto" || t.sincroniza_monday) return 0;
  const prefijo = prefijoIdProyecto(t.codigo, t.nombre);
  if (!prefijo) return 0;

  const [grupos, columnas, elementos] = await Promise.all([
    db.from("tablero_grupos").select("id, orden").eq("tablero_id", tableroId),
    db.from("tablero_columnas").select("id, nivel, tipo, rol, config, orden, archivada_at").eq("tablero_id", tableroId),
    selectAll<{ id: string; grupo_id: string | null; parent_id: string | null; orden: number; valores: Json; archivado_at: string | null }>((d, h) => db
      .from("elementos").select("id, grupo_id, parent_id, orden, valores, archivado_at").eq("tablero_id", tableroId).order("id").range(d, h)),
  ]);
  const plan = planIdsElementos({
    prefijo,
    columnas: (unwrap(columnas) ?? []).map((c) => ({ id: c.id, nivel: c.nivel === "sub" ? "sub" : "item", tipo: c.tipo, rol: c.rol, config: c.config, orden: c.orden, archivada: !!c.archivada_at })),
    grupos: unwrap(grupos) ?? [],
    elementos: elementos.map((e) => ({ id: e.id, grupoId: e.grupo_id, parentId: e.parent_id, orden: e.orden, valores: objeto(e.valores), archivado: !!e.archivado_at })),
    nuevoId: randomUUID,
  });

  if (plan.columnasNuevas.length) {
    unwrap(await db.from("tablero_columnas").insert(plan.columnasNuevas.map((c) => ({
      id: c.id, tablero_id: tableroId, nivel: c.nivel, titulo: c.titulo, tipo: c.tipo, rol: c.rol, config: c.config as unknown as Json,
      orden: c.orden, oculta: false, ancho: null, monday_column_id: null,
    }))));
  }
  // De a 8 en paralelo (un proyecto recién creado trae decenas de elementos).
  const valoresDe = new Map(elementos.map((e) => [e.id, objeto(e.valores)]));
  const pendientes = [...plan.valores];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(8, pendientes.length) }, async () => {
    while (i < pendientes.length) {
      const [id, x] = pendientes[i++];
      unwrap(await db.from("elementos").update({ valores: { ...valoresDe.get(id), [x.columnaId]: x.valor } as Json }).eq("id", id).eq("tablero_id", tableroId));
    }
  }));
  return pendientes.length;
}
