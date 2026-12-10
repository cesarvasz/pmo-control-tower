// SOLO SERVIDOR. PMIS · presupuesto y costo real de un proyecto (tablero). Las reglas y las cuentas están en dominio/presupuesto.ts.
// Lo ve y edita quien tenga `presupuesto_administrar`; aprobar y validar costos pide `presupuesto_aprobar` (ver dominio/acciones.ts).

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import type { Tables } from "@/types/supabase";
import type { AppUser } from "@/lib/permissions";
import { hoyLocal } from "../dominio/formulas";
import {
  costoRhDeTablero, ErrorPresupuesto, resumenPresupuesto, validarCostoReal, validarPartidas,
  type CategoriaCosto, type CostoReal, type EstadoCosto, type FasePresupuesto, type PanelPresupuesto, type Partida, type Presupuesto,
} from "../dominio/presupuesto";
import { ErrorTablero } from "./errores";
import { leerTablero, listarPersonasCorto } from "./tableros";

/** Los errores de validación del dominio salen como 400 con su mensaje. */
function traducir<T>(f: () => T): T {
  try { return f(); } catch (e) { if (e instanceof ErrorPresupuesto) throw new ErrorTablero(400, e.message); throw e; }
}

async function categorias(): Promise<CategoriaCosto[]> {
  const filas = unwrap(await getSupabaseAdmin().from("categorias_costo").select("*").order("orden")) ?? [];
  return filas.map((c) => ({ clave: c.clave, etiqueta: c.etiqueta, esRh: c.es_rh, orden: c.orden }));
}

function aPresupuesto(p: Tables<"presupuestos">, partidas: Tables<"presupuesto_partidas">[]): Presupuesto {
  return {
    id: p.id, version: p.version, estado: p.estado as Presupuesto["estado"], montoTotal: Number(p.monto_total), nota: p.nota,
    partidas: partidas.filter((x) => x.presupuesto_id === p.id).map((x): Partida => ({
      categoria: x.categoria, fase: x.fase as FasePresupuesto | null, horas: x.horas === null ? null : Number(x.horas), monto: Number(x.monto),
    })),
    creadoPor: p.creado_por, creadoAt: p.creado_at, aprobadoPor: p.aprobado_por, aprobadoAt: p.aprobado_at,
  };
}

const aCosto = (c: Tables<"costos_reales">): CostoReal => ({
  id: c.id, categoria: c.categoria, fecha: c.fecha, monto: Number(c.monto), proveedor: c.proveedor, documento: c.documento, nota: c.nota,
  estado: c.estado as EstadoCosto, registradoPor: c.registrado_por, validadoPor: c.validado_por, elementoId: c.elemento_id,
});

/** El costo de RH de TODO el tablero (sin "solo lo mío": el presupuesto es del proyecto), con el costo por hora del directorio. */
async function costoRh(me: AppUser, tableroId: string) {
  const completo = await leerTablero(tableroId, { usuario: { rolId: me.roleId, esAdmin: true, personaId: null }, reglas: [] });
  if (!completo) throw new ErrorTablero(404, "Tablero no encontrado");
  const personas = await listarPersonasCorto();
  return costoRhDeTablero(completo, { personas: new Map(personas.map((p) => [p.id, p])) });
}

/** Todo lo del panel «Presupuesto»: categorías, versión vigente, borrador, costos directos y las cuentas. */
export async function leerPanelPresupuesto(me: AppUser, tableroId: string): Promise<PanelPresupuesto> {
  const db = getSupabaseAdmin();
  const [cats, presupuestos, costos, rh] = await Promise.all([
    categorias(),
    db.from("presupuestos").select("*").eq("tablero_id", tableroId).order("version", { ascending: false }).then((r) => unwrap(r) ?? []),
    db.from("costos_reales").select("*").eq("tablero_id", tableroId).order("fecha", { ascending: false }).then((r) => unwrap(r) ?? []),
    costoRh(me, tableroId),
  ]);
  const ids = presupuestos.map((p) => p.id);
  const partidas = ids.length ? unwrap(await db.from("presupuesto_partidas").select("*").in("presupuesto_id", ids)) ?? [] : [];
  const todos = presupuestos.map((p) => aPresupuesto(p, partidas));
  const vigente = todos.find((p) => p.estado === "aprobado") ?? null;
  const borrador = todos.find((p) => p.estado === "borrador") ?? null;
  const directos = costos.map(aCosto);
  return {
    categorias: cats, vigente, borrador, costos: directos, rhPorFase: rh.porFase,
    versiones: todos.map((p) => ({ id: p.id, version: p.version, estado: p.estado, montoTotal: p.montoTotal })),
    resumen: resumenPresupuesto(vigente?.montoTotal ?? null, rh.terminado, directos, rh.total),
  };
}

/** Guarda (o crea) el borrador del presupuesto con esas partidas. */
export async function guardarBorrador(tableroId: string, partidasRaw: unknown, notaRaw: unknown, me: AppUser): Promise<void> {
  const cats = await categorias();
  const validas = traducir(() => validarPartidas(partidasRaw, cats));
  const nota = typeof notaRaw === "string" && notaRaw.trim() ? notaRaw.trim().slice(0, 500) : null;
  const r = await getSupabaseAdmin().rpc("pmis_guardar_presupuesto", { p_tablero: tableroId, p_partidas: validas.map((p) => ({ ...p })), p_nota: nota as string, p_autor: me.email });
  unwrap(r);
}

/** Aprueba un borrador del tablero (el vigente anterior pasa a «reemplazado»). */
export async function aprobarBorrador(tableroId: string, presupuestoId: unknown, me: AppUser): Promise<void> {
  if (typeof presupuestoId !== "string") throw new ErrorTablero(400, "Presupuesto inválido");
  const db = getSupabaseAdmin();
  const p = unwrap(await db.from("presupuestos").select("id, tablero_id, monto_total").eq("id", presupuestoId).maybeSingle());
  if (!p || p.tablero_id !== tableroId) throw new ErrorTablero(404, "Presupuesto no encontrado");
  if (Number(p.monto_total) <= 0) throw new ErrorTablero(400, "El presupuesto no tiene monto");
  unwrap(await db.rpc("pmis_aprobar_presupuesto", { p_id: presupuestoId, p_autor: me.email }));
}

/** Registra un costo directo (queda «registrado» hasta que el PMO lo valide). */
export async function registrarCosto(tableroId: string, raw: unknown, me: AppUser): Promise<void> {
  const cats = await categorias();
  const c = traducir(() => validarCostoReal(raw, cats, hoyLocal()));
  const db = getSupabaseAdmin();
  if (c.elementoId) {
    const e = unwrap(await db.from("elementos").select("tablero_id").eq("id", c.elementoId).maybeSingle());
    if (!e || e.tablero_id !== tableroId) throw new ErrorTablero(400, "Ese elemento no es de este tablero");
  }
  unwrap(await db.from("costos_reales").insert({
    tablero_id: tableroId, elemento_id: c.elementoId, categoria: c.categoria, fecha: c.fecha, monto: c.monto,
    proveedor: c.proveedor, documento: c.documento, nota: c.nota, registrado_por: me.email,
  }));
}

/** El PMO valida o rechaza un costo registrado (no se borra: un rechazado queda a la vista). */
export async function decidirCosto(tableroId: string, costoId: unknown, estado: "validado" | "rechazado", me: AppUser): Promise<void> {
  if (typeof costoId !== "string") throw new ErrorTablero(400, "Costo inválido");
  const db = getSupabaseAdmin();
  const c = unwrap(await db.from("costos_reales").select("id, tablero_id").eq("id", costoId).maybeSingle());
  if (!c || c.tablero_id !== tableroId) throw new ErrorTablero(404, "Costo no encontrado");
  unwrap(await db.from("costos_reales").update({ estado, validado_por: me.email, validado_at: new Date().toISOString() }).eq("id", costoId));
}
