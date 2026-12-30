// SOLO SERVIDOR. Riesgos del proyecto (2026-12-29): leer, crear, editar y borrar los riesgos de un tablero de proyecto. Las reglas
// (campos, validación, criticidad, quién edita) viven en dominio/riesgos.ts; la tabla, en
// supabase/migrations/20261229120000_riesgos.sql. La pantalla se entera de los cambios de otros por los avisos en vivo.

import { DbError, getSupabaseAdmin, PG, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import type { Tables } from "@/types/supabase";
import type { UsuarioTableros } from "../dominio/permisos";
import type { Tablero } from "../dominio/tablero";
import { esUuid } from "../dominio/minutas";
import {
  codigoRiesgo, criticidad, mitigacionVencida, nivelCriticidad, ordenarRiesgos, permisoRiesgos, tieneRiesgos, validarRiesgo,
  type AlertaRiesgo, type EstadoRiesgo, type EstrategiaRiesgo, type Nivel, type Riesgo, type RiesgoPrioridad,
} from "../dominio/riesgos";
import { ErrorTablero } from "./errores";
import type { Acceso } from "./tableros";

const db = () => getSupabaseAdmin();
const ahora = () => new Date().toISOString();
const nombreDe = (me: Pick<AppUser, "displayName" | "email">) => (me.displayName || me.email || "").slice(0, 120);

type FilaRiesgo = Tables<"riesgos">;

function aRiesgo(f: FilaRiesgo): Riesgo {
  return {
    id: f.id, tableroId: f.tablero_id, numero: f.numero, nombre: f.nombre, descripcion: f.descripcion,
    probabilidad: f.probabilidad as Nivel, impacto: f.impacto as Nivel, estrategia: f.estrategia as EstrategiaRiesgo | null,
    plan: f.plan, responsablePersonaId: f.responsable_persona_id, fechaPlan: f.fecha_plan, fechaReal: f.fecha_real,
    estado: f.estado as EstadoRiesgo, creadoNombre: f.creado_nombre, creadoAt: f.creado_at,
    editadoNombre: f.editado_nombre, editadoAt: f.editado_at,
  };
}

/** Lo que el usuario puede hacer aquí; un tablero que no es de proyecto no tiene riesgos (404). */
function permiso(tablero: Tablero, acceso: Acceso) {
  if (!tieneRiesgos(tablero)) throw new ErrorTablero(404, "Este tablero no lleva riesgos");
  const p = permisoRiesgos(acceso.usuario, tablero, acceso.reglas);
  if (!p.ver) throw new ErrorTablero(404, "Tablero no encontrado");
  return p;
}

function exigirEdicion(tablero: Tablero, acceso: Acceso) {
  if (!permiso(tablero, acceso).editar) throw new ErrorTablero(403, "Solo quien edita el tablero puede cambiar los riesgos");
}

function datosValidos(d: Record<string, unknown>) {
  const v = validarRiesgo(d);
  if (!v.ok) throw new ErrorTablero(400, v.error);
  return v.datos;
}

/** El responsable, si viene, tiene que estar en el directorio. */
async function exigirPersona(personaId: string | null) {
  if (!personaId) return;
  const p = unwrap(await db().from("personas").select("id").eq("id", personaId).maybeSingle());
  if (!p) throw new ErrorTablero(400, "Ese responsable ya no está en el directorio");
}

const aFila = (d: ReturnType<typeof datosValidos>) => ({
  nombre: d.nombre, descripcion: d.descripcion, probabilidad: d.probabilidad, impacto: d.impacto, estrategia: d.estrategia,
  plan: d.plan, responsable_persona_id: d.responsablePersonaId, fecha_plan: d.fechaPlan, fecha_real: d.fechaReal, estado: d.estado,
});

export async function listarRiesgos(tablero: Tablero, acceso: Acceso): Promise<{ riesgos: Riesgo[]; puedoEditar: boolean }> {
  const p = permiso(tablero, acceso);
  const filas = unwrap(await db().from("riesgos").select("*").eq("tablero_id", tablero.id).order("numero").limit(1000)) ?? [];
  return { riesgos: ordenarRiesgos(filas.map(aRiesgo)), puedoEditar: p.editar };
}

/** Crea el riesgo con el siguiente correlativo del proyecto. Si otro lo creó al mismo tiempo (mismo número), reintenta. */
export async function crearRiesgo(tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>): Promise<string> {
  exigirEdicion(tablero, acceso);
  const datos = datosValidos(d);
  await exigirPersona(datos.responsablePersonaId);
  for (let intento = 0; intento < 3; intento++) {
    const ultimo = unwrap(await db().from("riesgos").select("numero").eq("tablero_id", tablero.id)
      .order("numero", { ascending: false }).limit(1).maybeSingle());
    try {
      const f = unwrap(await db().from("riesgos").insert({
        ...aFila(datos), tablero_id: tablero.id, numero: (ultimo?.numero ?? 0) + 1, creado_por: me.uid, creado_nombre: nombreDe(me),
      }).select("id").single());
      if (!f) throw new ErrorTablero(500, "No se pudo guardar el riesgo");
      return f.id;
    } catch (e) {
      if (!(e instanceof DbError && e.code === PG.uniqueViolation)) throw e;
    }
  }
  throw new ErrorTablero(409, "No se pudo asignar el correlativo; vuelve a intentarlo");
}

export async function guardarRiesgo(tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>): Promise<void> {
  exigirEdicion(tablero, acceso);
  if (!esUuid(d.riesgoId)) throw new ErrorTablero(400, "Riesgo inválido");
  const datos = datosValidos(d);
  await exigirPersona(datos.responsablePersonaId);
  const f = unwrap(await db().from("riesgos").update({ ...aFila(datos), editado_nombre: nombreDe(me), editado_at: ahora() })
    .eq("id", d.riesgoId).eq("tablero_id", tablero.id).select("id").maybeSingle());
  if (!f) throw new ErrorTablero(404, "El riesgo ya no existe");
}

export async function borrarRiesgo(tablero: Tablero, acceso: Acceso, riesgoId: unknown): Promise<void> {
  exigirEdicion(tablero, acceso);
  if (!esUuid(riesgoId)) throw new ErrorTablero(400, "Riesgo inválido");
  unwrap(await db().from("riesgos").delete().eq("id", riesgoId).eq("tablero_id", tablero.id));
}

/** Los riesgos vencidos (pasó la fecha planificada, no hay fecha real, siguen abiertos) de los que el usuario es responsable o de
 *  los proyectos donde es el PM. `hoy` en AAAA-MM-DD (lo manda el navegador: es su día, en Guatemala). */
export async function alertasRiesgos(u: Pick<UsuarioTableros, "personaId" | "pmDe">, hoy: string): Promise<AlertaRiesgo[]> {
  const pmDe = (u.pmDe ?? []).filter(esUuid);
  const persona = u.personaId && esUuid(u.personaId) ? u.personaId : null;
  const quien = [persona && `responsable_persona_id.eq.${persona}`, pmDe.length && `tablero_id.in.(${pmDe.join(",")})`].filter(Boolean);
  if (!quien.length) return [];
  const filas = unwrap(await db().from("riesgos")
    .select("*, tableros!inner(nombre, codigo, archivado_at)")
    .in("estado", ["Identificado", "En mitigación"])
    .lt("fecha_plan", hoy).is("fecha_real", null).is("tableros.archivado_at", null)
    .or(quien.join(","))
    .order("fecha_plan").limit(200)) ?? [];
  return filas
    .map((f) => ({ f, r: aRiesgo(f) }))
    .filter(({ r }) => mitigacionVencida(r, hoy))
    .map(({ f, r }) => ({
      id: r.id, tableroId: r.tableroId, titulo: `${codigoRiesgo(r.numero)} · ${r.nombre}`,
      proyecto: [f.tableros.codigo, f.tableros.nombre].filter(Boolean).join(" · "),
      fechaPlan: r.fechaPlan!, nivel: nivelCriticidad(criticidad(r)),
      como: [...(persona && r.responsablePersonaId === persona ? ["responsable" as const] : []), ...(pmDe.includes(r.tableroId) ? ["pm" as const] : [])],
    }));
}

/** Los riesgos de los proyectos con esos códigos (PM-2710…), en TODOS sus estados (ordenarRiesgos: abiertos primero, del más
 *  crítico al menos): los «Riesgos principales y mitigación» de una prioridad de Gerencia General. La tabla muestra los abiertos;
 *  el filtro por responsable y la meta de la semana (riesgos cerrados a tiempo) usan también los cerrados (2026-12-30). */
export async function riesgosDeProyectos(codigos: string[]): Promise<RiesgoPrioridad[]> {
  const limpios = [...new Set(codigos.map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z0-9-]{1,20}$/.test(c)))];
  if (!limpios.length) return [];
  const filas = unwrap(await db().from("riesgos")
    .select("*, tableros!inner(codigo, categoria, archivado_at), personas(nombre)")
    .in("tableros.codigo", limpios).eq("tableros.categoria", "proyecto").is("tableros.archivado_at", null)
    .limit(500)) ?? [];
  return ordenarRiesgos(filas.map((f) => ({
    ...aRiesgo(f), proyecto: f.tableros.codigo ?? "", responsable: f.personas?.nombre ?? null,
  }))).map(({ id, numero, nombre, probabilidad, impacto, estrategia, plan, fechaPlan, fechaReal, estado, proyecto, responsable }) => ({
    id, numero, nombre, probabilidad, impacto, estrategia, plan, fechaPlan, fechaReal, estado, proyecto, responsable,
  }));
}
