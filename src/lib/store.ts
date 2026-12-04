// src/lib/store.ts
// SOLO SERVIDOR. Datos propios de la app en Supabase. Conservan los nombres y
// firmas de cuando estaban en Firestore, así que los Route Handlers no dependen de la base.
// La traducción fila → tipo vive en storeRows.ts (puro, con tests).

import type {
  AtrasoDetalle, AtrasoReparto, AttributionKind, BoardAlcance, ClaseEntry, DelayAttribution,
  DelayResponsible, MetaCliente, MetasImplementacionDoc, MetodologiaCalif, ObjetivoMes, OnHoldDoc,
  ProjItemBaseline, ReqBaseline, WeeklySnapshotDoc,
} from "@/types";
import type { Json, TablesInsert } from "@/types/supabase";
import type { OnHoldTipo } from "@/lib/onHold";
import type { CopiaVpa, VpaCalifs } from "@/lib/vpa";
import { enTrozos, getSupabaseAdmin, selectAll, unwrap } from "@/lib/supabase-admin";
import {
  atrasoDetallesDe, attributionsDe, boardAlcancesDe, clasesDe, metasImplementacionDe, metodologiaDe,
  onHoldDe, projItemBaselinesDe, reqBaselinesDe, reunionDiaDe, reunionItemDe, vpaDe, weeklySnapshotDe,
} from "@/lib/storeRows";
import {
  normalizarPlanAtasco, validarDatos, type InformeReunion, type PlanesAtasco, type ReunionDia, type ReunionItem, type TipoItem,
} from "@/lib/reunionDiaria";

const db = getSupabaseAdmin;
const ahora = () => new Date().toISOString();

// ── Baselines de costo (EV / CPI) ─────────────────────────────────────────

export async function getReqBaselines(): Promise<Record<string, ReqBaseline>> {
  const rows = await selectAll((a, b) => db().from("req_baselines").select("*").order("req_id").range(a, b));
  return reqBaselinesDe(rows);
}

export async function saveReqBaseline(reqId: string, data: Omit<ReqBaseline, "savedAt">): Promise<void> {
  unwrap(await db().from("req_baselines").upsert({ req_id: reqId, cost_rh: data.costRH, cost_sft: data.costSft, saved_at: ahora() }));
}

export async function getProjItemBaselines(): Promise<Record<string, ProjItemBaseline>> {
  const rows = await selectAll((a, b) => db().from("proj_item_baselines").select("*").order("item_id").range(a, b));
  return projItemBaselinesDe(rows);
}

export async function saveProjItemBaseline(itemId: string, data: Omit<ProjItemBaseline, "savedAt">): Promise<void> {
  unwrap(await db().from("proj_item_baselines").upsert({ item_id: itemId, board_id: data.boardId, cost: data.cost, saved_at: ahora() }));
}

/** Baselines de un CONJUNTO de items puntual (refresh de un solo board de Proyectos). */
export async function getProjItemBaselinesFor(itemIds: string[]): Promise<Record<string, ProjItemBaseline>> {
  if (itemIds.length === 0) return {};
  const trozos = await Promise.all(
    enTrozos([...new Set(itemIds)], 150).map(async (ids) =>
      unwrap(await db().from("proj_item_baselines").select("*").in("item_id", ids)) ?? []),
  );
  return projItemBaselinesDe(trozos.flat());
}

// ── Atribuciones de responsable (delay / reproceso, de PM y de CKU) ─────────

export async function getAttributions(kind: AttributionKind): Promise<Record<string, DelayAttribution>> {
  const rows = await selectAll((a, b) =>
    db().from("responsible_attributions").select("*").eq("kind", kind).order("item_id").range(a, b));
  return attributionsDe(rows);
}

export async function saveAttribution(kind: AttributionKind, itemId: string, responsible: DelayResponsible, by: string): Promise<void> {
  unwrap(await db().from("responsible_attributions").upsert({ kind, item_id: itemId, responsible, updated_by: by, updated_at: ahora() }));
}

export async function deleteAttribution(kind: AttributionKind, itemId: string): Promise<void> {
  unwrap(await db().from("responsible_attributions").delete().eq("kind", kind).eq("item_id", itemId));
}

// ── Metodología VALOR ─────────────────────────────────────────────────────

export async function getMetodologiaCalifs(): Promise<Record<string, MetodologiaCalif>> {
  const rows = await selectAll((a, b) => db().from("metodologia_califs").select("*").order("key").range(a, b));
  return metodologiaDe(rows);
}

export async function saveMetodologiaCalif(phaseKey: string, score: number, by: string, comentario: string = ""): Promise<void> {
  unwrap(await db().from("metodologia_califs").upsert({ key: phaseKey, score, comentario, updated_by: by, updated_at: ahora() }));
}

export async function deleteMetodologiaCalif(phaseKey: string): Promise<void> {
  unwrap(await db().from("metodologia_califs").delete().eq("key", phaseKey));
}

// ── Calificación mensual del VPA ──────────────────────────────────────────
// Una fila por (mes, indicador): calificar un indicador no pisa a otro.

export async function getVpaCalifs(): Promise<VpaCalifs> {
  const rows = await selectAll((a, b) =>
    db().from("vpa_califs").select("*").order("mes").order("indicador").range(a, b));
  return vpaDe(rows);
}

/** Pone la nota de un indicador en un mes; `null` la quita. */
export async function saveVpaNota(mes: string, indicador: string, nota: number | null, by: string): Promise<void> {
  if (nota == null) {
    unwrap(await db().from("vpa_califs").delete().eq("mes", mes).eq("indicador", indicador));
    return;
  }
  unwrap(await db().from("vpa_califs").upsert({ mes, indicador, nota, updated_by: by, updated_at: ahora() }));
}

/** Llena meses con la copia de las notas de otro (ver copiasPendientesVpa). Nunca pisa: si ese indicador ya
 *  tiene nota en ese mes (dos pantallas abriendo a la vez, o el Admin calificó en medio), se queda la suya.
 *  `updated_by` = «copia de YYYY-MM», para distinguirla de una nota puesta a mano. */
export async function copiarVpaNotas(copias: CopiaVpa[]): Promise<void> {
  const filas = copias.flatMap((c) => Object.entries(c.notas).map(([indicador, nota]) => ({
    mes: c.mes, indicador, nota, updated_by: `copia de ${c.desde}`, updated_at: ahora(),
  })));
  if (filas.length === 0) return;
  unwrap(await db().from("vpa_califs").upsert(filas, { onConflict: "mes,indicador", ignoreDuplicates: true }));
}

// ── Metas de Implementación ───────────────────────────────────────────────

export async function getMetasImplementacion(): Promise<MetasImplementacionDoc> {
  const [metas, objetivos] = await Promise.all([
    selectAll((a, b) => db().from("implementacion_metas_cliente").select("*").order("cliente").range(a, b)),
    selectAll((a, b) => db().from("implementacion_objetivos").select("*").order("mes").range(a, b)),
  ]);
  return metasImplementacionDe(metas, objetivos);
}

/** Reemplaza todas las metas y objetivos de una vez (función guardar_metas_implementacion). */
export async function saveMetasImplementacion(
  metas: MetaCliente[], objetivos: ObjetivoMes[], by: string,
): Promise<MetasImplementacionDoc> {
  unwrap(await db().rpc("guardar_metas_implementacion", {
    p_metas: metas.map((m) => ({ cliente: m.cliente, vol: m.vol, cm1: m.cm1, desde: m.desde ?? null })),
    p_objetivos: objetivos.map((o) => ({ mes: o.mes, objetivo: o.objetivo })),
    p_by: by,
  }));
  return { metas, objetivos, by, at: ahora() };
}

// ── On Hold ───────────────────────────────────────────────────────────────

export async function getOnHold(): Promise<OnHoldDoc> {
  const rows = await selectAll((a, b) => db().from("on_hold").select("*").order("tipo").order("id").range(a, b));
  return onHoldDe(rows);
}

export async function setOnHold(tipo: OnHoldTipo, id: string, activo: boolean, by: string, motivo = ""): Promise<void> {
  if (!activo) {
    unwrap(await db().from("on_hold").delete().eq("tipo", tipo).eq("id", id));
    return;
  }
  unwrap(await db().from("on_hold").upsert({ tipo, id, motivo, created_by: by, created_at: ahora() }));
}

/** Cambia el motivo de algo que YA está en On Hold (quién y cuándo lo pausó se quedan).
 *  Devuelve false si ya no está en On Hold: el UPDATE no encuentra la fila. */
export async function setMotivoOnHold(tipo: OnHoldTipo, id: string, motivo: string): Promise<boolean> {
  const rows = unwrap(await db().from("on_hold").update({ motivo }).eq("tipo", tipo).eq("id", id).select("id"));
  return (rows?.length ?? 0) > 0;
}

// ── Detalle de atraso (tabla Atrasos del Resumen Ejecutivo) ───────────────

export async function getAtrasoDetalles(): Promise<Record<string, AtrasoDetalle>> {
  const rows = await selectAll((a, b) => db().from("atraso_detalles").select("*").order("item_id").range(a, b));
  return atrasoDetallesDe(rows);
}

export async function saveAtrasoDetalle(itemId: string, reparto: AtrasoReparto[], motivo: string, by: string): Promise<void> {
  // Reemplaza la fila completa → un `responsable` legacy desaparece al editar (igual que antes).
  unwrap(await db().from("atraso_detalles").upsert({
    item_id: itemId,
    reparto: reparto as unknown as Json,
    responsable_legacy: null,
    motivo,
    updated_by: by,
    updated_at: ahora(),
  }));
}

export async function deleteAtrasoDetalle(itemId: string): Promise<void> {
  unwrap(await db().from("atraso_detalles").delete().eq("item_id", itemId));
}

// ── Alcance de un proyecto (Status Card) ──────────────────────────────────

export async function getBoardAlcances(): Promise<Record<string, BoardAlcance>> {
  const rows = await selectAll((a, b) => db().from("board_alcance").select("*").order("board_id").range(a, b));
  return boardAlcancesDe(rows);
}

export async function saveBoardAlcance(boardId: string, alcance: string, by: string): Promise<void> {
  unwrap(await db().from("board_alcance").upsert({ board_id: boardId, alcance, updated_by: by, updated_at: ahora() }));
}

export async function deleteBoardAlcance(boardId: string): Promise<void> {
  unwrap(await db().from("board_alcance").delete().eq("board_id", boardId));
}

// ── Clase A/B/C de Proyectos y PML ────────────────────────────────────────

export async function getClases(): Promise<Record<string, ClaseEntry>> {
  const rows = await selectAll((a, b) => db().from("clasificacion").select("*").order("id").range(a, b));
  return clasesDe(rows);
}

export async function saveClase(id: string, clase: ClaseEntry["clase"], by: string): Promise<void> {
  unwrap(await db().from("clasificacion").upsert({ id, clase, updated_by: by, updated_at: ahora() }));
}

// ── Histórico semanal del portafolio ──────────────────────────────────────
// PK = lunes de la semana: volver a guardar la misma semana la sobreescribe (idempotente).

export async function saveWeeklySnapshot(weekOf: string, metrics: Omit<WeeklySnapshotDoc, "weekOf" | "createdAt">): Promise<void> {
  unwrap(await db().from("weekly_snapshots").upsert({
    week_of: weekOf,
    evm: metrics.evm,
    beneficio_confirmado: metrics.beneficioConfirmado,
    calidad: metrics.calidad,
    cumplimiento: metrics.cumplimiento,
    nps: metrics.nps,
    created_at: ahora(),
  }));
}

export async function listWeeklySnapshots(): Promise<WeeklySnapshotDoc[]> {
  const rows = await selectAll((a, b) => db().from("weekly_snapshots").select("*").order("week_of", { ascending: true }).range(a, b));
  return rows.map(weeklySnapshotDe);
}

// ── Fechas de restauración de Pre-producción ──────────────────────────────

export async function getPreprodRestoreDates(): Promise<string[]> {
  const rows = await selectAll((a, b) => db().from("preprod_restore_dates").select("fecha").order("fecha").range(a, b));
  return rows.map((r) => r.fecha);
}

/** Reemplaza la lista completa (función guardar_fechas_preprod). Devuelve la lista sin
 *  duplicados y ordenada, como antes. */
export async function savePreprodRestoreDates(dates: string[], by: string): Promise<string[]> {
  const sorted = [...new Set(dates)].sort();
  unwrap(await db().rpc("guardar_fechas_preprod", { p_fechas: sorted, p_by: by }));
  return sorted;
}

// ── Suplentes de Buenas noticias (portada) ────────────────────────────────
// Una fila por semana (lunes YYYY-MM-DD) → nombre del suplente. Sin fila = da las buenas
// noticias quien toca por la rotación (ver lib/buenasNoticias.ts).

export async function getBuenasNoticiasSuplentes(): Promise<Record<string, string>> {
  const rows = await selectAll((a, b) =>
    db().from("buenas_noticias_suplentes").select("semana, nombre").order("semana").range(a, b));
  return Object.fromEntries(rows.map((r) => [r.semana, r.nombre]));
}

/** Pone (o quita, con nombre null) el suplente de una semana y devuelve el mapa completo. */
export async function setBuenasNoticiasSuplente(semana: string, nombre: string | null, by: string): Promise<Record<string, string>> {
  if (nombre) {
    unwrap(await db().from("buenas_noticias_suplentes").upsert({ semana, nombre, updated_by: by, updated_at: ahora() }));
  } else {
    unwrap(await db().from("buenas_noticias_suplentes").delete().eq("semana", semana));
  }
  // Se podan las semanas de hace más de ~2 meses, para que la tabla no crezca sin fin.
  const corte = new Date(); corte.setDate(corte.getDate() - 60);
  const limite = `${corte.getFullYear()}-${String(corte.getMonth() + 1).padStart(2, "0")}-${String(corte.getDate()).padStart(2, "0")}`;
  unwrap(await db().from("buenas_noticias_suplentes").delete().lt("semana", limite));
  return getBuenasNoticiasSuplentes();
}

// ── Reunión Diaria (/reunion-diaria) ──────────────────────────────────────
// reunion_diaria: una fila por día (backup de quien informa, buenas noticias y la foto del informe al cerrar).
// reunion_items: Prioridades y Atascos manuales, que siguen vivos de un día al otro.

export async function getReunionDia(fecha: string): Promise<ReunionDia | null> {
  const r = unwrap(await db().from("reunion_diaria").select("*").eq("fecha", fecha).maybeSingle());
  return r ? reunionDiaDe(r) : null;
}

/** Días con reunión cerrada (historial), del más reciente al más viejo. */
export async function getReunionesCerradas(limite = 180): Promise<{ fecha: string; cerradaAt: string | null; cerradaPor: string | null }[]> {
  const rows = unwrap(await db().from("reunion_diaria").select("fecha, cerrada_at, cerrada_por")
    .not("cerrada_at", "is", null).order("fecha", { ascending: false }).limit(limite)) ?? [];
  return rows.map((r) => ({ fecha: r.fecha, cerradaAt: r.cerrada_at, cerradaPor: r.cerrada_por }));
}

/** Los backups de «Quien lo informa» entre dos fechas («YYYY-MM-DD», incluidas): { fecha: nombre }. Un día sin
 *  backup (informa vacío) no sale: ese día informa quien tiene la semana (rotación de Buenas noticias). */
export async function getReunionBackups(desde: string, hasta: string): Promise<Record<string, string>> {
  const rows = unwrap(await db().from("reunion_diaria").select("fecha, informa")
    .gte("fecha", desde).lte("fecha", hasta).not("informa", "is", null).neq("informa", "")) ?? [];
  return Object.fromEntries(rows.map((r) => [r.fecha, r.informa ?? ""]));
}

/** Guarda el backup de quien informa ("" = lo quita) y/o las buenas noticias del día (solo los campos que vienen). */
export async function guardarReunionDia(fecha: string, cambios: { informa?: string; buenasNoticias?: string }, by: string): Promise<ReunionDia> {
  const write: TablesInsert<"reunion_diaria"> = { fecha, updated_by: by, updated_at: ahora() };
  if (cambios.informa !== undefined) write.informa = cambios.informa;
  if (cambios.buenasNoticias !== undefined) write.buenas_noticias = cambios.buenasNoticias;
  const r = unwrap(await db().from("reunion_diaria").upsert(write).select("*").single());
  return reunionDiaDe(r!);
}

/** Cierra la reunión del día: guarda la foto del informe (si ya estaba cerrada, la reemplaza). La columna
 *  informa (el backup del día) no se toca: quién informó queda en la foto. */
export async function cerrarReunionDia(fecha: string, informe: InformeReunion, by: string): Promise<ReunionDia> {
  const t = ahora();
  const r = unwrap(await db().from("reunion_diaria").upsert({
    fecha, buenas_noticias: informe.buenasNoticias, snapshot: informe as unknown as Json,
    cerrada_at: t, cerrada_por: by, updated_by: by, updated_at: t,
  }).select("*").single());
  return reunionDiaDe(r!);
}

/** Las filas vivas más las completadas desde `desdeIso` (el historial de completados reciente; los días
 *  anteriores a su cierre todavía las muestran). */
export async function getReunionItems(desdeIso: string): Promise<ReunionItem[]> {
  const rows = await selectAll((a, b) => db().from("reunion_items").select("*")
    .or(`cerrado_at.is.null,cerrado_at.gte."${desdeIso}"`).order("orden").order("creado_at").range(a, b));
  return rows.map(reunionItemDe).filter((x): x is ReunionItem => x !== null);
}

async function getReunionItemRow(id: string) {
  const r = unwrap(await db().from("reunion_items").select("*").eq("id", id).maybeSingle());
  if (!r) throw new Error("reunion-diaria-item-no-encontrado");
  return r;
}

/** Agrega una fila al final de su tabla. `datos` ya viene validado (validarDatos). */
export async function crearReunionItem(tipo: TipoItem, datos: unknown, by: string): Promise<ReunionItem> {
  const ult = unwrap(await db().from("reunion_items").select("orden").eq("tipo", tipo)
    .order("orden", { ascending: false }).limit(1).maybeSingle());
  const r = unwrap(await db().from("reunion_items").insert({
    tipo, datos: datos as Json, orden: (ult?.orden ?? 0) + 1, creado_por: by, updated_by: by,
  }).select("*").single());
  return reunionItemDe(r!)!;
}

/** Reemplaza los datos de una fila (se validan según su tipo). */
export async function editarReunionItem(id: string, raw: unknown, by: string): Promise<ReunionItem> {
  const actual = await getReunionItemRow(id);
  const datos = validarDatos(actual.tipo as TipoItem, raw);
  const r = unwrap(await db().from("reunion_items").update({ datos: datos as unknown as Json, updated_by: by, updated_at: ahora() })
    .eq("id", id).select("*").single());
  return reunionItemDe(r!)!;
}

/** Marca una fila como completada (sale de la lista desde hoy y queda en el historial con quién y cuándo)
 *  o la reabre (vuelve a la lista). */
export async function completarReunionItem(id: string, completado: boolean, by: string): Promise<void> {
  await getReunionItemRow(id);
  const t = ahora();
  unwrap(await db().from("reunion_items").update({
    cerrado_at: completado ? t : null, cerrado_por: completado ? by : null, updated_by: by, updated_at: t,
  }).eq("id", id));
}

/** Borra una fila del todo (no queda en el historial). Las fotos de reuniones ya cerradas no cambian. */
export async function eliminarReunionItem(id: string): Promise<void> {
  await getReunionItemRow(id);
  unwrap(await db().from("reunion_items").delete().eq("id", id));
}

/** Planes de Acción escritos para los atascos automáticos: { boardId: plan } (los vacíos no se devuelven). */
export async function getPlanesAtasco(): Promise<PlanesAtasco> {
  const rows = unwrap(await db().from("reunion_planes_atasco").select("board_id, plan").neq("plan", "")) ?? [];
  return Object.fromEntries(rows.map((r) => [r.board_id, r.plan]));
}

/** Escribe (o reescribe) el Plan de Acción del atasco automático de un proyecto. "" = vuelve a la acción que sugiere la app
 *  (la fila queda, vacía, con quién y cuándo la vació). */
export async function guardarPlanAtasco(boardId: string, plan: unknown, by: string): Promise<string> {
  const texto = normalizarPlanAtasco(plan);
  unwrap(await db().from("reunion_planes_atasco").upsert({ board_id: boardId, plan: texto, updated_by: by, updated_at: ahora() }));
  return texto;
}

/** Sube (-1) o baja (+1) una fila viva dentro de su tabla; renumera el orden de esa tabla 1..n. */
export async function moverReunionItem(id: string, direccion: -1 | 1, by: string): Promise<void> {
  const actual = await getReunionItemRow(id);
  const vivos = unwrap(await db().from("reunion_items").select("id, orden").eq("tipo", actual.tipo).is("cerrado_at", null)
    .order("orden").order("creado_at")) ?? [];
  const i = vivos.findIndex((v) => v.id === id);
  const j = i + direccion;
  if (i < 0 || j < 0 || j >= vivos.length) return;
  [vivos[i], vivos[j]] = [vivos[j], vivos[i]];
  await Promise.all(vivos.map((v, k) => (v.orden === k + 1 ? null
    : db().from("reunion_items").update({ orden: k + 1, updated_by: by, updated_at: ahora() }).eq("id", v.id).then(unwrap))));
}
