// SOLO SERVIDOR. Actualizar un tablero a la versión más reciente de su plantilla (opcional): agrega lo que la plantilla tiene y el tablero no,
// y deja los pasos de los entregables que ya existen en el orden de la plantilla, con su Fase si no tenían (2026-12-30).
// Qué cuenta como «lo que falta» y cómo se empareja está en dominio/actualizar-desde-plantilla.ts. Aquí se lee el tablero, se calcula el plan
// y se aplica. Es IDEMPOTENTE: si se corta a la mitad, volver a pulsar el botón agrega lo que faltó.

import { randomUUID } from "node:crypto";
import { enTrozos, getSupabaseAdmin, selectAll, unwrap } from "@/lib/supabase-admin";
import type { Json, TablesInsert } from "@/types/supabase";
import {
  planActualizacion, resumenPlan, type Destino, type EntregableTablero, type PlanActualizacion, type ResumenPlan,
} from "../dominio/actualizar-desde-plantilla";
import { conColumnasPorDefecto } from "../dominio/columnas-heredadas";
import { validarDefinicion, type DefinicionTablero } from "../dominio/definicion";
import { eligioEntregable, esColumnaFase, paqueteDe, type PaqueteEntregable } from "../dominio/pasos-entregable";
import type { Tablero } from "../dominio/tablero";
import { ErrorTablero } from "./errores";
import { configConIds, valoresConIds } from "./materializar";
import { asegurarIdsElementos } from "./ids-elemento";
import { recalcularCpmCalculado } from "./cpm-calculado";

export interface RevisionPlantilla {
  plantilla: { id: string; nombre: string; version: number };
  resumen: ResumenPlan;
}

async function leerPlantilla(tablero: Tablero): Promise<{ plantilla: RevisionPlantilla["plantilla"]; definicion: DefinicionTablero }> {
  if (!tablero.plantillaId) throw new ErrorTablero(409, "Este tablero no se creó desde una plantilla.");
  const p = unwrap(await getSupabaseAdmin().from("plantillas").select("id, nombre, version, definicion").eq("id", tablero.plantillaId).is("archivada_at", null).maybeSingle());
  if (!p) throw new ErrorTablero(404, "La plantilla de la que nació este tablero ya no existe (se archivó).");
  return { plantilla: { id: p.id, nombre: p.nombre, version: p.version }, definicion: conColumnasPorDefecto(validarDefinicion(p.definicion)) };
}

async function calcular(tablero: Tablero) {
  const db = getSupabaseAdmin();
  const { plantilla, definicion } = await leerPlantilla(tablero);
  const [grupos, columnas, elementos, marcas] = await Promise.all([
    db.from("tablero_grupos").select("id, titulo, orden, fase, archivado_at").eq("tablero_id", tablero.id),
    db.from("tablero_columnas").select("id, nivel, titulo, tipo, rol, orden, config, archivada_at").eq("tablero_id", tablero.id),
    selectAll<{ id: string; grupo_id: string | null; parent_id: string | null; nombre: string; orden: number; archivado_at: string | null; valores: Json }>((d, h) => db
      .from("elementos").select("id, grupo_id, parent_id, nombre, orden, archivado_at, valores").eq("tablero_id", tablero.id).order("id").range(d, h)),
    // Cuándo y con qué paquete se marcó cada entregable (op entregable.pasos): de ahí sale la lista de la plantilla con que se comparan sus pasos.
    db.from("tablero_historial").select("elemento_id, despues").eq("tablero_id", tablero.id).eq("campo", "entregable").order("creado_at").order("id"),
  ]);
  const g = unwrap(grupos) ?? [];
  const c = unwrap(columnas) ?? [];
  const { entregables, colFase, opcionesFase } = entregablesDelTablero(g, c, elementos, unwrap(marcas) ?? []);
  // Cuántos elementos (también archivados) usan cada etiqueta de un Status o una Lista: una etiqueta en uso nunca se quita.
  const uso: Record<string, Record<string, number>> = {};
  for (const col of c.filter((x) => (x.tipo === "status" || x.tipo === "dropdown") && !x.archivada_at)) {
    const cuenta: Record<string, number> = {};
    for (const e of elementos) {
      const v = (e.valores as Record<string, unknown> | null)?.[col.id];
      for (const id of Array.isArray(v) ? v : [v]) if (typeof id === "string") cuenta[id] = (cuenta[id] ?? 0) + 1;
    }
    uso[col.id] = cuenta;
  }
  const plan = planActualizacion(definicion, {
    uso,
    grupos: g.map((x) => ({ id: x.id, titulo: x.titulo, fase: x.fase, archivado: !!x.archivado_at })),
    columnas: c.map((x) => ({ id: x.id, nivel: x.nivel === "sub" ? "sub" : "item", titulo: x.titulo, tipo: x.tipo, rol: x.rol, archivada: !!x.archivada_at, config: x.config, orden: x.orden })),
    elementos: elementos.map((x) => ({ id: x.id, grupoId: x.grupo_id, parentId: x.parent_id, nombre: x.nombre, archivado: !!x.archivado_at })),
    entregables, opcionesFase,
  });
  return { plantilla, definicion, plan, filas: { grupos: g, columnas: c, elementos }, colFase };
}

type FilaColumna = { id: string; nivel: string; titulo: string; tipo: string; rol: string | null; config: Json; archivada_at: string | null };
type FilaElemento = { id: string; grupo_id: string | null; parent_id: string | null; nombre: string; orden: number; archivado_at: string | null; valores: Json };

/**
 * Los entregables vigentes del tablero, para dejar sus pasos como en la plantilla: items sin archivar (y fuera de grupos archivados) cuyo Tipo
 * es hoy «Entregable» y que se marcaron con la op entregable.pasos (su paquete sale del último registro; sin registro no se adivina). Con sus pasos
 * vigentes y la Fase de cada uno, y la columna «Fase» de los subelementos con sus opciones (null si el tablero no la tiene).
 */
function entregablesDelTablero(
  grupos: { id: string; archivado_at: string | null }[], columnas: FilaColumna[], elementos: FilaElemento[],
  marcas: { elemento_id: string | null; despues: Json }[],
): { entregables: EntregableTablero[]; colFase: string | null; opcionesFase: string[] | null } {
  const vivas = columnas.filter((x) => !x.archivada_at);
  const colTipo = vivas.find((x) => x.nivel !== "sub" && x.rol === "tipo_elemento");
  const fase = vivas.find(esColumnaFase);
  const opcionesFase = fase ? ((fase.config as { opciones?: { id: unknown }[] } | null)?.opciones ?? []).map((o) => String(o.id)) : null;
  const valor = (e: FilaElemento, columnaId: string) => (e.valores as Record<string, unknown> | null)?.[columnaId];
  const faseDe = (e: FilaElemento): string | null => {
    if (!fase) return null;
    const v = valor(e, fase.id);
    const id = (Array.isArray(v) ? v : [v]).find((x) => typeof x === "string" && x !== "");
    return typeof id === "string" ? id : null;
  };
  const paquete = new Map<string, PaqueteEntregable>(); // el último registro de cada item manda
  for (const m of marcas) {
    if (!m.elemento_id) continue;
    const p = m.despues && typeof m.despues === "object" && !Array.isArray(m.despues) ? paqueteDe(m.despues as { paquete?: unknown; desarrollo?: unknown }) : null;
    if (p) paquete.set(m.elemento_id, p); else paquete.delete(m.elemento_id);
  }
  if (!colTipo || !paquete.size) return { entregables: [], colFase: fase?.id ?? null, opcionesFase };
  const gruposArchivados = new Set(grupos.filter((x) => x.archivado_at).map((x) => x.id));
  const vivos = elementos.filter((x) => !x.archivado_at);
  const entregables = vivos
    .filter((x) => !x.parent_id && !(x.grupo_id && gruposArchivados.has(x.grupo_id)) && paquete.has(x.id) && eligioEntregable(colTipo, valor(x, colTipo.id)))
    .map((x) => ({
      id: x.id, nombre: x.nombre, paquete: paquete.get(x.id)!,
      pasos: vivos.filter((s) => s.parent_id === x.id).map((s) => ({ id: s.id, nombre: s.nombre, orden: s.orden, fase: faseDe(s) })),
    }));
  return { entregables, colFase: fase?.id ?? null, opcionesFase };
}

/** Las etiquetas duplicadas que se fusionaron con otra: los elementos que tenían la repetida pasan a la que queda (el valor guardado es el id). */
async function pasarValoresDeEtiquetas(
  tableroId: string, cambios: PlanActualizacion["etiquetas"], elementos: { id: string; valores: Json }[],
): Promise<void> {
  const conRemapa = cambios.filter((x) => Object.keys(x.remapa).length);
  if (!conRemapa.length) return;
  const db = getSupabaseAdmin();
  for (const e of elementos) {
    const valores = { ...((e.valores as Record<string, unknown> | null) ?? {}) };
    let cambio = false;
    for (const x of conRemapa) {
      const v = valores[x.columnaId];
      if (typeof v === "string" && x.remapa[v]) { valores[x.columnaId] = x.remapa[v]; cambio = true; }
      else if (Array.isArray(v) && v.some((id) => typeof id === "string" && x.remapa[id])) {
        valores[x.columnaId] = [...new Set(v.map((id) => (typeof id === "string" && x.remapa[id]) || id))];
        cambio = true;
      }
    }
    if (cambio) unwrap(await db.from("elementos").update({ valores: valores as Json }).eq("id", e.id).eq("tablero_id", tableroId));
  }
}

/** Qué le falta al tablero respecto a su plantilla, sin cambiar nada. */
export async function revisarActualizacion(tablero: Tablero): Promise<RevisionPlantilla> {
  const { plantilla, plan } = await calcular(tablero);
  return { plantilla, resumen: resumenPlan(plan) };
}

/** Agrega al tablero lo que le falta de su plantilla (y acomoda los pasos de sus entregables). Devuelve lo que se cambió. */
export async function aplicarActualizacion(
  tablero: Tablero, me: { uid: string | null; email?: string },
): Promise<RevisionPlantilla & { plan: PlanActualizacion }> {
  if (!me.uid) throw new ErrorTablero(403, "Para actualizar el tablero hace falta una cuenta de la app");
  const usuario = { id: me.uid, email: me.email ?? "" };
  const db = getSupabaseAdmin();
  const { plantilla, definicion, plan, filas, colFase } = await calcular(tablero);
  const resumen = resumenPlan(plan);
  if (plan.vacio) return { plantilla, resumen, plan };
  const ahora = new Date().toISOString();

  // Grupos nuevos, al final.
  const grupoNuevo = new Map<string, string>(); // clave de plantilla → id nuevo
  if (plan.grupos.length) {
    const orden0 = Math.max(-1, ...filas.grupos.map((x) => x.orden)) + 1;
    for (const g of plan.grupos) grupoNuevo.set(g.clave, randomUUID());
    unwrap(await db.from("tablero_grupos").insert(plan.grupos.map((g, i) => ({
      id: grupoNuevo.get(g.clave)!, tablero_id: tablero.id, titulo: g.titulo, color: g.color, fase: g.fase, orden: orden0 + i,
    }))));
  }
  // Grupos que la plantilla renombró (emparejados por su fase): el tablero los renombra; sus elementos no se tocan.
  for (const r of plan.gruposRenombrados) unwrap(await db.from("tablero_grupos").update({ titulo: r.a }).eq("id", r.grupoId).eq("tablero_id", tablero.id));

  // Columnas: las nuevas al final de su nivel; las fórmulas y espejos apuntan a las columnas del tablero (las que ya estaban o las nuevas).
  const columnaId = new Map<string, string>(plan.columnaExistente);
  for (const c of plan.columnas) columnaId.set(c.clave, randomUUID());
  if (plan.columnas.length) {
    const orden = { item: Math.max(-1, ...filas.columnas.filter((x) => x.nivel !== "sub").map((x) => x.orden)) + 1, sub: Math.max(-1, ...filas.columnas.filter((x) => x.nivel === "sub").map((x) => x.orden)) + 1 };
    unwrap(await db.from("tablero_columnas").insert(plan.columnas.map((c) => ({
      id: columnaId.get(c.clave)!, tablero_id: tablero.id, nivel: c.nivel, titulo: c.titulo, tipo: c.tipo, rol: c.rol,
      config: configConIds(c.tipo, c.config, columnaId) as Json, orden: orden[c.nivel]++, oculta: c.oculta, ancho: c.ancho,
    }))));
  }
  for (const r of plan.roles) unwrap(await db.from("tablero_columnas").update({ rol: r.rol }).eq("id", r.columnaId));
  // Columnas que la plantilla renombró: el tablero las renombra (sus valores no se tocan).
  for (const r of plan.renombradas) unwrap(await db.from("tablero_columnas").update({ titulo: r.a }).eq("id", r.columnaId));
  // Etiquetas nuevas de los Status y las Listas que ya existían (la config completa: las de siempre + las nuevas) y el orden de la plantilla.
  // Una columna «Alertas» (tableros de antes del 2026-12-10; ya no se agrega) se queda al final de su nivel: las columnas nuevas entran antes que ella.
  for (const nivel of ["item", "sub"] as const) {
    const alertas = filas.columnas.filter((x) => x.tipo === "alertas" && (x.nivel === "sub" ? "sub" : "item") === nivel && !x.archivada_at);
    const nuevas = plan.columnas.some((c) => c.nivel === nivel);
    if (!alertas.length || !nuevas) continue;
    const ultimo = Math.max(...filas.columnas.filter((x) => (x.nivel === "sub" ? "sub" : "item") === nivel).map((x) => x.orden)) + plan.columnas.filter((c) => c.nivel === nivel).length;
    for (const [i, a] of alertas.entries()) unwrap(await db.from("tablero_columnas").update({ orden: ultimo + 1 + i }).eq("id", a.id));
  }
  for (const x of plan.etiquetas) unwrap(await db.from("tablero_columnas").update({ config: x.config as Json }).eq("id", x.columnaId));
  await pasarValoresDeEtiquetas(tablero.id, plan.etiquetas, filas.elementos);
  for (const o of plan.orden) unwrap(await db.from("tablero_columnas").update({ orden: o.orden }).eq("id", o.columnaId));

  // Elementos: items primero (los subelementos cuelgan de ellos), al final de su grupo o de su item.
  if (plan.elementos.length) {
    const columnasPorClave = new Map(definicion.columnas.map((c) => [c.clave, c]));
    const elementoNuevo = new Map(plan.elementos.map((e) => [e.def.clave, randomUUID()]));
    const siguiente = new Map<string, number>(); // grupo o item → siguiente orden
    for (const x of filas.elementos) {
      const k = x.parent_id ?? `g:${x.grupo_id}`;
      siguiente.set(k, Math.max(siguiente.get(k) ?? 0, x.orden + 1));
    }
    const idDe = (d: Destino | null, nuevos: Map<string, string>): string | null => (!d ? null : "id" in d ? d.id : nuevos.get(d.clave) ?? null);
    const filasNuevas: TablesInsert<"elementos">[] = plan.elementos.map((e) => {
      const grupoId = idDe(e.grupo, grupoNuevo);
      const padreId = idDe(e.padre, elementoNuevo);
      const k = padreId ?? `g:${grupoId}`;
      const orden = siguiente.get(k) ?? 0;
      siguiente.set(k, orden + 1);
      return {
        id: elementoNuevo.get(e.def.clave)!, tablero_id: tablero.id, grupo_id: padreId ? null : grupoId, parent_id: padreId,
        nombre: e.def.nombre, orden, valores: valoresConIds(e.def.valores, padreId ? "sub" : "item", columnasPorClave, columnaId) as Json,
        creado_por: me.uid, creado_at: ahora, actualizado_at: ahora, responsable_rol: e.def.responsableRol ?? null,
      };
    });
    for (const lote of enTrozos(filasNuevas.filter((f) => !f.parent_id), 500)) unwrap(await db.from("elementos").insert(lote));
    for (const lote of enTrozos(filasNuevas.filter((f) => f.parent_id), 500)) unwrap(await db.from("elementos").insert(lote));
  }

  // Pasos de los entregables que ya existían: el orden de la plantilla y la Fase donde no tenían (dominio: planPasos). La Fase va por
  // tablero_cambiar_valor: cambia solo esa clave de `valores` y queda en el historial de cada paso, con quien actualizó.
  await Promise.all(plan.pasos.flatMap((x) => [
    ...x.orden.map(async (o) => unwrap(await db.from("elementos").update({ orden: o.orden }).eq("id", o.id).eq("tablero_id", tablero.id))),
    ...(colFase ? x.fase.map(async (f) => unwrap(await db.rpc("tablero_cambiar_valor", {
      p_elemento: f.id, p_columna: colFase, p_valor: [f.fase], p_usuario: usuario.id, p_email: usuario.email,
    }))) : []),
  ]));

  unwrap(await db.rpc("tablero_recalcular_responsables", { p_tablero: tablero.id }));
  // Lo que la plantilla agregó recibe su «ID» (PM-024-0XX), y si el proyecto aún no tenía esa columna, se crea.
  await asegurarIdsElementos(tablero.id);
  // Subelementos nuevos con CPM cambian el CPM calculado de su elemento (datos/cpm-calculado.ts).
  await recalcularCpmCalculado(tablero.id, { uid: usuario.id, email: usuario.email });
  unwrap(await db.from("tableros").update({ actualizado_at: ahora }).eq("id", tablero.id));
  return { plantilla, resumen, plan };
}
