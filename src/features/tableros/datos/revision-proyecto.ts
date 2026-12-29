// SOLO SERVIDOR. «Datos faltantes» de un proyecto nacido de una Iniciativa aprobada: qué le falta para medirse bien en las métricas.
// Se arma con lo MISMO que ven las métricas (el proyecto procesado y enlazado con su iniciativa). Lo usan el botón de la pestaña Aprobadas
// (por Ini ID) y el botón dentro del propio tablero (por id del tablero).

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { getClases } from "@/lib/store";
import { buildIniLookup, projEnrichBoards, projProcess } from "@/lib/proj";
import { revisarProyecto, type RevisionProyecto } from "../dominio/revision-proyecto";
import { ErrorTablero } from "./errores";
import { leerTablero } from "./tableros";
import { proyectoDesdeTableros } from "./fuente-dashboard";
import { ACCESO_SISTEMA_INICIATIVAS } from "./iniciativas-app";
import type { ProyectoDeIniciativa } from "./proyecto-iniciativa";

export async function revisionDeProyecto(tableroId: string): Promise<{ proyecto: ProyectoDeIniciativa; revision: RevisionProyecto }> {
  const fila = unwrap(await getSupabaseAdmin().from("tableros").select("id, codigo, nombre, desde_iniciativa").eq("id", tableroId).is("archivado_at", null).maybeSingle());
  if (!fila) throw new ErrorTablero(404, "El tablero del proyecto ya no existe");
  if (!fila.desde_iniciativa) throw new ErrorTablero(409, "Este tablero no es un proyecto nacido de una iniciativa: la revisión de datos faltantes es solo para esos proyectos.");
  const proyecto: ProyectoDeIniciativa = { id: fila.id, codigo: fila.codigo ?? "", nombre: fila.nombre };

  const [t, clases, contexto] = await Promise.all([leerTablero(proyecto.id, ACCESO_SISTEMA_INICIATIVAS), getClases(), proyectoDesdeTableros(proyecto.id)]);
  if (!t) throw new ErrorTablero(404, "El tablero del proyecto ya no existe");
  const { allBoardsMeta, projRaw, iniItems, hrItems } = contexto;
  // Lo que ven las métricas: los items del proyecto procesados y el proyecto enlazado con su iniciativa (PM, CKU, Estrategia, Sponsor…).
  const items = projRaw ? projProcess(projRaw.name, projRaw.id, projRaw.items_page.items) : [];
  const board = projEnrichBoards(allBoardsMeta, items, buildIniLookup(iniItems, hrItems), clases).find((b) => b.id === proyecto.id) ?? null;

  const revision = revisarProyecto({
    clase: clases[proyecto.id]?.clase ?? null, board, items, grupos: t.grupos.map((g) => g.titulo),
    columnas: t.columnas, categoria: t.tablero.categoria,
  });
  return { proyecto, revision };
}
