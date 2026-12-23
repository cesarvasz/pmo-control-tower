// SOLO SERVIDOR. Quién edita el Status Card de un proyecto (su Alcance y el responsable y motivo de cada atraso): quien puede
// «Editar valores» en el tablero del proyecto, con la misma regla del tablero (dominio/permisos.ts): Admin, el PM del proyecto
// (tableros_usuario), el backup del PM de ese proyecto (botón «🤝 Backup», 2026-12-23) y un rol al que una regla le dé ese nivel. Verlo no pide nada más: lo abre quien llega a él desde su página.

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import { puede, type TableroRef } from "../dominio/permisos";
import { listarReglas } from "./permisos";
import { usuarioTableros } from "./puerta";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El tablero de un proyecto a partir de su id en el dashboard (el board de Monday, o el id del tablero si nació en la app). */
export async function tableroDelProyecto(boardId: string): Promise<TableroRef | null> {
  const q = getSupabaseAdmin().from("tableros").select("id, categoria").eq("categoria", "proyecto").is("archivado_at", null);
  const t = unwrap(await (ES_UUID.test(boardId) ? q.eq("id", boardId) : q.eq("monday_board_id", boardId)).maybeSingle());
  return t ? { id: t.id, categoria: t.categoria } : null;
}

/** ¿Puede editar el Status Card de este proyecto? */
export async function puedeEditarStatusCard(me: AppUser, boardId: string): Promise<boolean> {
  if (!me.roleId) return false;
  const t = await tableroDelProyecto(boardId);
  if (!t) return false;
  const [u, reglas] = await Promise.all([usuarioTableros(me), listarReglas()]);
  return puede(u, "editar_valor", t, reglas);
}

/** Lanza "forbidden" si no puede editar el Status Card de este proyecto. */
export async function exigirEditarStatusCard(me: AppUser, boardId: string): Promise<void> {
  if (!(await puedeEditarStatusCard(me, boardId))) throw new Error("forbidden");
}

/** ¿Ese item (o hito) es del proyecto? Su id en el dashboard es el de Monday o el del elemento. Si no está en ningún tablero
 *  (p. ej. un id armado por fase), no se puede comprobar y se acepta: el permiso ya se revisó sobre el proyecto. */
export async function itemEsDelProyecto(itemId: string, boardId: string): Promise<boolean> {
  const db = getSupabaseAdmin();
  const q = db.from("elementos").select("tablero_id").is("archivado_at", null).limit(1);
  const [e] = unwrap(await (ES_UUID.test(itemId) ? q.eq("id", itemId) : q.eq("monday_item_id", itemId))) ?? [];
  if (!e) return true;
  const t = await tableroDelProyecto(boardId);
  return !!t && t.id === e.tablero_id;
}
