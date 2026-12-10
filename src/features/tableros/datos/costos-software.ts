// SOLO SERVIDOR. Costos de SOFTWARE de un proyecto (tablero), pedido 2026-12-10: se suman al Plan Cost del resumen de arriba del tablero.
// Se guardan en `costos_software`; quitar una línea la archiva (nada se borra). Las reglas están en dominio/costos-software.ts.

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { planSoftware, validarLineasSoftware, type CostoSoftware } from "../dominio/costos-software";
import { ErrorTablero } from "./errores";

const aCosto = (f: { id: string; descripcion: string; monto: number | string }): CostoSoftware => ({ id: f.id, descripcion: f.descripcion, monto: Number(f.monto) });

/** Los costos de software vigentes del tablero, en su orden. */
export async function leerCostosSoftware(tableroId: string): Promise<CostoSoftware[]> {
  const filas = unwrap(await getSupabaseAdmin().from("costos_software").select("id, descripcion, monto")
    .eq("tablero_id", tableroId).is("archivado_at", null).order("orden").order("creado_at")) ?? [];
  return filas.map(aCosto);
}

/**
 * Deja los costos de software del tablero como la lista que mandó el popup (agrega, cambia y archiva). Devuelve cómo estaban y cómo
 * quedaron (para el historial). El permiso lo revisa la operación que la llama.
 */
export async function guardarCostosSoftware(tableroId: string, crudo: unknown, autor: string): Promise<{ antes: CostoSoftware[]; despues: CostoSoftware[] }> {
  let lineas;
  try { lineas = validarLineasSoftware(crudo); } catch (e) { throw new ErrorTablero(400, e instanceof Error ? e.message : "Lista de costos inválida"); }
  const antes = await leerCostosSoftware(tableroId);
  let plan;
  try { plan = planSoftware(antes, lineas); } catch (e) { throw new ErrorTablero(409, e instanceof Error ? e.message : "Los costos cambiaron"); }

  const db = getSupabaseAdmin();
  const t = new Date().toISOString();
  if (plan.archivar.length) {
    unwrap(await db.from("costos_software").update({ archivado_at: t, actualizado_por: autor, actualizado_at: t }).in("id", plan.archivar).eq("tablero_id", tableroId));
  }
  for (const x of plan.actualizar) {
    unwrap(await db.from("costos_software").update({ descripcion: x.descripcion, monto: x.monto, orden: x.orden, actualizado_por: autor, actualizado_at: t })
      .eq("id", x.id).eq("tablero_id", tableroId));
  }
  if (plan.insertar.length) {
    unwrap(await db.from("costos_software").insert(plan.insertar.map((x) => ({ tablero_id: tableroId, descripcion: x.descripcion, monto: x.monto, orden: x.orden, creado_por: autor }))));
  }
  return { antes, despues: await leerCostosSoftware(tableroId) };
}
