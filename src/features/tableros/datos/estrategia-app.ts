// SOLO SERVIDOR. Estrategia como parte de la app (fuera de /tableros): cuál es EL tablero de Estrategia.

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";

/** Id del tablero oficial de Estrategia: el ligado al board de Monday si lo hay (si hubiera más, el primero). null = no hay. */
export async function tableroDeEstrategia(): Promise<string | null> {
  const filas = unwrap(await getSupabaseAdmin().from("tableros").select("id, monday_board_id, creado_at")
    .eq("categoria", "estrategia").is("archivado_at", null).order("creado_at")) ?? [];
  return (filas.find((f) => f.monday_board_id) ?? filas[0])?.id ?? null;
}
