// SOLO SERVIDOR. Guarda el CPM calculado (dominio/cronograma-auto.ts) de un tablero que tiene fecha de inicio. Se llama después de todo lo que
// lo puede mover: los Days, el orden, agregar o quitar elementos, la fecha de inicio… Solo escribe lo que CAMBIÓ.
// Los CPM calculados se guardan como cualquier CPM (así el Gantt, las métricas y el costo los leen sin saber que se calcularon) y no dejan historial.

import { getSupabaseAdmin, leerFilas, selectAll, unwrap } from "@/lib/supabase-admin";
import type { Json, Tables } from "@/types/supabase";
import { planificarCronograma, esFechaIso, type NodoCronograma } from "../dominio/cronograma-auto";
import { porOrden } from "../dominio/tablero";
import { timeline } from "../dominio/tipos-columna/timeline";
import { aColumna, aElemento, aGrupo } from "./tableros";

const mismoRango = (a: { desde: string; hasta: string } | null, b: { desde: string; hasta: string } | null) =>
  a === b || (!!a && !!b && a.desde === b.desde && a.hasta === b.hasta);

/** Recalcula y guarda el CPM de todo el tablero. Devuelve cuántas celdas cambió (0 si el tablero no tiene fecha de inicio). */
export async function recalcularCronograma(tableroId: string): Promise<number> {
  const db = getSupabaseAdmin();
  const t = unwrap(await db.from("tableros").select("fecha_inicio").eq("id", tableroId).is("archivado_at", null).maybeSingle());
  if (!t?.fecha_inicio || !esFechaIso(t.fecha_inicio)) return 0;

  const [grupos, columnas, elementos] = await Promise.all([
    leerFilas(db.from("tablero_grupos").select("*").eq("tablero_id", tableroId).is("archivado_at", null)),
    leerFilas(db.from("tablero_columnas").select("*").eq("tablero_id", tableroId).is("archivada_at", null)),
    selectAll<Tables<"elementos">>((d, h) => db.from("elementos").select("*").eq("tablero_id", tableroId).is("archivado_at", null).order("id").range(d, h)),
  ]);
  const cols = columnas.map(aColumna);
  const rol = (nivel: "item" | "sub", r: string) => cols.find((c) => c.nivel === nivel && c.rol === r);
  const planItem = rol("item", "plan"), diasItem = rol("item", "dias_plan");
  const planSub = rol("sub", "plan"), diasSub = rol("sub", "dias_plan");
  if (!planItem || !diasItem) return 0;

  const els = elementos.map(aElemento).sort(porOrden);
  const subsDe = new Map<string, typeof els>();
  for (const e of els) if (e.parentId) subsDe.set(e.parentId, [...(subsDe.get(e.parentId) ?? []), e]);
  const grupoOrden = new Map(grupos.map(aGrupo).sort(porOrden).map((g, i) => [g.id, i]));
  const items = els.filter((e) => !e.parentId && e.grupoId && grupoOrden.has(e.grupoId))
    .sort((a, b) => grupoOrden.get(a.grupoId!)! - grupoOrden.get(b.grupoId!)! || porOrden(a, b));

  // Un item con subelementos solo entra si el nivel de subelementos tiene su CPM y sus Días: si no, el item se deja como está.
  const nodos: NodoCronograma[] = [];
  const quedan = new Set<string>(); // elementos a los que la app les calcula el CPM
  for (const it of items) {
    const subs = subsDe.get(it.id) ?? [];
    if (subs.length && !(planSub && diasSub)) continue;
    nodos.push({ id: it.id, dias: it.valores[diasItem.id], subs: subs.map((s) => ({ id: s.id, dias: s.valores[diasSub!.id] })) });
    quedan.add(it.id);
    for (const s of subs) quedan.add(s.id);
  }

  const { rangos } = planificarCronograma(t.fecha_inicio, nodos);
  const cambios: { elemento: string; columna: string; valor: Json }[] = [];
  for (const e of els) {
    if (!quedan.has(e.id)) continue;
    const col = e.parentId ? planSub : planItem;
    if (!col) continue;
    const nuevo = rangos.get(e.id) ?? null;
    if (mismoRango(timeline.valor.validar(e.valores[col.id], {}), nuevo)) continue;
    cambios.push({ elemento: e.id, columna: col.id, valor: (nuevo ?? null) as Json });
  }
  if (!cambios.length) return 0;
  unwrap(await db.rpc("tablero_fijar_valores", { p_cambios: cambios as unknown as Json }));
  unwrap(await db.from("tableros").update({ actualizado_at: new Date().toISOString() }).eq("id", tableroId));
  return cambios.length;
}
