// SOLO SERVIDOR. Las prioridades de Gerencia General de un año (tablero Estrategia) con lo que tienen ligado, para /prioridades.
// La cuenta vive en dominio/prioridades.ts; aquí solo se leen los tres tableros, los proyectos y el directorio.
// Se lee con acceso de sistema: la puerta es la página «prioridades» (la ruta la exige antes de llamar aquí).

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { armarPrioridades, type PrioridadesAnio } from "../dominio/prioridades";
import { tableroDeEstrategia } from "./estrategia-app";
import { tableroDeIniciativas } from "./iniciativas-app";
import { leerTablero, listarPersonasCorto, type Acceso } from "./tableros";

const ACCESO_SISTEMA: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };

/** Id del tablero de PML: el ligado al board de Monday de REQ si lo hay; si no, el primero. null = no hay. */
async function tableroDePml(): Promise<string | null> {
  const filas = unwrap(await getSupabaseAdmin().from("tableros").select("id, monday_board_id, creado_at")
    .eq("categoria", "pml").is("archivado_at", null).order("creado_at")) ?? [];
  const req = process.env.MONDAY_REQ_BOARD_ID;
  return (filas.find((f) => req && f.monday_board_id === req) ?? filas.find((f) => f.monday_board_id) ?? filas[0])?.id ?? null;
}

/** Año actual en Guatemala (la app trabaja en America/Guatemala). */
const anioGuatemala = () => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Guatemala", year: "numeric" }).format(new Date()));

export async function leerPrioridades(anio: number | null): Promise<PrioridadesAnio> {
  const [estId, iniId, pmlId] = await Promise.all([tableroDeEstrategia(), tableroDeIniciativas(), tableroDePml()]);
  if (!estId) return { anio: null, anios: [], prioridades: [] };
  const [estrategia, iniciativas, pml, proyectos, personas] = await Promise.all([
    leerTablero(estId, ACCESO_SISTEMA),
    iniId ? leerTablero(iniId, ACCESO_SISTEMA) : null,
    pmlId ? leerTablero(pmlId, ACCESO_SISTEMA) : null,
    getSupabaseAdmin().from("tableros").select("codigo, desde_iniciativa").eq("categoria", "proyecto").is("archivado_at", null).then(unwrap),
    listarPersonasCorto(),
  ]);
  if (!estrategia) return { anio: null, anios: [], prioridades: [] };
  return armarPrioridades({
    estrategia, iniciativas, pml,
    proyectos: (proyectos ?? []).map((p) => ({ codigo: p.codigo, desdeIniciativa: p.desde_iniciativa })),
    personas: new Map(personas.map((p) => [p.id, p.nombre])),
  }, anio, anioGuatemala());
}
