// SOLO SERVIDOR. El proyecto que nace de una Iniciativa aprobada (2026-12-09): al elegir una plantilla en Calidad y Cumplimiento → Aprobadas,
// la app crea el tablero del proyecto desde esa plantilla, fuera de Monday. El tablero lleva `desde_iniciativa` = Ini ID de su iniciativa,
// que es lo que lo deja entrar a las métricas (ver proyectosDeIniciativas en fuente-dashboard.ts).

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { definicionDeProyecto, siguienteCodigoPM } from "../dominio/proyecto-iniciativa";
import { definicionConRoles, type PersonasPorRol } from "../dominio/roles-proyecto";
import { conColumnasPorDefecto } from "../dominio/columnas-heredadas";
import { crearDesdeDefinicion } from "./materializar";
import { recalcularCronograma } from "./cronograma-auto";
import { leerDefinicionPlantilla } from "./plantillas";
import { ErrorTablero } from "./errores";

export interface ProyectoDeIniciativa { id: string; codigo: string; nombre: string }

/** El proyecto ya creado para esa iniciativa (por su Ini ID), o null. */
export async function proyectoDeIniciativa(iniId: string): Promise<ProyectoDeIniciativa | null> {
  const t = unwrap(await getSupabaseAdmin().from("tableros").select("id, codigo, nombre").eq("desde_iniciativa", iniId).is("archivado_at", null).maybeSingle());
  return t ? { id: t.id, codigo: t.codigo ?? "", nombre: t.nombre } : null;
}

/** Los proyectos nacidos de iniciativas, por Ini ID (para marcarlos en la pestaña Aprobadas). */
export async function proyectosPorIniciativa(): Promise<Record<string, ProyectoDeIniciativa>> {
  const filas = unwrap(await getSupabaseAdmin().from("tableros").select("id, codigo, nombre, desde_iniciativa")
    .not("desde_iniciativa", "is", null).is("archivado_at", null)) ?? [];
  return Object.fromEntries(filas.map((t) => [t.desde_iniciativa as string, { id: t.id, codigo: t.codigo ?? "", nombre: t.nombre }]));
}

/**
 * Crea el tablero del proyecto desde la plantilla, con el siguiente código PM libre. `codigosReservados`: los Project ID que las iniciativas ya
 * tienen (un código que una iniciativa ya apartó no se vuelve a dar). `roles`: los ids de persona del PM y del CKU de la iniciativa.
 */
export async function crearProyectoDeIniciativa(datos: {
  me: { uid: string | null }; iniId: string; nombre: string; plantillaId: string; roles: PersonasPorRol; codigosReservados: string[];
  /** Fecha de inicio del proyecto (AAAA-MM-DD): de ella se calcula el CPM en cadena con los «Days». */
  fechaInicio: string;
}): Promise<ProyectoDeIniciativa> {
  if (!datos.me.uid) throw new ErrorTablero(403, "Para crear el proyecto hace falta una cuenta de la app");
  const db = getSupabaseAdmin();
  const { definicion } = await leerDefinicionPlantilla(datos.plantillaId);
  const enUso = unwrap(await db.from("tableros").select("codigo, nombre")) ?? [];
  const codigo = siguienteCodigoPM([...enUso.flatMap((t) => [t.codigo, t.nombre]), ...datos.codigosReservados]);
  const id = await crearDesdeDefinicion(conColumnasPorDefecto(definicionDeProyecto(definicionConRoles(definicion, datos.roles), datos.roles.pm)), {
    nombre: datos.nombre, codigo, categoria: "proyecto", plantillaId: datos.plantillaId, desdeIniciativa: datos.iniId, fechaInicio: datos.fechaInicio,
  }, { uid: datos.me.uid });
  await recalcularCronograma(id); // los «Days» que traiga la plantilla ya dan CPM
  return { id, codigo, nombre: datos.nombre };
}
