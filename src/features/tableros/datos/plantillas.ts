// SOLO SERVIDOR. Plantillas: guardar un tablero como plantilla, listarlas y crear desde una.

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import type { Json } from "@/types/supabase";
import { categoriaValida, limpiarTexto, MAX_NOMBRE, type TableroCompleto } from "../dominio/tablero";
import { resumenDefinicion, tableroADefinicion, validarDefinicion, type DefinicionTablero } from "../dominio/definicion";
import { errorEstructura, podarDefinicion } from "../dominio/estructura-plantilla";
import { pasosDe, pasosInnovacionDe, pasosOtroDe, type PasoEntregable } from "../dominio/pasos-entregable";
import { conColumnasPorDefecto } from "../dominio/columnas-heredadas";
import { crearDesdeDefinicion } from "./materializar";
import { ErrorTablero } from "./errores";
import { esClaseAsignable, type ClaseAsignable } from "@/lib/claseProyecto";

export interface PlantillaResumen {
  id: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  /** Clase A / B / C que toma una iniciativa aprobada al elegir esta plantilla; null = no sirve para clasificar. */
  clase: ClaseAsignable | null;
  version: number;
  /** Fechas CPM bloqueadas: en los tableros de esta plantilla solo un Admin las escribe a mano. */
  cpmBloqueado: boolean;
  tableroOrigenId: string | null;
  actualizadoAt: string;
  resumen: ReturnType<typeof resumenDefinicion>;
  /** Columnas de item (título y rol) para mostrar. */
  columnas: { titulo: string; tipo: string; rol: string | null }[];
}

const claseDe = (v: unknown): ClaseAsignable | null => (esClaseAsignable(v) ? v : null);

export async function listarPlantillas(): Promise<PlantillaResumen[]> {
  const filas = unwrap(await getSupabaseAdmin().from("plantillas").select("*").is("archivada_at", null).order("nombre")) ?? [];
  return filas.map((p) => {
    const d = validarDefinicion(p.definicion);
    return {
      id: p.id, nombre: p.nombre, descripcion: p.descripcion, categoria: p.categoria, clase: claseDe(p.clase), version: p.version, cpmBloqueado: d.cpmBloqueado === true,
      tableroOrigenId: p.tablero_origen_id, actualizadoAt: p.actualizado_at, resumen: resumenDefinicion(d),
      columnas: d.columnas.filter((c) => c.nivel === "item").map((c) => ({ titulo: c.titulo, tipo: c.tipo, rol: c.rol })),
    };
  });
}

/** Guarda el tablero como plantilla nueva. Si ya hay una plantilla con ese nombre, la actualiza (versión +1). */
export async function guardarComoPlantilla(
  t: TableroCompleto, datos: { nombre?: unknown; descripcion?: unknown; conElementos?: unknown }, me: Pick<AppUser, "uid">,
): Promise<string> {
  const nombre = limpiarTexto(datos.nombre, MAX_NOMBRE);
  if (!nombre) throw new ErrorTablero(400, "La plantilla necesita un nombre");
  const definicion = tableroADefinicion(t, datos.conElementos === true) as unknown as Json;
  const db = getSupabaseAdmin();
  const previa = unwrap(await db.from("plantillas").select("id, version, definicion").eq("nombre", nombre).is("archivada_at", null).maybeSingle());
  // Guardar de nuevo con el mismo nombre no pierde los pasos del entregable que se hayan editado en la plantilla (el tablero no los guarda).
  const previaDef = previa ? validarDefinicion(previa.definicion) : null;
  const definicionFinal = {
    ...(definicion as object),
    ...(previaDef?.pasosEntregable ? { pasosEntregable: previaDef.pasosEntregable } : {}),
    ...(previaDef?.pasosEntregableOtro ? { pasosEntregableOtro: previaDef.pasosEntregableOtro } : {}),
    ...(previaDef?.pasosEntregableInnovacion ? { pasosEntregableInnovacion: previaDef.pasosEntregableInnovacion } : {}),
    ...(previaDef?.cpmBloqueado ? { cpmBloqueado: true } : {}),
  } as Json;
  const fila = {
    nombre, descripcion: limpiarTexto(datos.descripcion, 1000), categoria: t.tablero.categoria, definicion: definicionFinal,
    tablero_origen_id: t.tablero.id, actualizado_at: new Date().toISOString(),
  };
  if (previa) {
    unwrap(await db.from("plantillas").update({ ...fila, version: previa.version + 1 }).eq("id", previa.id));
    return previa.id;
  }
  return unwrap(await db.from("plantillas").insert({ ...fila, creado_por: me.uid }).select("id").single())!.id;
}

/** Las plantillas que ya tienen Clase (las que se pueden elegir al clasificar una iniciativa aprobada), por nombre. */
export async function plantillasConClase(): Promise<{ id: string; nombre: string; clase: ClaseAsignable }[]> {
  const filas = unwrap(await getSupabaseAdmin().from("plantillas").select("id, nombre, clase").is("archivada_at", null).not("clase", "is", null).order("nombre")) ?? [];
  return filas.flatMap((p) => { const clase = claseDe(p.clase); return clase ? [{ id: p.id, nombre: p.nombre, clase }] : []; });
}

/** La plantilla elegida para clasificar: su nombre y su Clase. Falla si no existe, está archivada o no tiene Clase. */
export async function claseDePlantilla(id: string): Promise<{ nombre: string; clase: ClaseAsignable }> {
  const p = unwrap(await getSupabaseAdmin().from("plantillas").select("nombre, clase").eq("id", id).is("archivada_at", null).maybeSingle());
  if (!p) throw new ErrorTablero(404, "Plantilla no encontrada");
  const clase = claseDe(p.clase);
  if (!clase) throw new ErrorTablero(409, `La plantilla «${p.nombre}» no tiene Clase. Asígnasela en Tableros → Plantillas.`);
  return { nombre: p.nombre, clase };
}

/** Edita lo básico de una plantilla: nombre, descripción y Clase (clase null o "" = sin Clase). Lo que no llega no cambia. */
export async function editarPlantilla(
  id: string, datos: { nombre?: unknown; descripcion?: unknown; clase?: unknown; definicion?: unknown; cpmBloqueado?: unknown },
): Promise<void> {
  const db = getSupabaseAdmin();
  const actual = unwrap(await db.from("plantillas").select("id, nombre, version, definicion").eq("id", id).is("archivada_at", null).maybeSingle());
  if (!actual) throw new ErrorTablero(404, "Plantilla no encontrada");
  const cambios: {
    nombre?: string; descripcion?: string | null; clase?: ClaseAsignable | null; definicion?: Json; version?: number; actualizado_at: string;
  } = { actualizado_at: new Date().toISOString() };
  if (datos.definicion !== undefined) {
    // La estructura editada: se valida igual que una que viene de la base, pero aquí lo inválido se rechaza en vez de descartarse.
    const crudo = (typeof datos.definicion === "object" && datos.definicion !== null ? datos.definicion : {}) as Record<string, unknown>;
    const cuenta = (x: unknown) => (Array.isArray(x) ? x.length : 0);
    if (!cuenta(crudo.grupos)) throw new ErrorTablero(400, "La plantilla necesita al menos un grupo.");
    const def = podarDefinicion(validarDefinicion(crudo));
    const error = errorEstructura(def);
    if (error) throw new ErrorTablero(400, error);
    if (def.grupos.length !== cuenta(crudo.grupos) || def.columnas.length !== cuenta(crudo.columnas)) {
      throw new ErrorTablero(400, "La estructura tiene grupos o columnas inválidos (tipo desconocido o clave repetida)");
    }
    // `validarDefinicion` deja sin rol a la columna que repite el de otra del mismo nivel: aquí eso es un error, no algo que se arregle en silencio.
    const rolesCrudos = (Array.isArray(crudo.columnas) ? crudo.columnas : []).filter((c) => typeof c?.rol === "string" && c.rol).length;
    if (rolesCrudos !== def.columnas.filter((c) => c.rol).length) throw new ErrorTablero(400, "Dos columnas del mismo nivel tienen el mismo rol para las métricas");
    cambios.definicion = def as unknown as Json;
    cambios.version = actual.version + 1;
  }
  // Fechas CPM bloqueadas o editables: se guarda en la definición, sin versión nueva (no cambia la estructura).
  if (datos.cpmBloqueado !== undefined) {
    if (typeof datos.cpmBloqueado !== "boolean") throw new ErrorTablero(400, "cpmBloqueado debe ser verdadero o falso");
    const base = (cambios.definicion ?? actual.definicion) as Record<string, unknown>;
    const { cpmBloqueado: _anterior, ...resto } = base;
    void _anterior;
    cambios.definicion = (datos.cpmBloqueado ? { ...resto, cpmBloqueado: true } : resto) as unknown as Json;
  }
  if (datos.nombre !== undefined) {
    const nombre = limpiarTexto(datos.nombre, MAX_NOMBRE);
    if (!nombre) throw new ErrorTablero(400, "La plantilla necesita un nombre");
    if (nombre !== actual.nombre) {
      const repetida = unwrap(await db.from("plantillas").select("id").eq("nombre", nombre).is("archivada_at", null).neq("id", id).maybeSingle());
      if (repetida) throw new ErrorTablero(409, `Ya hay otra plantilla llamada «${nombre}»`);
      cambios.nombre = nombre;
    }
  }
  if (datos.descripcion !== undefined) cambios.descripcion = limpiarTexto(datos.descripcion, 1000) || null;
  if (datos.clase !== undefined) {
    if (datos.clase === null || datos.clase === "") cambios.clase = null;
    else if (esClaseAsignable(datos.clase)) cambios.clase = datos.clase;
    else throw new ErrorTablero(400, "La Clase debe ser A, B o C");
  }
  unwrap(await db.from("plantillas").update(cambios).eq("id", id));
}

export async function archivarPlantilla(id: string): Promise<void> {
  const r = unwrap(await getSupabaseAdmin().from("plantillas").update({ archivada_at: new Date().toISOString() }).eq("id", id).select("id"));
  if (!r?.length) throw new ErrorTablero(404, "Plantilla no encontrada");
}

export async function leerDefinicionPlantilla(id: string): Promise<{ definicion: DefinicionTablero; categoria: string }> {
  const p = unwrap(await getSupabaseAdmin().from("plantillas").select("definicion, categoria").eq("id", id).is("archivada_at", null).maybeSingle());
  if (!p) throw new ErrorTablero(404, "Plantilla no encontrada");
  return { definicion: validarDefinicion(p.definicion), categoria: p.categoria };
}

/** ¿La plantilla de este tablero bloquea las fechas CPM (solo un Admin las escribe a mano)? Sin plantilla, o si ya no existe: no. */
export async function cpmBloqueadoDelTablero(tablero: { plantillaId: string | null }): Promise<boolean> {
  if (!tablero.plantillaId) return false;
  const p = unwrap(await getSupabaseAdmin().from("plantillas").select("definicion").eq("id", tablero.plantillaId).maybeSingle());
  return !!p && validarDefinicion(p.definicion).cpmBloqueado === true;
}

/** Los pasos que lleva un entregable en este tablero: los de su plantilla (la lista actual, aunque se haya editado después de crear el tablero)
 *  o la base si la plantilla no los trae o ya no existe. `desarrollo` = entregable de desarrollo; `innovacion` = de innovación (prototipo + desarrollo);
 *  `otro` = el que no es ninguno de los dos. */
export async function pasosDelTablero(tablero: { plantillaId: string | null }): Promise<{ desarrollo: PasoEntregable[]; innovacion: PasoEntregable[]; otro: PasoEntregable[] }> {
  if (!tablero.plantillaId) return { desarrollo: [], innovacion: [], otro: [] };
  const p = unwrap(await getSupabaseAdmin().from("plantillas").select("definicion").eq("id", tablero.plantillaId).maybeSingle());
  const def = p ? validarDefinicion(p.definicion) : null;
  return { desarrollo: pasosDe(def), innovacion: pasosInnovacionDe(def), otro: pasosOtroDe(def) };
}

export async function crearDesdePlantilla(
  plantillaId: string, datos: { nombre?: unknown; codigo?: unknown; categoria?: unknown }, me: AppUser,
): Promise<string> {
  const { definicion, categoria } = await leerDefinicionPlantilla(plantillaId);
  return crearDesdeDefinicion(conColumnasPorDefecto(definicion), {
    nombre: datos.nombre, codigo: datos.codigo, categoria: datos.categoria ? categoriaValida(datos.categoria) : categoria, plantillaId,
  }, me);
}
