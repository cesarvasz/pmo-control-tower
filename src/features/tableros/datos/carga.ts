// SOLO SERVIDOR. Las tareas abiertas de TODOS los proyectos (dominio/carga.ts), para revisar la carga de los Responsables:
// el aviso al asignar, la alerta de riesgo por sobrecarga y la pestaña «Disponibilidad». Se cuentan todas; de las que el
// usuario no puede ver (tablero sin permiso o «solo lo mío») solo va el conteo: sin nombre, ID ni tablero.

import { getSupabaseAdmin, leerFilas, selectAll } from "@/lib/supabase-admin";
import type { Tables } from "@/types/supabase";
import { asignacionesDeTablero, CATEGORIA_CON_CARGA, type Asignacion } from "../dominio/carga";
import { elementosVisibles, porOrden } from "../dominio/tablero";
import { puede } from "../dominio/permisos";
import { aColumna, aElemento, aTablero, type Acceso } from "./tableros";

/** Los roles de columna que usa el cálculo (dominio/carga.ts): no hace falta leer las demás columnas. */
const ROLES_CARGA = ["responsable", "plan", "status", "nueva_fecha_limite", "fin_real", "id_elemento"];

export async function leerCarga(acceso: Acceso): Promise<Asignacion[]> {
  const db = getSupabaseAdmin();
  const tableros = (await leerFilas(db.from("tableros").select("*").eq("categoria", CATEGORIA_CON_CARGA).is("archivado_at", null))).map(aTablero);
  if (!tableros.length) return [];
  const ids = tableros.map((t) => t.id);
  const [columnas, elementos] = await Promise.all([
    leerFilas(db.from("tablero_columnas").select("*").in("tablero_id", ids).in("rol", ROLES_CARGA).is("archivada_at", null)),
    selectAll<Tables<"elementos">>((d, h) => db.from("elementos").select("*").in("tablero_id", ids).is("archivado_at", null).order("id").range(d, h)),
  ]);
  const colsDe = new Map<string, ReturnType<typeof aColumna>[]>();
  for (const c of columnas) colsDe.set(c.tablero_id, [...(colsDe.get(c.tablero_id) ?? []), aColumna(c)]);
  const elemsDe = new Map<string, ReturnType<typeof aElemento>[]>();
  for (const e of elementos) elemsDe.set(e.tablero_id, [...(elemsDe.get(e.tablero_id) ?? []), aElemento(e)]);

  const out: Asignacion[] = [];
  for (const tablero of tableros) {
    const cols = (colsDe.get(tablero.id) ?? []).sort(porOrden);
    const elems = elemsDe.get(tablero.id) ?? [];
    const tareas = asignacionesDeTablero({ tablero, columnas: cols, elementos: elems });
    if (!tareas.length) continue;
    const ve = puede(acceso.usuario, "ver", tablero, acceso.reglas);
    const visibles = ve ? new Set(elementosVisibles(acceso.usuario, tablero, acceso.reglas, elems).map((e) => e.id)) : new Set<string>();
    for (const a of tareas) out.push(visibles.has(a.elementoId) ? a : { ...a, tablero: null, nombre: null, codigo: null });
  }
  return out;
}
