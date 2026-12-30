// SOLO SERVIDOR. Acuerdos de Prioridades C807 como items «Acuerdo» del tablero del proyecto (2026-12-30, pedido del usuario; reglas en
// dominio/acuerdo-en-tablero.ts). Lo usan las dos rutas de acuerdos (/api/prioridades/acuerdos y /api/prioridad-publica/acuerdos):
//  · registrarAcuerdo: guarda el acuerdo y, si se eligió uno de los proyectos ligados a la prioridad, lo agrega al final de su
//    Lanzamiento (Type «Acuerdo», CPM de hoy a la fecha, Responsible, «Working On It» con su Start Date) y les avisa por el bot (Vali) a
//    su PM y al responsable del acuerdo.
//  · cerrarAcuerdoYTablero: cierra el acuerdo y lleva el cierre a su item (Cumplido → Done con su Done Date; Desestimado → se archiva).
// Lo del tablero va con las operaciones de siempre, con acceso de sistema y a nombre de quien registró (historial). El acuerdo es lo
// principal: si el tablero falla, el acuerdo ya quedó y la respuesta lo dice (nota). La otra dirección (Done en el tablero → acuerdo
// cumplido) la hace la operación valor.cambiar con cumplirAcuerdoDeElemento (datos/acuerdos.ts).

import { after } from "next/server";
import { getSupabaseAdmin, leerFilas, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import { canSeePage, pageByKey } from "@/lib/registry";
import { appUserPorEmail } from "@/lib/users";
import { mandarA } from "@/features/google-chat/nucleo/contactos";
import { avisoNuevoAcuerdo, conOpcionAcuerdo, cpmDelAcuerdo, destinatariosDelAviso, proyectoDelAcuerdo } from "../dominio/acuerdo-en-tablero";
import { GERENCIA_GENERAL, RESPONSABLE_GG, validarAcuerdo, type CierreAcuerdo, type DatosAcuerdo } from "../dominio/acuerdos";
import { columnaFechaAutomatica } from "../dominio/fechas-automaticas";
import { columnaStatus, etiquetaDe, etiquetaWorkingOnIt } from "../dominio/reglas-status";
import { tipoColumna } from "../dominio/tipos-columna";
import type { ConfigDropdown } from "../dominio/tipos-columna/dropdown";
import type { ConfigStatus } from "../dominio/tipos-columna/status";
import type { Columna, Tablero } from "../dominio/tablero";
import { cerrarAcuerdo, crearAcuerdo, type AutorAcuerdo } from "./acuerdos";
import { ErrorTablero } from "./errores";
import { origenApp } from "./nueva-fecha";
import { ejecutarOperacion, type Actor } from "./operaciones";
import { leerPrioridades } from "./prioridades";
import { rolesDelProyecto } from "./roles-proyecto";
import { aColumna, aElemento, aGrupo, aTablero, leerTableroFila, type Acceso } from "./tableros";

/** Las operaciones van con acceso de sistema: la puerta ya la pasó la ruta (la acción edit_acuerdos_gg, o la vista pública con su tope). */
const ACCESO_SISTEMA: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
const db = () => getSupabaseAdmin();
/** Hoy en Guatemala (UTC-6, sin horario de verano), AAAA-MM-DD. */
const hoyGuatemala = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10);
const mensajeDe = (err: unknown) => (err instanceof Error ? err.message : "error desconocido");

/** Quien registra o cierra, como autor de los cambios del tablero (su historial muestra el correo; la vista pública, «Vista pública»). */
function actorDe(me: AutorAcuerdo): Actor {
  const nombre = (me.displayName || me.email || "").trim() || "Prioridades C807";
  return { uid: me.uid, email: me.email || nombre, displayName: nombre, permissions: { pages: {}, actions: {}, groups: {} } };
}

const operar = (t: Tablero, me: AutorAcuerdo) => (datos: Record<string, unknown>) => ejecutarOperacion(actorDe(me), ACCESO_SISTEMA, t, datos);

/** Lo que se hace después de responder (el aviso al PM). Fuera de una petición (scripts, pruebas) se hace al momento sin esperarlo. */
function despues(trabajo: () => Promise<unknown>): void {
  const seguro = () => trabajo().catch((e) => console.error("[acuerdos-tablero]", e));
  try { after(seguro); } catch { void seguro(); }
}

async function columnasDe(tableroId: string): Promise<Columna[]> {
  return (await leerFilas(db().from("tablero_columnas").select("*").eq("tablero_id", tableroId).is("archivada_at", null))).map(aColumna);
}

interface Destino { tablero: Tablero; codigo: string; prioridad: string }

/** El proyecto elegido en el formulario (uno de los ligados a la prioridad) y su tablero. null = sin proyecto: queda solo en Prioridades. */
async function destinoDe(estrategiaId: string, elegido: unknown): Promise<Destino | null> {
  if (typeof elegido !== "string" || !elegido.trim()) return null;
  const [prioridades, tableros] = await Promise.all([
    leerPrioridades(null, estrategiaId),
    leerFilas(db().from("tableros").select("*").eq("categoria", "proyecto").is("archivado_at", null)),
  ]);
  const p = prioridades.prioridades.find((x) => x.id === estrategiaId);
  const r = proyectoDelAcuerdo(p?.proyectos ?? [], elegido);
  if ("error" in r) throw new ErrorTablero(400, r.error);
  if (!p || !r.codigo) return null;
  const fila = tableros.find((f) => (f.codigo ?? "").trim().toUpperCase() === r.codigo!.toUpperCase());
  if (!fila) throw new ErrorTablero(400, `El tablero de ${r.codigo} ya no está en la app: recarga la página y vuelve a intentarlo.`);
  return { tablero: aTablero(fila), codigo: r.codigo, prioridad: p.nombre };
}

/** Agrega el acuerdo al final de Lanzamiento del tablero y lo liga. Devuelve el id del item, o null si el tablero no tiene Lanzamiento. */
async function agregarAlTablero(t: Tablero, me: AutorAcuerdo, d: DatosAcuerdo, acuerdoId: string): Promise<string | null> {
  const [grupos, columnas] = await Promise.all([
    leerFilas(db().from("tablero_grupos").select("*").eq("tablero_id", t.id).is("archivado_at", null)),
    columnasDe(t.id),
  ]);
  const lanzamiento = grupos.map(aGrupo).filter((g) => g.fase === "L").sort((a, b) => a.orden - b.orden)[0];
  if (!lanzamiento) return null;
  const deItem = (rol: string, tipo: string) => columnas.find((c) => c.nivel === "item" && c.rol === rol && c.tipo === tipo);
  const colTipo = deItem("tipo_elemento", "dropdown");
  const colPlan = deItem("plan", "timeline");
  const colResp = deItem("responsable", "persona");
  const colStatus = columnaStatus(columnas, "item");
  const working = colStatus ? etiquetaWorkingOnIt(colStatus) : undefined;
  const op = operar(t, me);
  const hoy = hoyGuatemala();

  const valores: Record<string, unknown> = {};
  if (colTipo) {
    // El Type «Acuerdo»: si el tablero todavía no lo tiene, se le agrega a la columna (una vez por tablero).
    const r = conOpcionAcuerdo(tipoColumna("dropdown")!.config.validar(colTipo.config) as ConfigDropdown);
    if (r.agregada) await op({ op: "columna.editar", columnaId: colTipo.id, config: r.config });
    valores[colTipo.id] = [r.opcionId];
  }
  if (colPlan) valores[colPlan.id] = cpmDelAcuerdo(d.fecha, hoy);
  if (colResp && d.responsable !== RESPONSABLE_GG) valores[colResp.id] = [d.responsable];
  // Su Start Date, como cuando se pone «Working On It» a mano (solo en los tableros que la llenan solos).
  const colInicio = colStatus && working ? columnaFechaAutomatica(columnas, { parentId: null, valores: {} }, colStatus, working.id) : null;
  if (colInicio) valores[colInicio.id] = hoy;

  const { id } = (await op({ op: "elemento.crear", grupoId: lanzamiento.id, nombre: d.acuerdo, valores })) as { id: string };
  unwrap(await db().from("prioridad_acuerdos").update({ elemento_id: id }).eq("id", acuerdoId));
  // «Working On It» con su historial: el Done de después lo pide (dominio/reglas-status.ts). Si falla, el item ya quedó.
  if (colStatus && working) {
    await op({ op: "valor.cambiar", elementoId: id, columnaId: colStatus.id, valor: working.id })
      .catch((err) => console.error("[acuerdos-tablero] el acuerdo no quedó en Working On It", id, err));
  }
  return id;
}

/** ¿Esta página se le abre? (la misma regla que el menú y el layout). */
const puedeAbrir = (u: AppUser, clave: string) => {
  const pagina = pageByKey(clave);
  return !!pagina && canSeePage(u.permissions, pagina);
};

/** El enlace que le sirve a quien recibe el aviso: el tablero si puede abrir Tableros (PM, Admin); si no, su página CPM (CKU,
 *  Sponsor: ahí ve el item, es suyo o de su prioridad); sin ninguna de las dos (o sin cuenta en la app), sin enlace. */
async function enlacePara(email: string, tableroId: string): Promise<{ url: string; texto: string } | null> {
  const u = await appUserPorEmail(email).catch(() => null);
  if (!u) return null;
  if (puedeAbrir(u, "tableros")) return { url: `${origenApp()}/tableros?abrir=${tableroId}`, texto: "Abrir el tablero" };
  if (puedeAbrir(u, "cpm")) return { url: `${origenApp()}/cpm`, texto: "Ver el CPM" };
  return null;
}

/** El aviso de Vali (el bot), después de responder: al PM (o los PM) del proyecto y al responsable del acuerdo (pedido del usuario
 *  2026-12-30); quien es las dos cosas recibe uno solo y a quien lo registró no le llega. Sin iniciativa no se sabe quién es su PM
 *  (solo se avisa al responsable); Gerencia General no es una persona (no se le avisa). Solo llega a quien ya tiene el bot. */
function avisarDelAcuerdo(destino: Destino, me: AutorAcuerdo, d: DatosAcuerdo, responsable: string): void {
  despues(async () => {
    const roles = await rolesDelProyecto(destino.tablero).catch(() => null);
    const respId = d.responsable === RESPONSABLE_GG ? null : d.responsable;
    const ids = [...new Set([...(roles?.pm ?? []), ...(respId ? [respId] : [])])];
    if (!ids.length) return;
    const personas = unwrap(await db().from("personas").select("id, email").in("id", ids).eq("activo", true)) ?? [];
    const correoDe = (id: string) => personas.find((p) => p.id === id)?.email ?? null;
    const destinatarios = destinatariosDelAviso((roles?.pm ?? []).map(correoDe), respId ? correoDe(respId) : null, me.email);
    const quien = me.uid ? (me.displayName || me.email || null) : null;
    await Promise.all(destinatarios.map(async ({ email, para }) => {
      const text = avisoNuevoAcuerdo({
        para, proyecto: destino.codigo, prioridad: destino.prioridad, acuerdo: d.acuerdo, responsable, fecha: d.fecha, quien,
        enlace: await enlacePara(email, destino.tablero.id),
      });
      await mandarA(email, { text });
    }));
  });
}

/** Registra el acuerdo y, si se eligió proyecto, lo agrega a su tablero y les avisa a su PM y al responsable. `nota` = qué pasó en
 *  el tablero. */
export async function registrarAcuerdo(
  estrategiaId: string, me: AutorAcuerdo, body: Record<string, unknown>,
): Promise<{ id: string; nota: string | null }> {
  const v = validarAcuerdo(body);
  if (!v.ok) throw new ErrorTablero(400, v.error);
  const destino = await destinoDe(estrategiaId, body.proyecto);
  const id = await crearAcuerdo(estrategiaId, me, body);
  if (!destino) return { id, nota: null };
  try {
    const item = await agregarAlTablero(destino.tablero, me, v.datos, id);
    if (!item) return { id, nota: `Quedó solo aquí: el tablero ${destino.codigo} no tiene la fase Lanzamiento.` };
    const responsable = v.datos.responsable === RESPONSABLE_GG ? GERENCIA_GENERAL
      : unwrap(await db().from("personas").select("nombre").eq("id", v.datos.responsable).maybeSingle())?.nombre ?? "";
    avisarDelAcuerdo(destino, me, v.datos, responsable);
    return { id, nota: `Se agregó también al tablero ${destino.codigo}, al final de Lanzamiento.` };
  } catch (err) {
    console.error("[acuerdos-tablero] no se agregó al tablero", destino.codigo, err);
    return { id, nota: `Quedó solo aquí: no se pudo agregar al tablero ${destino.codigo} (${mensajeDe(err)}).` };
  }
}

/**
 * Lleva al tablero un acuerdo «en curso» que se registró ANTES de que los acuerdos fueran items (2026-12-30, pedido del usuario: el
 * acuerdo de Aduana no salía en el tablero ni en el CPM). Va al proyecto que se pide o, si no se pide, al único ligado a su prioridad;
 * a nombre de quien lo registró. Sin aviso del bot (decisión mía: el acuerdo ya era conocido). Devuelve el id del item, o null si
 * no hay nada que hacer (ya tiene item, ya se cerró, o el tablero no tiene Lanzamiento).
 */
export async function llevarAcuerdoAlTablero(acuerdoId: string, proyecto?: string): Promise<string | null> {
  const a = unwrap(await db().from("prioridad_acuerdos").select("*").eq("id", acuerdoId).maybeSingle());
  if (!a) throw new ErrorTablero(404, "Ese acuerdo no existe");
  if (a.elemento_id || a.estado !== "en curso") return null;
  let elegido = proyecto;
  if (!elegido) {
    const p = (await leerPrioridades(null, a.estrategia_id)).prioridades.find((x) => x.id === a.estrategia_id);
    if (p?.proyectos.length !== 1) throw new ErrorTablero(400, "La prioridad no tiene un solo proyecto ligado: di a cuál va.");
    elegido = p.proyectos[0];
  }
  const destino = await destinoDe(a.estrategia_id, elegido);
  if (!destino) return null;
  const me: AutorAcuerdo = { uid: a.creado_por, displayName: a.creado_nombre };
  return agregarAlTablero(destino.tablero, me, { acuerdo: a.acuerdo, fecha: a.fecha, responsable: a.responsable_persona_id ?? RESPONSABLE_GG }, a.id);
}

/** Cierra el acuerdo (sin vuelta atrás) y lleva el cierre a su item del tablero, si tiene. `nota` = qué pasó en el tablero. */
export async function cerrarAcuerdoYTablero(id: string, estado: CierreAcuerdo, me: AutorAcuerdo): Promise<{ nota: string | null }> {
  const elementoId = await cerrarAcuerdo(id, estado, me);
  if (!elementoId) return { nota: null };
  const fila = unwrap(await db().from("elementos").select("*").eq("id", elementoId).is("archivado_at", null).maybeSingle());
  const t = fila ? await leerTableroFila(fila.tablero_id) : null;
  if (!fila || !t) return { nota: null }; // el item ya no está en el tablero (lo archivaron allá)
  const codigo = t.codigo ?? "del proyecto";
  const op = operar(t, me);
  try {
    if (estado === "desestimado") {
      await op({ op: "elemento.archivar", elementoId });
      return { nota: `Se archivó también su item del tablero ${codigo}.` };
    }
    const e = aElemento(fila);
    const columnas = await columnasDe(t.id);
    const colStatus = columnaStatus(columnas, "item");
    const hecho = colStatus
      ? (tipoColumna("status")!.config.validar(colStatus.config) as ConfigStatus).etiquetas.find((x) => x.categoria === "hecho")
      : undefined;
    if (!colStatus || !hecho || etiquetaDe(colStatus, e.valores[colStatus.id])?.categoria === "hecho") return { nota: null };
    await op({ op: "valor.cambiar", elementoId, columnaId: colStatus.id, valor: hecho.id });
    // Su Done Date, como cuando se pone Done a mano (solo en los tableros que la llenan solos).
    const colFin = columnaFechaAutomatica(columnas, e, colStatus, hecho.id);
    if (colFin) await op({ op: "valor.cambiar", elementoId, columnaId: colFin.id, valor: hoyGuatemala() });
    return { nota: `Su item del tablero ${codigo} quedó en ${hecho.texto}.` };
  } catch (err) {
    console.error("[acuerdos-tablero] el cierre no llegó al tablero", elementoId, err);
    return { nota: `El acuerdo quedó ${estado}, pero su item del tablero ${codigo} no cambió (${mensajeDe(err)}).` };
  }
}
