// SOLO SERVIDOR. /proyectos (status y bitácora) en un proyecto que ya NO depende de Monday: el que nació en la app o el que se trajo de
// Monday y se CORTÓ (tableros.sincroniza_monday = false). Mientras un proyecto se sincroniza, /proyectos escribe en Monday y la
// sincronización lo trae; cortado, Monday ya no le pasa nada a la app, así que se escribe directo en su tablero. Sin esto, un cambio de
// status o un comentario hecho en /proyectos se iría a un board congelado y se perdería.
//
// Quién puede: la misma acción que en Monday (edit_proj_status, la exige la ruta). Por eso se escribe con el acceso del sistema, pero a
// nombre del usuario (historial y bitácora llevan su correo).

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import { aColumna, aElemento, leerTableroFila, type Acceso } from "./tableros";
import { ejecutarOperacion } from "./operaciones";
import { ErrorTablero } from "./errores";
import { etiquetaPorTexto } from "../dominio/metricas";
import type { ConfigStatus } from "../dominio/tipos-columna/status";
import type { Elemento, Tablero } from "../dominio/tablero";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const db = () => getSupabaseAdmin();

/** Escribe como el sistema (la ruta ya exigió edit_proj_status), con la persona del directorio de nadie: el autor es `me`. */
const ACCESO_PROYECTOS: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };

export interface ElementoEnLaApp { tablero: Tablero; elemento: Elemento }

/** El elemento de /proyectos (`itemId` = id de Monday, o el id de la app si nació aquí) si su proyecto ya NO se sincroniza con Monday.
 *  null = sigue en Monday (o no existe): ahí /proyectos escribe en Monday, como siempre. */
export async function elementoEnLaApp(itemId: string): Promise<ElementoEnLaApp | null> {
  const id = itemId.trim();
  if (!id) return null;
  const q = db().from("elementos").select("*").is("archivado_at", null);
  const fila = unwrap(await (UUID_RE.test(id) ? q.eq("id", id) : q.eq("monday_item_id", id)).limit(1).maybeSingle());
  if (!fila) return null;
  const tablero = await leerTableroFila(fila.tablero_id);
  if (!tablero || tablero.categoria !== "proyecto" || tablero.sincronizaMonday) return null;
  return { tablero, elemento: aElemento(fila) };
}

/** Cambia el status de un elemento de un proyecto que ya no depende de Monday. `columnId` = el de /proyectos (id de Monday de la columna, o
 *  el de la app si la columna nació aquí). */
export async function cambiarStatusEnLaApp(me: AppUser, ref: ElementoEnLaApp, columnId: string, label: string): Promise<void> {
  const { tablero, elemento } = ref;
  const nivel = elemento.parentId ? "sub" : "item";
  const filas = unwrap(await db().from("tablero_columnas").select("*").eq("tablero_id", tablero.id).is("archivada_at", null).eq("nivel", nivel)) ?? [];
  const cols = filas.map(aColumna).filter((c) => c.tipo === "status");
  const c = cols.find((x) => x.mondayColumnId === columnId || x.id === columnId) ?? cols.find((x) => x.rol === "status");
  if (!c) throw new ErrorTablero(404, "La columna de status ya no existe en el tablero");
  const etiqueta = etiquetaPorTexto(c.config as ConfigStatus, label);
  if (!etiqueta) throw new ErrorTablero(400, `El status «${label}» no existe en el tablero`);
  await ejecutarOperacion(me, ACCESO_PROYECTOS, tablero, { op: "valor.cambiar", elementoId: elemento.id, columnaId: c.id, valor: etiqueta });
}

/** La bitácora del elemento con la forma de las Updates de Monday que espera /proyectos (lo más nuevo primero). */
export async function bitacoraEnLaApp(ref: ElementoEnLaApp): Promise<{ id: string; textBody: string; createdAt: string; creatorName: string }[]> {
  const filas = unwrap(await db().from("elemento_comentarios").select("id, texto, creado_at, autor_nombre, autor_email")
    .eq("tablero_id", ref.tablero.id).eq("elemento_id", ref.elemento.id).is("borrado_at", null)
    .order("creado_at", { ascending: false }).limit(100)) ?? [];
  return filas.map((c) => ({ id: c.id, textBody: c.texto ?? "", createdAt: c.creado_at, creatorName: c.autor_nombre || c.autor_email || "—" }));
}

/** Publica un comentario en la bitácora del elemento, a nombre de `me`. */
export async function comentarEnLaApp(me: AppUser, ref: ElementoEnLaApp, texto: string): Promise<void> {
  await ejecutarOperacion(me, ACCESO_PROYECTOS, ref.tablero, { op: "comentario.crear", elementoId: ref.elemento.id, texto });
}
