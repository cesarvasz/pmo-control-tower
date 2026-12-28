// SOLO SERVIDOR. New Limit Date con aprobación del Sponsor (pedido 2026-12-11). Reglas: dominio/nueva-fecha.ts.
//  · crearSolicitud      el PM la pide (op nueva_fecha.solicitar): queda pendiente, cancela la que hubiera, y se le manda por Google Chat a
//                        cada aprobador (Sponsors del proyecto; sin Sponsor, los Admins). Devuelve a quién le llegó.
//  · resolverSolicitud   aprobar (escribe la fecha en la celda, con historial a nombre de quien aprobó) o rechazar (con motivo). Desde el
//                        botón de Chat, la página /aprobaciones o el popup de la celda. Las tarjetas de Chat se cambian y el PM recibe aviso.
//  · cancelarSolicitud   quien puede editar la celda la retira.
//  · recordarPendientes  el cron diario: recordatorio por Chat de lo que sigue pendiente.
//  · entregarPendientesA cuando un aprobador le escribe al bot por primera vez, le llega lo que tenía pendiente.

import { after } from "next/server";
import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { BOOTSTRAP_ADMIN_ROLE_ID } from "@/lib/registry";
import type { Json, Tables } from "@/types/supabase";
import {
  aprobadoresDe, busquedaDeSponsor, esRolAtraso, leerComentario, leerMotivoRechazo, MENSAJE_MOTIVO_RECHAZO, nombresDe, pideDetalle, puedeResolver, sponsorIdsDeIniciativa, TEXTO_ESTADO,
  textoResponsableAtraso, tienePersona,
  SIN_NOMBRES_ROL, type Aprobador, type DatosSolicitud, type EstadoSolicitud, type NombresPorRolAtraso, type SolicitudFecha,
} from "../dominio/nueva-fecha";
import { rolesDelProyecto } from "./roles-proyecto";
import { columnasNuevaIni } from "../dominio/nueva-iniciativa";
import { validarValor, type Columna, type Elemento, type Tablero } from "../dominio/tablero";
import { fecha as tipoFecha } from "../dominio/tipos-columna/fecha";
import { fechaValida } from "../dominio/tipos-columna/tipo";
import { ErrorTablero } from "./errores";
import { ACCESO_SISTEMA_INICIATIVAS, tableroDeIniciativas } from "./iniciativas-app";
import { buscarIniciativa, buscarIniciativaPorProjectId } from "./iniciativa-del-proyecto";
import { aColumna, leerTablero } from "./tableros";
import { mandarA } from "@/features/google-chat/nucleo/contactos";
import { avisarA } from "@/lib/push";
import { avisoNuevaFechaPorAprobar, avisoRespuestaNuevaFecha } from "@/lib/avisosPush";
import { cambiarMensaje, chatApiDisponible } from "@/features/google-chat/nucleo/chat-api";
import {
  avisoAlSolicitante, mensajeDeTarjeta, tarjetaResuelta, tarjetaSolicitud, textoParaBitacora, textoSolicitud, type DatosTarjetaFecha, type Resolucion,
} from "@/features/google-chat/flujos/nueva-fecha/tarjeta";

const db = () => getSupabaseAdmin();
type Fila = Tables<"tablero_solicitudes_fecha">;
interface MensajeEnviado { email: string; mensaje: string }

const textoFecha = (iso: string | null | undefined) => (iso ? tipoFecha.valor.texto(iso, {}) : null);

/** El origen público de la app (para los enlaces de las tarjetas): el del endpoint del bot; si no, el de producción en Vercel. */
export function origenApp(): string {
  try { if (process.env.GOOGLE_CHAT_URL) return new URL(process.env.GOOGLE_CHAT_URL).origin; } catch { /* URL mal escrita: se sigue */ }
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return prod ? `https://${prod}` : "http://localhost:3000";
}

/** Lo que se hace después de responder (Chat, avisos). Fuera de una petición (scripts, pruebas) se hace al momento sin esperarlo. */
function despues(trabajo: () => Promise<unknown>): void {
  const seguro = () => trabajo().catch((e) => console.error("[nueva-fecha]", e));
  try { after(seguro); } catch { void seguro(); }
}

function mensajesDe(v: Json): MensajeEnviado[] {
  return Array.isArray(v) ? v.flatMap((x) => {
    const m = x as Partial<MensajeEnviado> | null;
    return m && typeof m.email === "string" && typeof m.mensaje === "string" ? [{ email: m.email, mensaje: m.mensaje }] : [];
  }) : [];
}

export function aSolicitud(r: Fila): SolicitudFecha {
  return {
    id: r.id, tableroId: r.tablero_id, elementoId: r.elemento_id, columnaId: r.columna_id,
    fecha: r.fecha, fechaAnterior: r.fecha_anterior, razon: r.razon,
    responsableRol: esRolAtraso(r.responsable_rol) ? r.responsable_rol : null, responsableId: r.responsable_id, responsableNombre: r.responsable_nombre,
    responsableDetalle: r.responsable_detalle ?? null,
    solicitadoPorEmail: r.solicitado_por_email, solicitadoPorNombre: r.solicitado_por_nombre,
    aprobadores: aprobadoresDe(r.aprobadores), sinSponsor: r.sin_sponsor,
    estado: r.estado as EstadoSolicitud, motivoRechazo: r.motivo_rechazo, comentario: r.comentario ?? null,
    resueltoPorEmail: r.resuelto_por_email, resueltoPorNombre: r.resuelto_por_nombre,
    resueltoVia: r.resuelto_via === "chat" || r.resuelto_via === "app" ? r.resuelto_via : null, resueltoAt: r.resuelto_at,
    creadoAt: r.creado_at,
    avisadosPorChat: [...new Set(mensajesDe(r.mensajes_chat).map((m) => m.email))],
  };
}

/** Las solicitudes de un tablero (todas: el popup de cada celda muestra su historial). */
export async function listarSolicitudesDeTablero(tableroId: string): Promise<SolicitudFecha[]> {
  const filas = unwrap(await db().from("tablero_solicitudes_fecha").select("*").eq("tablero_id", tableroId).order("creado_at", { ascending: false })) ?? [];
  return filas.map(aSolicitud);
}

// ── Quién aprueba ────────────────────────────────────────────────────────────

/** Los Sponsors de un proyecto: los de la Estrategia ligada a su iniciativa (el espejo «Sponsor»), activos y con correo. La iniciativa es
 *  aquella de la que nació o, si vino de Monday, la de su «Project ID» (ver busquedaDeSponsor: antes los proyectos de Monday quedaban sin
 *  Sponsor y la solicitud se iba a los Admins). */
export async function sponsorsDelProyecto(t: Pick<Tablero, "desdeIniciativa" | "codigo" | "nombre">): Promise<Aprobador[]> {
  const busqueda = busquedaDeSponsor(t);
  if (!busqueda) return [];
  if (busqueda.por === "persona") {
    const personas = unwrap(await db().from("personas").select("nombre, email").eq("nombre", busqueda.nombre).eq("activo", true)) ?? [];
    return aprobadoresDe(personas.filter((p) => p.email).map((p) => ({ email: p.email, nombre: p.nombre })));
  }
  const tableroIni = await tableroDeIniciativas();
  if (!tableroIni) return [];
  const ti = await leerTablero(tableroIni, ACCESO_SISTEMA_INICIATIVAS);
  const ini = !ti ? null : busqueda.por === "iniId" ? buscarIniciativa(ti, busqueda.valor) : buscarIniciativaPorProjectId(ti, busqueda.valor);
  const espejo = ti ? columnasNuevaIni(ti.columnas).sponsor : undefined;
  if (!ti || !ini || !espejo || espejo.tipo !== "espejo") return [];
  const cfg = (espejo.config ?? {}) as { columna?: unknown; campo?: unknown };
  const config = { columna: typeof cfg.columna === "string" ? cfg.columna : "", campo: typeof cfg.campo === "string" ? cfg.campo : "" };
  const origen = ti.columnas.find((c) => c.id === config.columna);
  const ligadosIds = origen && Array.isArray(ini.valores[origen.id]) ? (ini.valores[origen.id] as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const ligados = ligadosIds.length
    ? (unwrap(await db().from("elementos").select("id, valores").in("id", ligadosIds).is("archivado_at", null)) ?? [])
      .map((e) => ({ id: e.id, valores: (e.valores ?? {}) as Record<string, unknown> }))
    : [];
  const ids = sponsorIdsDeIniciativa({ espejo: config, columnasIni: ti.columnas, valoresIni: ini.valores, ligados });
  if (!ids.length) return [];
  const personas = unwrap(await db().from("personas").select("id, nombre, email").in("id", ids).eq("activo", true)) ?? [];
  return aprobadoresDe(personas.filter((p) => p.email).map((p) => ({ email: p.email, nombre: p.nombre })));
}

/**
 * Quién tiene cada rol que puede ser responsable de un atraso (PM, CKU, Sponsor) en un proyecto nacido de una iniciativa: sus nombres del Directorio.
 * PM y CKU salen de la iniciativa (igual que «Reasignar roles»); el Sponsor, de su Estrategia. Un rol sin persona queda como lista vacía; un
 * proyecto que vino de Monday (no nació de una iniciativa) solo trae el Sponsor (el de su «Project ID», ver sponsorsDelProyecto).
 */
export async function nombresPorRolAtraso(t: Pick<Tablero, "desdeIniciativa" | "codigo" | "nombre">): Promise<NombresPorRolAtraso> {
  if (!t.desdeIniciativa) return { ...SIN_NOMBRES_ROL, sponsor: (await sponsorsDelProyecto(t).catch(() => [])).map((s) => s.nombre) };
  const [roles, sponsors] = await Promise.all([rolesDelProyecto(t).catch(() => null), sponsorsDelProyecto(t).catch(() => [])]);
  const ids = roles ? [...new Set([...roles.pm, ...roles.cku])] : [];
  const personas = ids.length ? unwrap(await db().from("personas").select("id, nombre").in("id", ids)) ?? [] : [];
  const nombres = (lista: string[]) => lista.map((id) => personas.find((p) => p.id === id)?.nombre).filter((n): n is string => !!n);
  return { pm: roles ? nombres(roles.pm) : [], cku: roles ? nombres(roles.cku) : [], sponsor: sponsors.map((s) => s.nombre) };
}

/** «Ana López y Luis Pérez» de los nombres de un rol. */
const unirNombres = (nombres: string[]) => nombresDe(nombres.map((nombre) => ({ nombre })));

/** Los Admins de la app (a ellos va la solicitud de un proyecto sin Sponsor). */
async function adminsDeLaApp(): Promise<Aprobador[]> {
  const filas = unwrap(await db().from("app_users").select("email, display_name").eq("role_id", BOOTSTRAP_ADMIN_ROLE_ID)) ?? [];
  return aprobadoresDe(filas.map((u) => ({ email: u.email, nombre: u.display_name || u.email })));
}

export async function aprobadoresDelProyecto(t: Pick<Tablero, "desdeIniciativa" | "codigo" | "nombre">): Promise<{ aprobadores: Aprobador[]; sinSponsor: boolean }> {
  const sponsors = await sponsorsDelProyecto(t);
  return sponsors.length ? { aprobadores: sponsors, sinSponsor: false } : { aprobadores: await adminsDeLaApp(), sinSponsor: true };
}

// ── Lo que se muestra de cada solicitud (Chat y la página de aprobaciones) ──────

/** Proyecto, elemento y Limit Date de cada solicitud, ya como texto (en lote). */
export async function vistasDe(lista: SolicitudFecha[], origen = origenApp()): Promise<Map<string, DatosTarjetaFecha>> {
  const out = new Map<string, DatosTarjetaFecha>();
  if (!lista.length) return out;
  const tableroIds = [...new Set(lista.map((s) => s.tableroId))];
  const elementoIds = [...new Set(lista.map((s) => s.elementoId))];
  const [tableros, elementos, columnas] = await Promise.all([
    db().from("tableros").select("id, nombre, codigo").in("id", tableroIds).then(unwrap),
    db().from("elementos").select("id, nombre, parent_id, valores").in("id", elementoIds).then(unwrap),
    db().from("tablero_columnas").select("id, tablero_id, nivel, tipo").in("tablero_id", tableroIds).eq("rol", "fecha_limite").is("archivada_at", null).then(unwrap),
  ]);
  const padresIds = [...new Set((elementos ?? []).map((e) => e.parent_id).filter((x): x is string => !!x))];
  const padres = padresIds.length ? unwrap(await db().from("elementos").select("id, nombre").in("id", padresIds)) ?? [] : [];
  for (const s of lista) {
    const t = tableros?.find((x) => x.id === s.tableroId);
    const e = elementos?.find((x) => x.id === s.elementoId);
    const padre = e?.parent_id ? padres.find((p) => p.id === e.parent_id) : undefined;
    const colLimite = columnas?.find((c) => c.tablero_id === s.tableroId && c.nivel === (e?.parent_id ? "sub" : "item") && c.tipo === "fecha");
    const limite = colLimite && e ? fechaValida(((e.valores ?? {}) as Record<string, unknown>)[colLimite.id]) : null;
    out.set(s.id, {
      solicitudId: s.id,
      proyecto: t ? [t.codigo, t.nombre].filter(Boolean).join(" · ") : "Proyecto",
      elemento: e ? (padre ? `${padre.nombre} › ${e.nombre}` : e.nombre) : "(elemento borrado)",
      fecha: textoFecha(s.fecha)!,
      fechaAnterior: textoFecha(s.fechaAnterior),
      fechaLimite: textoFecha(limite),
      razon: s.razon,
      responsable: textoResponsableAtraso(s.responsableRol, s.responsableNombre, s.responsableDetalle),
      solicitante: s.solicitadoPorNombre,
      sinSponsor: s.sinSponsor,
      enlace: `${origen}/aprobaciones`,
    });
  }
  return out;
}

// ── Google Chat ──────────────────────────────────────────────────────────────

/** Le manda la tarjeta a cada aprobador (o solo a `soloA`) y guarda los mensajes. Devuelve los correos a los que les llegó. */
export async function avisarAprobadores(s: SolicitudFecha, o: { recordatorio?: boolean; soloA?: string[] } = {}): Promise<string[]> {
  if (!chatApiDisponible()) return [];
  const url = process.env.GOOGLE_CHAT_URL;
  if (!url) return [];
  const vista = (await vistasDe([s])).get(s.id)!;
  const mensaje = mensajeDeTarjeta(textoSolicitud(vista, o.recordatorio), tarjetaSolicitud(vista, url, o.recordatorio));
  const destinos = o.soloA ? s.aprobadores.filter((a) => o.soloA!.includes(a.email)) : s.aprobadores;
  const enviados: MensajeEnviado[] = [];
  for (const a of destinos) {
    const nombre = await mandarA(a.email, mensaje);
    if (nombre) enviados.push({ email: a.email, mensaje: nombre });
  }
  // Se vuelve a leer para no pisar mensajes que otro envío haya guardado mientras tanto.
  const fila = unwrap(await db().from("tablero_solicitudes_fecha").select("mensajes_chat").eq("id", s.id).maybeSingle());
  unwrap(await db().from("tablero_solicitudes_fecha").update({
    mensajes_chat: [...mensajesDe(fila?.mensajes_chat ?? []), ...enviados] as unknown as Json, ultimo_aviso_at: new Date().toISOString(),
  }).eq("id", s.id));
  return enviados.map((m) => m.email);
}

/** Cambia todas las tarjetas que se mandaron por esta solicitud a «resuelta» (ya sin botones). */
async function cerrarTarjetas(id: string, r: Resolucion): Promise<void> {
  if (!chatApiDisponible()) return;
  const fila = unwrap(await db().from("tablero_solicitudes_fecha").select("*").eq("id", id).maybeSingle());
  if (!fila) return;
  const mensajes = mensajesDe(fila.mensajes_chat);
  if (!mensajes.length) return;
  const vista = (await vistasDe([aSolicitud(fila)])).get(id)!;
  const m = mensajeDeTarjeta(`${TEXTO_ESTADO[r.estado]}: ${vista.proyecto} · ${vista.elemento}`, tarjetaResuelta(vista, r));
  await Promise.all(mensajes.map((x) => cambiarMensaje(x.mensaje, m).catch((e) => console.error("[nueva-fecha] no se pudo cambiar la tarjeta", e))));
}

/** El aviso al PM que la pidió. */
async function avisarSolicitante(s: SolicitudFecha, r: Exclude<Resolucion, { estado: "cancelada" }>): Promise<void> {
  if (!chatApiDisponible()) return;
  const vista = (await vistasDe([s])).get(s.id)!;
  await mandarA(s.solicitadoPorEmail, avisoAlSolicitante(vista, r));
}

// ── Pedir, resolver, cancelar ────────────────────────────────────────────────

export interface QuienActua { email: string; nombre: string; uid: string | null }

/** Cancela la pendiente de una celda (si hay). Sus tarjetas de Chat dicen que se canceló. */
async function cancelarPendientesDeCelda(elementoId: string, columnaId: string, quien: QuienActua): Promise<void> {
  const canceladas = unwrap(await db().from("tablero_solicitudes_fecha").update({
    estado: "cancelada", resuelto_por_email: quien.email.toLowerCase(), resuelto_por_nombre: quien.nombre, resuelto_via: "app", resuelto_at: new Date().toISOString(),
  }).eq("elemento_id", elementoId).eq("columna_id", columnaId).eq("estado", "pendiente").select("id")) ?? [];
  for (const c of canceladas) despues(() => cerrarTarjetas(c.id, { estado: "cancelada", por: quien.nombre }));
}

export async function crearSolicitud(o: {
  tablero: Tablero; elemento: Elemento; columna: Columna; datos: DatosSolicitud; quien: QuienActua;
}): Promise<{ solicitud: SolicitudFecha; avisados: string[] }> {
  // El rol elegido y quién lo tiene HOY en el proyecto (se guarda el nombre: la solicitud conserva a quién se le cargó aunque el rol cambie después).
  // Un rol sin persona (p. ej. iniciativa sin CKU) se acepta: queda el rol solo, sin nombre. «Desarrollador» no tiene persona: guarda su texto.
  const rol = o.datos.responsableRol;
  const nombresRol = tienePersona(rol) ? (await nombresPorRolAtraso(o.tablero))[rol] : [];
  const { aprobadores, sinSponsor } = await aprobadoresDelProyecto(o.tablero);
  if (!aprobadores.length) throw new ErrorTablero(409, "El proyecto no tiene Sponsor y no hay Admins a quién mandarle la solicitud");
  await cancelarPendientesDeCelda(o.elemento.id, o.columna.id, o.quien);
  const fila = unwrap(await db().from("tablero_solicitudes_fecha").insert({
    tablero_id: o.tablero.id, elemento_id: o.elemento.id, columna_id: o.columna.id,
    fecha: o.datos.fecha, fecha_anterior: fechaValida(o.elemento.valores[o.columna.id]),
    razon: o.datos.razon, responsable_rol: rol, responsable_nombre: unirNombres(nombresRol),
    responsable_detalle: pideDetalle(rol) ? o.datos.responsableDetalle : null,
    solicitado_por: o.quien.uid, solicitado_por_email: o.quien.email.toLowerCase(), solicitado_por_nombre: o.quien.nombre,
    aprobadores: aprobadores as unknown as Json, sin_sponsor: sinSponsor,
  }).select("*").single());
  if (!fila) throw new Error("No se pudo guardar la solicitud");
  const solicitud = aSolicitud(fila);
  // Se espera el envío: el PM ve al momento a quién le llegó por Chat (y a quién tiene que avisarle él).
  const avisados = await avisarAprobadores(solicitud);
  // Aviso push a los aprobadores que lo activaron (fase 5 de la app móvil); después de responder, no lo espera el PM.
  despues(async () => {
    const vista = (await vistasDe([solicitud])).get(solicitud.id);
    if (vista) await avisarA(solicitud.aprobadores.map((a) => a.email), avisoNuevaFechaPorAprobar(vista));
  });
  return { solicitud: { ...solicitud, avisadosPorChat: avisados }, avisados };
}

async function filaDe(id: string, tableroId?: string): Promise<Fila> {
  const fila = unwrap(await db().from("tablero_solicitudes_fecha").select("*").eq("id", id).maybeSingle());
  if (!fila || (tableroId && fila.tablero_id !== tableroId)) throw new ErrorTablero(404, "Esa solicitud ya no existe");
  return fila;
}

function yaResuelta(s: SolicitudFecha): ErrorTablero {
  const quien = s.resueltoPorNombre ? ` por ${s.resueltoPorNombre}` : "";
  return new ErrorTablero(409, `Esta solicitud ya está ${TEXTO_ESTADO[s.estado].toLowerCase()}${quien}.`);
}

/** La solicitud, si sigue pendiente y esta persona puede resolverla (si no, el error que se le muestra). */
export async function solicitudResoluble(id: string, quien: { email: string; esAdmin: boolean }, tableroId?: string): Promise<SolicitudFecha> {
  const s = aSolicitud(await filaDe(id, tableroId));
  if (s.estado !== "pendiente") throw yaResuelta(s);
  if (!puedeResolver(s, quien.email, quien.esAdmin)) {
    throw new ErrorTablero(403, s.sinSponsor ? "Solo un Admin puede aprobar o rechazar esta fecha." : "Solo el Sponsor del proyecto (o un Admin) puede aprobar o rechazar esta fecha.");
  }
  return s;
}

export async function resolverSolicitud(o: {
  id: string; decision: "aprobar" | "rechazar"; motivo?: unknown; comentario?: unknown; quien: QuienActua & { esAdmin: boolean }; via: "chat" | "app"; tableroId?: string;
}): Promise<SolicitudFecha> {
  await solicitudResoluble(o.id, o.quien, o.tableroId);
  const motivo = o.decision === "rechazar" ? leerMotivoRechazo(o.motivo) : null;
  if (o.decision === "rechazar" && !motivo) throw new ErrorTablero(400, MENSAJE_MOTIVO_RECHAZO);
  // Al aprobar, un comentario opcional (al rechazar, el comentario ES el motivo).
  const comentario = o.decision === "aprobar" ? leerComentario(o.comentario) : null;

  const ahora = new Date().toISOString();
  const estado: EstadoSolicitud = o.decision === "aprobar" ? "aprobada" : "rechazada";
  // Solo si sigue pendiente: si dos aprobadores tocan a la vez, gana el primero.
  const tomadas = unwrap(await db().from("tablero_solicitudes_fecha").update({
    estado, motivo_rechazo: motivo, comentario, resuelto_por_email: o.quien.email.toLowerCase(), resuelto_por_nombre: o.quien.nombre, resuelto_via: o.via, resuelto_at: ahora,
  }).eq("id", o.id).eq("estado", "pendiente").select("*")) ?? [];
  if (!tomadas.length) throw yaResuelta(aSolicitud(await filaDe(o.id)));
  const resuelta = aSolicitud(tomadas[0]);

  if (o.decision === "aprobar") {
    try {
      await escribirFechaAprobada(resuelta, o.quien);
    } catch (err) {
      const sinElemento = err instanceof ErrorTablero && err.status === 404;
      // Sin elemento ya no hay qué aprobar: se cancela. Cualquier otro fallo la deja pendiente para intentarlo de nuevo.
      unwrap(await db().from("tablero_solicitudes_fecha").update(sinElemento
        ? { estado: "cancelada", resuelto_via: o.via }
        : { estado: "pendiente", comentario: null, resuelto_por_email: null, resuelto_por_nombre: null, resuelto_via: null, resuelto_at: null }).eq("id", o.id));
      throw err;
    }
  }

  const r: Exclude<Resolucion, { estado: "cancelada" }> = o.decision === "aprobar"
    ? { estado: "aprobada", por: o.quien.nombre, comentario }
    : { estado: "rechazada", por: o.quien.nombre, motivo: motivo! };
  despues(async () => { await cerrarTarjetas(o.id, r); await avisarSolicitante(resuelta, r); });
  despues(() => anotarEnBitacora(resuelta, r, o.quien));
  // Aviso push a quien la pidió (fase 5 de la app móvil), aparte del de Chat: le llega aunque no le haya hablado al bot.
  despues(async () => {
    const vista = (await vistasDe([resuelta])).get(resuelta.id);
    if (vista) await avisarA([resuelta.solicitadoPorEmail], avisoRespuestaNuevaFecha({ ...vista, tableroId: resuelta.tableroId }, r));
  });
  return resuelta;
}

/** Deja la decisión (aprobada o rechazada) en la bitácora del elemento, a nombre de quien la resolvió (pedido 2026-12-28). Se escribe
 *  directo (como sistema): quien aprueba puede no tener permiso de editar el tablero, y la decisión ya se validó. */
async function anotarEnBitacora(s: SolicitudFecha, r: Exclude<Resolucion, { estado: "cancelada" }>, quien: QuienActua): Promise<void> {
  const vista = (await vistasDe([s])).get(s.id);
  if (!vista) return;
  unwrap(await db().from("elemento_comentarios").insert({
    tablero_id: s.tableroId, elemento_id: s.elementoId, autor_id: quien.uid, autor_email: quien.email.toLowerCase(),
    autor_nombre: quien.nombre || quien.email, texto: textoParaBitacora(vista, r),
  }));
}

/** Escribe la fecha aprobada en la celda (con historial a nombre de quien aprobó). */
async function escribirFechaAprobada(s: SolicitudFecha, quien: QuienActua): Promise<void> {
  const [e, c] = await Promise.all([
    db().from("elementos").select("id").eq("id", s.elementoId).is("archivado_at", null).maybeSingle().then(unwrap),
    db().from("tablero_columnas").select("*").eq("id", s.columnaId).is("archivada_at", null).maybeSingle().then(unwrap),
  ]);
  if (!e || !c) throw new ErrorTablero(404, "El elemento o la columna ya no existen: la solicitud se canceló.");
  const valor = validarValor(aColumna(c), s.fecha);
  if (valor === undefined || valor === null) throw new ErrorTablero(400, "La columna ya no es de fecha");
  unwrap(await db().rpc("tablero_cambiar_valor", {
    p_elemento: s.elementoId, p_columna: s.columnaId, p_valor: valor as Json, p_usuario: quien.uid as string, p_email: quien.email, // null = sin cuenta en la app
  }));
  // Medición por item: el rol que aprobó el Sponsor es el responsable del atraso de este elemento (cuenta a ese rol en Cumplimiento y Calidad).
  // Una solicitud de antes (sin rol) no toca lo que ya tuviera. Con «Desarrollador» también queda el texto de qué desarrollo lo afectó.
  if (s.responsableRol) {
    unwrap(await db().from("elementos").update({
      atraso_rol: s.responsableRol, atraso_detalle: pideDetalle(s.responsableRol) ? s.responsableDetalle : null,
    }).eq("id", s.elementoId));
  }
  unwrap(await db().from("tableros").update({ actualizado_at: new Date().toISOString() }).eq("id", s.tableroId));
}

export async function cancelarSolicitud(id: string, tableroId: string, quien: QuienActua): Promise<SolicitudFecha> {
  const s = aSolicitud(await filaDe(id, tableroId));
  if (s.estado !== "pendiente") throw yaResuelta(s);
  await cancelarPendientesDeCelda(s.elementoId, s.columnaId, quien);
  return aSolicitud(await filaDe(id));
}

// ── Página de aprobaciones, recordatorios y entregas tardías ───────────────────

/** Las pendientes que esta persona puede resolver (un Admin, todas). */
export async function pendientesPara(email: string, esAdmin: boolean): Promise<{ solicitud: SolicitudFecha; vista: DatosTarjetaFecha }[]> {
  let q = db().from("tablero_solicitudes_fecha").select("*").eq("estado", "pendiente").order("creado_at", { ascending: true });
  if (!esAdmin) q = q.contains("aprobadores", [{ email: email.toLowerCase() }]);
  const lista = (unwrap(await q) ?? []).map(aSolicitud);
  const vistas = await vistasDe(lista);
  return lista.map((solicitud) => ({ solicitud, vista: vistas.get(solicitud.id)! }));
}

/** Cron diario: a lo que lleva más de un día pendiente (y sin aviso en las últimas 20 h), un recordatorio por Chat a sus aprobadores. */
export async function recordarPendientes(): Promise<{ recordadas: number; avisos: number }> {
  const limite = new Date(Date.now() - 20 * 3600_000).toISOString();
  const lista = (unwrap(await db().from("tablero_solicitudes_fecha").select("*").eq("estado", "pendiente").lt("creado_at", limite)) ?? [])
    .filter((f) => !f.ultimo_aviso_at || f.ultimo_aviso_at < limite).map(aSolicitud);
  let avisos = 0;
  for (const s of lista) avisos += (await avisarAprobadores(s, { recordatorio: true })).length;
  return { recordadas: lista.length, avisos };
}

/** Un aprobador que recién le escribió al bot: le llegan las pendientes que no le habían llegado por Chat. */
export async function entregarPendientesA(email: string): Promise<number> {
  const correo = email.toLowerCase();
  const lista = (unwrap(await db().from("tablero_solicitudes_fecha").select("*").eq("estado", "pendiente").contains("aprobadores", [{ email: correo }])) ?? [])
    .map(aSolicitud).filter((s) => !s.avisadosPorChat.includes(correo));
  let n = 0;
  for (const s of lista) n += (await avisarAprobadores(s, { soloA: [correo] })).length;
  return n;
}
