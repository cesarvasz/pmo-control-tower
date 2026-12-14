// SOLO SERVIDOR. El proyecto que nace de una Iniciativa aprobada (2026-12-09): al elegir una plantilla en Calidad y Cumplimiento → Aprobadas,
// la app crea el tablero del proyecto desde esa plantilla, fuera de Monday. El tablero lleva `desde_iniciativa` = Ini ID de su iniciativa,
// que es lo que lo deja entrar a las métricas (ver proyectosDeIniciativas en fuente-dashboard.ts).

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { definicionDeProyecto, siguienteCodigoPM, validarCodigoPM } from "../dominio/proyecto-iniciativa";
import { projectIdsDeIniciativas } from "./iniciativas-app";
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

/** Todos los códigos PM que ya existen: los de los tableros (por código y por nombre) y los Project ID que las iniciativas ya apartaron. */
export async function codigosPMEnUso(codigosReservados?: string[]): Promise<string[]> {
  const [tableros, reservados] = await Promise.all([
    getSupabaseAdmin().from("tableros").select("codigo, nombre").then((r) => unwrap(r) ?? []),
    codigosReservados ?? projectIdsDeIniciativas(),
  ]);
  return [...tableros.flatMap((t) => [t.codigo, t.nombre]).filter((x): x is string => !!x), ...reservados];
}

/** El código que le tocaría al próximo proyecto que nazca de una iniciativa (PM-2701, PM-2702…). */
export async function codigoSugerido(): Promise<string> {
  return siguienteCodigoPM(await codigosPMEnUso());
}

/** ¿Se puede usar este código escrito a mano? (formato y que no esté en uso). Lanza el motivo si no. */
export async function validarCodigoElegido(texto: unknown): Promise<string> {
  const r = validarCodigoPM(texto, await codigosPMEnUso());
  if (!r.ok) throw new ErrorTablero(409, r.error);
  return r.codigo;
}

/**
 * Crea el tablero del proyecto desde la plantilla, con el siguiente código PM libre (o `codigo`, el que un Admin eligió a mano: se revisa que no esté en uso).
 * `codigosReservados`: los Project ID que las iniciativas ya tienen (un código que una iniciativa ya apartó no se vuelve a dar). `roles`: los ids de persona
 * del PM y del CKU de la iniciativa.
 */
export async function crearProyectoDeIniciativa(datos: {
  me: { uid: string | null }; iniId: string; nombre: string; plantillaId: string; roles: PersonasPorRol; codigosReservados: string[];
  /** Fecha de inicio del proyecto (AAAA-MM-DD): de ella se calcula el CPM en cadena con los «Days». */
  fechaInicio: string;
  /** Código elegido por un Admin en vez del sugerido (ya autorizado por quien llama). */
  codigo?: string;
}): Promise<ProyectoDeIniciativa> {
  if (!datos.me.uid) throw new ErrorTablero(403, "Para crear el proyecto hace falta una cuenta de la app");
  const { definicion } = await leerDefinicionPlantilla(datos.plantillaId);
  const usados = await codigosPMEnUso(datos.codigosReservados);
  let codigo: string;
  if (datos.codigo) {
    const r = validarCodigoPM(datos.codigo, usados);
    if (!r.ok) throw new ErrorTablero(409, r.error);
    codigo = r.codigo;
  } else {
    codigo = siguienteCodigoPM(usados);
  }
  const id = await crearDesdeDefinicion(conColumnasPorDefecto(definicionDeProyecto(definicionConRoles(definicion, datos.roles), datos.roles.pm)), {
    nombre: datos.nombre, codigo, categoria: "proyecto", plantillaId: datos.plantillaId, desdeIniciativa: datos.iniId, fechaInicio: datos.fechaInicio,
  }, { uid: datos.me.uid });
  await recalcularCronograma(id); // los «Days» que traiga la plantilla ya dan CPM
  return { id, codigo, nombre: datos.nombre };
}
