// SOLO SERVIDOR. La iniciativa de la que nació un proyecto (tableros.desde_iniciativa = su Ini ID), para verla desde el tablero del proyecto
// (botón «Iniciativa» junto a las alertas, pedido 2026-12-10): sus datos, con las columnas que calcula la app y sus espejos.
// Se lee con el acceso del USUARIO al tablero de Iniciativas: quien no la ve en Gestión de Iniciativas tampoco la ve aquí. La bitácora y el
// historial los pide el popup a las rutas de siempre del tablero de Iniciativas (mismas reglas).

import type { AppUser } from "@/lib/permissions";
import { textoCelda, type Elemento, type TableroCompleto } from "../dominio/tablero";
import { columnasNuevaIni } from "../dominio/nueva-iniciativa";
import { valoresApp } from "./calculadas-app";
import { ErrorTablero } from "./errores";
import { ACCESO_SISTEMA_INICIATIVAS, tableroDeIniciativas } from "./iniciativas-app";
import { puedeEntrarATablero } from "./puerta";
import { leerExtras, leerTablero, listarPersonasCorto, type Acceso } from "./tableros";

/** El elemento de la iniciativa con ese Ini ID en el tablero de Iniciativas (solo items), o null. */
export function buscarIniciativa(t: TableroCompleto, iniId: string): Elemento | null {
  const k = columnasNuevaIni(t.columnas);
  if (!k.iniId) return null;
  const col = k.iniId;
  const buscado = iniId.trim().toUpperCase();
  return t.elementos.find((e) => !e.parentId && textoCelda(col, e.valores[col.id]).trim().toUpperCase() === buscado) ?? null;
}

/** La iniciativa cuyo «Project ID» es ese código (PM-012), para los proyectos que vinieron de Monday y no nacieron de una; o null.
 *  Si dos la tienen (dato mal cargado), gana la última, igual que en el dashboard (`buildIniLookup`). */
export function buscarIniciativaPorProjectId(t: TableroCompleto, codigo: string): Elemento | null {
  const col = columnasNuevaIni(t.columnas).projectId;
  if (!col) return null;
  const buscado = codigo.trim().toUpperCase();
  return t.elementos.findLast((e) => !e.parentId && textoCelda(col, e.valores[col.id]).trim().toUpperCase() === buscado) ?? null;
}

export async function iniciativaDelProyecto(iniId: string, me: AppUser, acceso: Acceso) {
  const tableroId = await tableroDeIniciativas();
  if (!tableroId) throw new ErrorTablero(404, "No hay tablero de Iniciativas");
  if (!(await puedeEntrarATablero(me, tableroId))) throw new ErrorTablero(403, `No tienes acceso a las iniciativas (para ver ${iniId})`);
  const t = await leerTablero(tableroId, acceso);
  const elemento = t ? buscarIniciativa(t, iniId) : null;
  if (!t || !elemento) {
    // ¿No existe, o existe y el usuario no la ve? (mensajes distintos para que se entienda qué pasa)
    const todo = await leerTablero(tableroId, ACCESO_SISTEMA_INICIATIVAS);
    if (todo && buscarIniciativa(todo, iniId)) throw new ErrorTablero(403, `No tienes acceso a la iniciativa ${iniId}`);
    throw new ErrorTablero(404, `La iniciativa ${iniId} ya no está en el tablero de Iniciativas`);
  }
  // Solo ella (y sus subelementos, si tuviera): las columnas calculadas, los espejos y los archivos se arman sobre este recorte.
  const solo: TableroCompleto = { ...t, elementos: t.elementos.filter((e) => e.id === elemento.id || e.parentId === elemento.id) };
  const personas = await listarPersonasCorto();
  const [calculadas, extras] = await Promise.all([valoresApp(solo, new Map(personas.map((p) => [p.id, p]))), leerExtras(solo, acceso)]);
  return {
    tableroId,
    iniId,
    elemento,
    grupo: t.grupos.find((g) => g.id === elemento.grupoId) ?? null,
    columnas: t.columnas,
    // El costo por hora del directorio no hace falta para ver una iniciativa: no viaja.
    personas: personas.map((p) => ({ ...p, costoHora: null })),
    ligados: extras.ligados,
    archivos: extras.archivos,
    comentarios: extras.comentarios[elemento.id] ?? 0,
    valoresApp: calculadas,
  };
}

export type IniciativaDelProyecto = Awaited<ReturnType<typeof iniciativaDelProyecto>>;
