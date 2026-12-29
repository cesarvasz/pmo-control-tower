// SOLO SERVIDOR. Qué proyectos (y qué entregables de cada uno) ve el usuario en /cpm. Las reglas, en dominio/cpm-vista.ts.
// Admin (acción prioridades_ver_todas) = todos; si no, los proyectos de las prioridades donde es Sponsor (completos) y los
// entregables donde es el Responsable (items de Lanzamiento, fase «L»): su persona del directorio manda, no su rol.

import { getSupabaseAdmin, leerFilas } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import { armarAlcanceCpm, type AlcanceCpm } from "../dominio/cpm-vista";
import { ACCION_VER_TODAS_PRIORIDADES } from "../dominio/prioridades";
import { usuarioTableros } from "./puerta";
import { proyectosVisibles } from "./prioridades";

/** La fase de los grupos de Lanzamiento (Launch) en tablero_grupos.fase. */
const FASE_LANZAMIENTO = "L";

export async function alcanceCpm(me: AppUser): Promise<AlcanceCpm> {
  if (me.permissions.actions[ACCION_VER_TODAS_PRIORIDADES]) return { todas: true, proyectos: [] };
  const personaId = (await usuarioTableros(me)).personaId;
  if (!personaId) return { todas: false, proyectos: [] };
  const db = getSupabaseAdmin();

  const [codigosSponsor, tableros, suyos] = await Promise.all([
    proyectosVisibles({ todas: false, personaId }),
    leerFilas(db.from("tableros").select("id, codigo, monday_board_id").eq("categoria", "proyecto").is("archivado_at", null)),
    leerFilas(db.from("elementos").select("id, monday_item_id, tablero_id, grupo_id").is("parent_id", null).is("archivado_at", null)
      .contains("responsables", [personaId])),
  ]);
  const idsGrupo = [...new Set(suyos.map((e) => e.grupo_id).filter((g): g is string => !!g))];
  const grupos = idsGrupo.length ? await leerFilas(db.from("tablero_grupos").select("id, fase").in("id", idsGrupo)) : [];
  const lanzamiento = new Set(grupos.filter((g) => g.fase === FASE_LANZAMIENTO).map((g) => g.id));

  // El dashboard conoce el proyecto por su id de Monday si lo tuvo; si no, por el del tablero (fuente-dashboard.ts).
  const porTablero = new Map(tableros.map((t) => [t.id, { boardId: t.monday_board_id ?? t.id, codigo: (t.codigo ?? "").toUpperCase() }]));
  const sponsor = [...porTablero.values()].filter((t) => t.codigo && (codigosSponsor?.has(t.codigo) ?? false));

  const cku = new Map<string, { boardId: string; codigo: string; entregables: string[] }>();
  for (const e of suyos) {
    const t = porTablero.get(e.tablero_id);
    if (!t || !e.grupo_id || !lanzamiento.has(e.grupo_id)) continue;
    const x = cku.get(t.boardId) ?? { ...t, entregables: [] };
    x.entregables.push(e.id);
    if (e.monday_item_id) x.entregables.push(e.monday_item_id);
    cku.set(t.boardId, x);
  }
  return { todas: false, proyectos: armarAlcanceCpm(sponsor, [...cku.values()]) };
}

