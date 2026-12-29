// SOLO SERVIDOR. Las prioridades de Gerencia General de un año (tablero Estrategia) con lo que tienen ligado, para /prioridades.
// La cuenta vive en dominio/prioridades.ts; aquí solo se leen los tres tableros, los proyectos y el directorio.
// Se lee con acceso de sistema: la puerta es la página «prioridades» (la ruta la exige antes de llamar aquí).

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { armarPrioridades, prioridadDelProyecto, type EntradaPrioridades, type PrioridadDelProyecto, type PrioridadesAnio } from "../dominio/prioridades";
import type { Tablero } from "../dominio/tablero";
import { tableroDeEstrategia } from "./estrategia-app";
import { tableroDeIniciativas } from "./iniciativas-app";
import { leerTablero, listarPersonasCorto, type Acceso } from "./tableros";

const ACCESO_SISTEMA: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };

/** Id del tablero de PML: el que vino de Monday si lo hay; si no, el primero creado. null = no hay. */
async function tableroDePml(): Promise<string | null> {
  const filas = unwrap(await getSupabaseAdmin().from("tableros").select("id, monday_board_id, creado_at")
    .eq("categoria", "pml").is("archivado_at", null).order("creado_at")) ?? [];
  return (filas.find((f) => f.monday_board_id) ?? filas[0])?.id ?? null;
}

/** Año actual en Guatemala (la app trabaja en America/Guatemala). */
const anioGuatemala = () => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Guatemala", year: "numeric" }).format(new Date()));

/** Lo que necesita el dominio: los tableros Estrategia, Iniciativas y PML, los proyectos vigentes y el directorio. null = no hay Estrategia. */
async function leerEntrada(): Promise<EntradaPrioridades | null> {
  const [estId, iniId, pmlId] = await Promise.all([tableroDeEstrategia(), tableroDeIniciativas(), tableroDePml()]);
  if (!estId) return null;
  const [estrategia, iniciativas, pml, proyectos, personas] = await Promise.all([
    leerTablero(estId, ACCESO_SISTEMA),
    iniId ? leerTablero(iniId, ACCESO_SISTEMA) : null,
    pmlId ? leerTablero(pmlId, ACCESO_SISTEMA) : null,
    getSupabaseAdmin().from("tableros").select("codigo, desde_iniciativa, estrategia_id").eq("categoria", "proyecto").is("archivado_at", null).then(unwrap),
    listarPersonasCorto(),
  ]);
  if (!estrategia) return null;
  return {
    estrategia, iniciativas, pml,
    proyectos: (proyectos ?? []).map((p) => ({ codigo: p.codigo, desdeIniciativa: p.desde_iniciativa, estrategiaId: p.estrategia_id })),
    personas: new Map(personas.map((p) => [p.id, p.nombre])),
  };
}

export async function leerPrioridades(anio: number | null, prioridadId: string | null = null): Promise<PrioridadesAnio> {
  const e = await leerEntrada();
  return e ? armarPrioridades(e, anio, anioGuatemala(), prioridadId) : { anio: null, anios: [], prioridades: [] };
}

/** La «Prioridad GG» de un tablero de proyecto: a cuáles llega por su iniciativa, la puesta a mano y las opciones para elegir.
 *  Quien la pide ya pasó la puerta del tablero (puede verlo); los nombres de las prioridades no son reservados. */
export async function prioridadDeTablero(t: Pick<Tablero, "codigo" | "estrategiaId">): Promise<PrioridadDelProyecto> {
  const e = await leerEntrada();
  return e ? prioridadDelProyecto(e, t.codigo, t.estrategiaId ?? null) : { porIniciativa: [], aMano: null, opciones: [] };
}

/** ¿Es `id` una prioridad (elemento de nivel item, vigente, del tablero Estrategia)? Para validar antes de guardarla en un proyecto. */
export async function esPrioridad(id: string): Promise<boolean> {
  const estId = await tableroDeEstrategia();
  if (!estId) return false;
  const fila = unwrap(await getSupabaseAdmin().from("elementos").select("id").eq("id", id).eq("tablero_id", estId)
    .is("parent_id", null).is("archivado_at", null).maybeSingle());
  return !!fila;
}
