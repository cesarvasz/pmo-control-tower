// SOLO SERVIDOR. REGISTRO de operaciones sobre un tablero. Todo cambio entra por aquí: la ruta
// POST /api/tableros/tableros/[id] recibe { op, ...datos } y ejecuta la operación registrada.
// Cada operación revisa su propio permiso con el motor (dominio/permisos.ts) antes de escribir.
// Agregar una funcionalidad = agregar una entrada a OPERACIONES.

import { getSupabaseAdmin, selectAll, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import type { Json, Tables } from "@/types/supabase";
import { randomUUID } from "node:crypto";
import { esCalculado, esEditable, tipoColumna } from "../dominio/tipos-columna";
import { siguienteAutonumero, type ConfigAutonumero } from "../dominio/tipos-columna/autonumero";
import { marcaCreacion } from "../dominio/tipos-columna/creacion";
import { errorFormula } from "../dominio/calculos";
import { MAX_ADJUNTOS_COMENTARIO, normalizarTextoComentario } from "../dominio/bitacora";
import { urlConNombreDeDescarga } from "../dominio/descarga";
import { evaluar, reglaQueAplica, type ColumnaRef, type ElementoRef, type Operacion } from "../dominio/permisos";
import {
  COLORES_GRUPO, errorColumna, FASES_VALOR, limpiarTexto, MAX_NOMBRE, MAX_TITULO, normalizarColumnaNueva, siguienteOrden,
  validarValor, valoresIniciales, vecino, categoriaValida, textoCelda, type Columna, type Elemento, type Tablero,
} from "../dominio/tablero";
import { porOrden, seMidePorItem } from "../dominio/tablero";
import { ACCION_PUENTE, tieneAccionTableros } from "../dominio/acciones";
import { ACCION_REVISION, buscarEtiqueta, esAccionCompletable, ETAPA_MEETING2_HECHA, planCambiarFechaPlanFuturo, planClasificar, planCompletar, planRevisar } from "../dominio/acciones-iniciativa";
import { claveNombre } from "../dominio/personas";
import { columnasNuevaIni, faltaParaAprobar } from "../dominio/nueva-iniciativa";
import { cambioElPrincipal, conRol } from "../dominio/responsables";
import { esRolProyecto, planReasignar, rolesDeIniciativa, type PersonasPorRol, type RolProyecto } from "../dominio/roles-proyecto";
import { etiquetaStatus, type ConfigStatus } from "../dominio/tipos-columna/status";
import { aColumna, aElemento, aGrupo, aTablero, leerTablero, listarPersonasCorto, type Acceso } from "./tableros";
import { ErrorTablero } from "./errores";
import { recalcularCpmCalculado } from "./cpm-calculado";
import { claseDePlantilla, cpmBloqueadoDelTablero, guardarComoPlantilla, pasosDelTablero } from "./plantillas";
import { aplicarActualizacion, revisarActualizacion } from "./actualizar-plantilla";
import { crearProyectoDeIniciativa, proyectoDeIniciativa } from "./proyecto-iniciativa";
import { fechaInicioValida, MENSAJE_CPM_BLOQUEADO } from "../dominio/cpm";
import { rolesDelProyecto } from "./roles-proyecto";
import { moverA, renumerar } from "../dominio/reordenar";
import { guardarCostosSoftware } from "./costos-software";
import { admiteEntregable, eligioEntregable, esColumnaFase, ITEMS_CIERRE_ENTREGABLE, MENSAJE_ENTREGABLE_FUERA_DE_LAUNCH, midePorCierre, paqueteDe, type PasoEntregable } from "../dominio/pasos-entregable";
import {
  esRolAtraso, leerDetalle, leerSolicitud, MENSAJE_DETALLE, MENSAJE_NUEVA_FECHA_CON_APROBACION, nuevaFechaConAprobacion, pideDetalle,
} from "../dominio/nueva-fecha";
import { fechaValida } from "../dominio/tipos-columna/tipo";
import { cancelarSolicitud, crearSolicitud, resolverSolicitud } from "./nueva-fecha";
import { saveClase } from "@/lib/store";
import { esPrioridad } from "./prioridades";
import { cumplirAcuerdoDeElemento } from "./acuerdos";
import { errorCpm, type Parientes } from "../dominio/reglas-cpm";
import { arranqueDelSiguiente, conReglasDeStatus, estuvoEnWorkingOnIt, mensajeSinWorkingOnIt, pasaAHecho, pideHaberTrabajado } from "../dominio/reglas-status";
import { columnaFechaAutomatica } from "../dominio/fechas-automaticas";

/** Quién hace el cambio: un usuario de la app, o alguien sin cuenta (uid null) por quien actúa el sistema — p. ej. un CKU que
 *  da de alta una iniciativa desde el bot de Google Chat. Lo que queda a su nombre (historial, bitácora) lleva su correo. */
export type Actor = Pick<AppUser, "email" | "displayName" | "permissions"> & { uid: string | null };

interface Ctx {
  me: Actor;
  acceso: Acceso;
  tablero: Tablero;
}

/** ¿Lo hizo quien está actuando? Alguien sin cuenta (uid null) no es autor de nada. */
const esMio = (ctx: Ctx, autorId: string | null) => !!ctx.me.uid && autorId === ctx.me.uid;

type Datos = Record<string, unknown>;

interface OperacionDef {
  clave: string;
  ejecutar(ctx: Ctx, datos: Datos): Promise<unknown>;
}

// ── Ayudas ───────────────────────────────────────────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const db = () => getSupabaseAdmin();
const ahora = () => new Date().toISOString();
/** Hoy en Guatemala (UTC-6, sin horario de verano), AAAA-MM-DD. */
const hoyGuatemala = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10);

function id(datos: Datos, campo: string): string {
  const v = datos[campo];
  if (typeof v !== "string" || !UUID_RE.test(v)) throw new ErrorTablero(400, `Falta ${campo}`);
  return v;
}

function direccion(datos: Datos): -1 | 1 {
  if (datos.direccion === -1 || datos.direccion === 1) return datos.direccion;
  throw new ErrorTablero(400, "Dirección inválida");
}

function exigir(ctx: Ctx, op: Operacion, donde: { columna?: ColumnaRef; elemento?: ElementoRef } = {}): void {
  const r = evaluar(ctx.acceso.usuario, op, ctx.tablero, ctx.acceso.reglas, donde);
  if (!r.permitido) throw new ErrorTablero(403, r.motivo);
}

async function grupos(ctx: Ctx) {
  return (unwrap(await db().from("tablero_grupos").select("*").eq("tablero_id", ctx.tablero.id).is("archivado_at", null)) ?? []).map(aGrupo);
}

async function columnas(ctx: Ctx) {
  return (unwrap(await db().from("tablero_columnas").select("*").eq("tablero_id", ctx.tablero.id).is("archivada_at", null)) ?? []).map(aColumna);
}

async function columna(ctx: Ctx, columnaId: string) {
  const c = (await columnas(ctx)).find((x) => x.id === columnaId);
  if (!c) throw new ErrorTablero(404, "La columna ya no existe");
  return c;
}

async function elemento(ctx: Ctx, elementoId: string) {
  const r = unwrap(await db().from("elementos").select("*").eq("id", elementoId).eq("tablero_id", ctx.tablero.id).is("archivado_at", null).maybeSingle());
  if (!r) throw new ErrorTablero(404, "El elemento ya no existe");
  return aElemento(r);
}

async function historial(ctx: Ctx, elementoId: string | null, campo: string, antes: unknown, despues: unknown) {
  unwrap(await db().from("tablero_historial").insert({
    tablero_id: ctx.tablero.id, elemento_id: elementoId, campo,
    antes: (antes ?? null) as Json, despues: (despues ?? null) as Json, usuario_id: ctx.me.uid, usuario_email: ctx.me.email,
  }));
}

/** Los subelementos de un elemento: con ellos se revisan las reglas de su CPM (dominio/reglas-cpm.ts). Un subelemento no los necesita: desde
 *  el 2026-12-30 su CPM ya no depende del de su elemento. */
async function parientesCpm(ctx: Ctx, e: Elemento): Promise<Parientes> {
  if (e.parentId) return {};
  const subs = unwrap(await db().from("elementos").select("*").eq("tablero_id", ctx.tablero.id).eq("parent_id", e.id).is("archivado_at", null)) ?? [];
  return { subs: subs.map(aElemento) };
}

/**
 * Cambia el valor de UNA celda con todas las reglas (nivel, permiso, convivencia con Monday, tipo) y deja su historial. Devuelve el valor guardado.
 * `automatico`: lo cambia la app sola por otro cambio (al poner Done, el siguiente arranca): no pide el permiso de quien hizo el primero.
 */
async function escribirValor(ctx: Ctx, e: Elemento, c: Columna, crudo: unknown, opciones: { automatico?: boolean } = {}): Promise<unknown> {
  if (c.nivel !== (e.parentId ? "sub" : "item")) throw new ErrorTablero(400, "La columna no es de ese nivel");
  if (!opciones.automatico) exigir(ctx, "editar_valor", { elemento: e, columna: c });
  if (!esEditable(c.tipo)) throw new ErrorTablero(400, esCalculado(c.tipo) ? "Esa columna se calcula sola" : "Esa columna la llena la app");
  // «Days» muestra los días hábiles del CPM del elemento (dominio/calculos.ts): se cambia editando el CPM, no a mano.
  if (c.rol === "dias_plan") throw new ErrorTablero(400, "«Days» se calcula de las fechas CPM: cambia el CPM del elemento");
  // Si la plantilla bloquea las fechas CPM, solo un Admin las escribe a mano.
  if (c.rol === "plan" && !ctx.acceso.usuario.esAdmin && await cpmBloqueadoDelTablero(ctx.tablero)) throw new ErrorTablero(403, MENSAJE_CPM_BLOQUEADO);
  // La New Limit Date de un proyecto de la app se SOLICITA y solo la escribe la aprobación del Sponsor (datos/nueva-fecha.ts).
  if (nuevaFechaConAprobacion(ctx.tablero, c)) throw new ErrorTablero(409, MENSAJE_NUEVA_FECHA_CON_APROBACION);
  const valor = validarValor(c, crudo);
  if (valor === undefined) throw new ErrorTablero(400, "Tipo de columna desconocido");
  // El Tipo «Entregable» solo en la fase Launch (un subelemento usa la fase del grupo de su elemento). Si ya lo era, no se rechaza.
  if (eligioEntregable(c, valor) && !eligioEntregable(c, e.valores[c.id])) {
    const grupoId = e.parentId ? (await elemento(ctx, e.parentId)).grupoId : e.grupoId;
    const fase = grupoId ? unwrap(await db().from("tablero_grupos").select("fase").eq("id", grupoId).maybeSingle())?.fase : null;
    if (!admiteEntregable(fase)) throw new ErrorTablero(400, MENSAJE_ENTREGABLE_FUERA_DE_LAUNCH);
  }
  // Reglas del CPM (2026-12-30, dominio/reglas-cpm.ts): el de un elemento con subelementos con CPM se calcula de ellos (no se escribe a mano;
  // lo escribe datos/cpm-calculado.ts) y un Hito es de un solo día.
  if ((c.rol === "plan" && c.tipo === "timeline") || c.rol === "tipo_elemento") {
    const [cols, parientes] = await Promise.all([columnas(ctx), parientesCpm(ctx, e)]);
    const problema = errorCpm(cols, e, c, valor, parientes);
    if (problema) throw new ErrorTablero(400, problema);
  }
  // «Done» solo si está o estuvo en «Working on it» (2026-12-30, dominio/reglas-status.ts): si no lo está ahora, se mira su historial.
  if (pideHaberTrabajado(ctx.tablero, c, e.valores[c.id], valor)) {
    const antes = unwrap(await db().from("tablero_historial").select("despues").eq("elemento_id", e.id).eq("columna_id", c.id)) ?? [];
    if (!estuvoEnWorkingOnIt(c, antes.map((x) => x.despues))) throw new ErrorTablero(400, mensajeSinWorkingOnIt(c, e.nombre, valor));
  }
  unwrap(await db().rpc("tablero_cambiar_valor", {
    p_elemento: e.id, p_columna: c.id, p_valor: valor as Json, p_usuario: ctx.me.uid as string, p_email: ctx.me.email, // null = alguien sin cuenta (la función lo acepta)
  }));
  return valor;
}

/** Un cambio que la app hizo sola por otro (la pantalla lo pinta sin volver a leer el tablero). */
interface CambioAutomatico { elementoId: string; columnaId: string; valor: unknown }

/** Vuelve a calcular el CPM de un elemento con subelementos (datos/cpm-calculado.ts) a nombre de quien hizo el cambio. Si falla, el cambio
 *  que lo provocó ya quedó: se registra y la próxima vez que cambie un subelemento se corrige. */
async function cpmDelPadre(ctx: Ctx, padreId: string): Promise<CambioAutomatico[]> {
  try {
    const cambios = await recalcularCpmCalculado(ctx.tablero.id, { uid: ctx.me.uid, email: ctx.me.email }, [padreId]);
    return cambios.map((x) => ({ elementoId: x.elementoId, columnaId: x.columnaId, valor: x.valor }));
  } catch (err) {
    console.error("No se recalculó el CPM del elemento", padreId, err);
    return [];
  }
}

/**
 * Al ponerle Done a `e` (2026-12-30, dominio/reglas-status.ts): el que le sigue en su grupo (o en su entregable) pasa a «Working on it» si no
 * había empezado, y se le llena su Inicio real (como al ponerlo a mano). Si algo falla, el Done ya quedó: solo no arranca el siguiente.
 */
async function arrancarSiguiente(ctx: Ctx, e: Elemento): Promise<CambioAutomatico[]> {
  if (!e.parentId && !e.grupoId) return [];
  try {
    const hermanos = db().from("elementos").select("*").eq("tablero_id", ctx.tablero.id).is("archivado_at", null);
    const [cols, filas] = await Promise.all([
      columnas(ctx),
      (async () => unwrap(await (e.parentId ? hermanos.eq("parent_id", e.parentId) : hermanos.eq("grupo_id", e.grupoId!).is("parent_id", null))) ?? [])(),
    ]);
    const arranque = arranqueDelSiguiente(ctx.tablero, cols, filas.map(aElemento), e);
    if (!arranque) return [];
    const { elemento: sig, columna: c } = arranque;
    const cambios: CambioAutomatico[] = [{ elementoId: sig.id, columnaId: c.id, valor: await escribirValor(ctx, sig, c, arranque.valor, { automatico: true }) }];
    const colFecha = columnaFechaAutomatica(cols, sig, c, arranque.valor);
    if (colFecha) cambios.push({ elementoId: sig.id, columnaId: colFecha.id, valor: await escribirValor(ctx, sig, colFecha, hoyGuatemala(), { automatico: true }) });
    return cambios;
  } catch (err) {
    console.error("No arrancó el siguiente tras el Done", e.id, err);
    return [];
  }
}

/** Marca el elemento como responsable por ROL y, si ya se sabe quién tiene ese rol, pone a esa persona en el Responsable. Devuelve cuántas personas quedaron. */
async function marcarRol(ctx: Ctx, e: Elemento, col: Columna, rol: RolProyecto, roles: PersonasPorRol | null): Promise<number> {
  unwrap(await db().from("elementos").update({ responsable_rol: rol }).eq("id", e.id));
  const personas = roles?.[rol] ?? [];
  // Solo el PRINCIPAL sale del rol: los secundarios que ya tenía se conservan.
  if (personas.length) await escribirValor(ctx, e, col, conRol(e.valores[col.id], personas));
  return personas.length;
}

/** Eliminar (archivar) una iniciativa es cosa de un Admin; en los demás tableros rigen los permisos de siempre. */
function soloAdminElimina(ctx: Ctx, e: Pick<Elemento, "parentId">): void {
  if (ctx.tablero.categoria === "iniciativas" && !e.parentId && !ctx.acceso.usuario.esAdmin) {
    throw new ErrorTablero(403, "Solo un Admin puede eliminar una iniciativa");
  }
}

/** Archiva el elemento y sus subelementos (dejan de verse; nada se borra) y lo anota en el historial. */
async function archivarElemento(ctx: Ctx, e: Elemento): Promise<void> {
  const t = ahora();
  unwrap(await db().from("elementos").update({ archivado_at: t }).eq("parent_id", e.id).is("archivado_at", null));
  unwrap(await db().from("elementos").update({ archivado_at: t }).eq("id", e.id));
  await historial(ctx, e.id, "archivado", null, { nombre: e.nombre });
}

async function tocarTablero(ctx: Ctx) {
  unwrap(await db().from("tableros").update({ actualizado_at: ahora() }).eq("id", ctx.tablero.id));
}

async function recalcularResponsables(ctx: Ctx) {
  unwrap(await db().rpc("tablero_recalcular_responsables", { p_tablero: ctx.tablero.id }));
}

/** Intercambia el orden de dos filas de la misma tabla. */
async function intercambiar(tabla: "tablero_grupos" | "tablero_columnas", a: { id: string; orden: number }, b: { id: string; orden: number }) {
  unwrap(await db().from(tabla).update({ orden: b.orden }).eq("id", a.id));
  unwrap(await db().from(tabla).update({ orden: a.orden }).eq("id", b.id));
}

/** Lo que la config de fórmulas, espejos y relaciones necesita para tener sentido. */
async function errorConfigEspecial(tipo: string, nivel: "item" | "sub", config: unknown, existentes: Columna[], columnaId?: string): Promise<string | null> {
  const cfg = (config ?? {}) as Record<string, unknown>;
  if (tipo === "formula") {
    const expr = typeof cfg.expresion === "string" ? cfg.expresion : "";
    if (!expr.trim()) return "Escribe la fórmula";
    return errorFormula(expr, nivel, existentes, columnaId);
  }
  if (tipo === "espejo") {
    const origen = existentes.find((c) => c.id === cfg.columna && c.nivel === nivel && (c.tipo === "persona" || c.tipo === "relacion"));
    if (!origen) return "Elige la columna Persona o Relación de la que se lee";
    if (!cfg.campo) return "Elige qué dato mostrar";
  }
  if (tipo === "relacion") {
    const destino = typeof cfg.tableroId === "string" ? cfg.tableroId : "";
    if (!destino) return "Elige el tablero que se liga";
    const t = unwrap(await db().from("tableros").select("id").eq("id", destino).is("archivado_at", null).maybeSingle());
    if (!t) return "Ese tablero ya no existe";
  }
  return null;
}

/** Nombre seguro para la ruta en Storage (el nombre original se guarda aparte). */
const nombreSeguro = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").slice(-120) || "archivo";
const MAX_ARCHIVO = 50 * 1024 * 1024;

async function comentario(ctx: Ctx, comentarioId: string) {
  const r = unwrap(await db().from("elemento_comentarios").select("*").eq("id", comentarioId).eq("tablero_id", ctx.tablero.id).is("borrado_at", null).maybeSingle());
  if (!r) throw new ErrorTablero(404, "El comentario ya no existe");
  return r;
}

/** Marca como borrados los archivos adjuntos de unos comentarios y los quita de Storage. */
async function borrarArchivosDeComentarios(comentarioIds: string[]) {
  if (!comentarioIds.length) return;
  const filas = unwrap(await db().from("elemento_archivos").select("id, ruta").in("comentario_id", comentarioIds).is("borrado_at", null)) ?? [];
  if (!filas.length) return;
  unwrap(await db().from("elemento_archivos").update({ borrado_at: ahora() }).in("id", filas.map((x) => x.id)));
  await db().storage.from("tableros").remove(filas.map((x) => x.ruta));
}

async function archivoFila(ctx: Ctx, archivoId: string) {
  const r = unwrap(await db().from("elemento_archivos").select("*").eq("id", archivoId).eq("tablero_id", ctx.tablero.id).is("borrado_at", null).maybeSingle());
  if (!r) throw new ErrorTablero(404, "El archivo ya no existe");
  return r;
}

/** Crea un elemento (item en un grupo, o subelemento de un item) con todas las reglas: permisos, «solo lo mío», valores del formulario, ID automático. */
async function crearElemento(ctx: Ctx, d: Datos): Promise<{ id: string }> {
  exigir(ctx, "editar_valor");
  const nombre = limpiarTexto(d.nombre, MAX_NOMBRE) ?? "";
  let grupoId: string | null = null;
  let parentId: string | null = null;
  if (typeof d.parentId === "string") {
    const padre = await elemento(ctx, id(d, "parentId"));
    if (padre.parentId) throw new ErrorTablero(400, "Un subelemento no puede tener subelementos");
    exigir(ctx, "editar_valor", { elemento: padre });
    parentId = padre.id;
  } else {
    grupoId = id(d, "grupoId");
    if (!(await grupos(ctx)).some((g) => g.id === grupoId)) throw new ErrorTablero(404, "El grupo ya no existe");
  }
  const nivel = parentId ? "sub" : "item";
  const hermanos = unwrap(await (parentId
    ? db().from("elementos").select("orden").eq("parent_id", parentId)
    : db().from("elementos").select("orden").eq("grupo_id", grupoId!).is("parent_id", null))) ?? [];
  // Con "solo lo mío", quien lo crea queda de responsable (si no, dejaría de verlo).
  const regla = reglaQueAplica(ctx.acceso.usuario, ctx.tablero, ctx.acceso.reglas);
  const cols = await columnas(ctx);
  const soloLoMio = !!regla?.soloLoMio && !ctx.acceso.usuario.esAdmin;
  const valores: Record<string, unknown> = soloLoMio ? valoresIniciales(cols, nivel, ctx.acceso.usuario.personaId) : {};
  const colResp = cols.find((x) => x.nivel === nivel && x.rol === "responsable");
  // Los valores que trae el formulario de alta: cada uno validado y con el permiso de SU columna.
  const delFormulario = nivel === "item" && d.valores && typeof d.valores === "object" && !Array.isArray(d.valores) ? (d.valores as Record<string, unknown>) : {};
  for (const [columnaId, bruto] of Object.entries(delFormulario)) {
    const c = cols.find((x) => x.id === columnaId && x.nivel === nivel);
    if (!c) throw new ErrorTablero(400, "Una de las columnas ya no existe");
    if (!esEditable(c.tipo)) throw new ErrorTablero(400, esCalculado(c.tipo) ? "Esa columna se calcula sola" : "Esa columna la llena la app");
    if (nuevaFechaConAprobacion(ctx.tablero, c)) throw new ErrorTablero(409, MENSAJE_NUEVA_FECHA_CON_APROBACION);
    exigir(ctx, "editar_valor", { columna: c });
    const v = validarValor(c, bruto);
    if (v === undefined) throw new ErrorTablero(400, "Tipo de columna desconocido");
    if (v !== null) valores[c.id] = v;
  }
  // Con «solo lo mío», quien lo crea sigue de responsable aunque el formulario ponga a otra persona (si no, dejaría de verlo).
  const personaId = ctx.acceso.usuario.personaId;
  if (soloLoMio && personaId && colResp) {
    const elegidos = Array.isArray(valores[colResp.id]) ? (valores[colResp.id] as string[]) : [];
    valores[colResp.id] = validarValor(colResp, [personaId, ...elegidos.filter((x) => x !== personaId)]) ?? [personaId];
  }
  // Columnas que llena la app: ID automático (siguiente número) y fecha de creación.
  for (const c of cols.filter((x) => x.nivel === nivel)) {
    if (c.tipo === "creacion") valores[c.id] = marcaCreacion();
    if (c.tipo === "autonumero") {
      // Un solo contador para las columnas con el mismo prefijo (el «ID» de items y de subelementos de un
      // proyecto, ver dominio/id-elemento.ts): un hito y un entregable nunca comparten número.
      const validar = (x: { config: unknown }) => tipoColumna("autonumero")!.config.validar(x.config) as ConfigAutonumero;
      const config = validar(c);
      const hermanas = cols.filter((x) => x.tipo === "autonumero" && validar(x).prefijo === config.prefijo).map((x) => x.id);
      const usados = await selectAll<{ valores: Json }>((desde, hasta) =>
        db().from("elementos").select("valores").eq("tablero_id", ctx.tablero.id).order("id").range(desde, hasta));
      valores[c.id] = siguienteAutonumero(config,
        usados.flatMap((u) => hermanas.map((h) => (u.valores as Record<string, unknown> | null)?.[h])));
    }
  }
  // Responsables = lo que dice la columna con rol «responsable» (la columna es uuid[]: no cualquier valor sirve).
  const resp = colResp ? valores[colResp.id] : undefined;
  const responsables = Array.isArray(resp) ? (resp as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const nuevo = unwrap(await db().from("elementos").insert({
    tablero_id: ctx.tablero.id, grupo_id: grupoId, parent_id: parentId, nombre, orden: siguienteOrden(hermanos),
    valores: valores as Json, responsables, creado_por: ctx.me.uid,
  }).select("id").single())!;
  await historial(ctx, nuevo.id, "creado", null, { nombre });
  return { id: nuevo.id };
}

// ── Operaciones ──────────────────────────────────────────────────────────────

const OPERACIONES: OperacionDef[] = [
  // Tablero
  {
    clave: "tablero.editar",
    async ejecutar(ctx, d) {
      const cambios: Partial<Tables<"tableros">> = {};
      if ("categoria" in d) { exigir(ctx, "administrar"); cambios.categoria = categoriaValida(d.categoria); }
      else exigir(ctx, "editar_estructura");
      if ("nombre" in d) {
        const n = limpiarTexto(d.nombre, MAX_NOMBRE);
        if (!n) throw new ErrorTablero(400, "El tablero necesita un nombre");
        cambios.nombre = n;
      }
      if ("codigo" in d) cambios.codigo = limpiarTexto(d.codigo, 30);
      if ("descripcion" in d) cambios.descripcion = limpiarTexto(d.descripcion, 1000);
      unwrap(await db().from("tableros").update({ ...cambios, actualizado_at: ahora() }).eq("id", ctx.tablero.id));
    },
  },
  // Costos de software del proyecto (popup del Plan Cost, arriba del tablero): se manda la lista completa. Los edita quien puede
  // editar todo el tablero (no quien solo ve «lo suyo»), como «Datos faltantes».
  {
    clave: "costos_software.guardar",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_valor");
      if (!ctx.acceso.usuario.esAdmin && reglaQueAplica(ctx.acceso.usuario, ctx.tablero, ctx.acceso.reglas)?.soloLoMio) {
        throw new ErrorTablero(403, "Solo quien edita todo el tablero puede cambiar los costos de software");
      }
      const { antes, despues } = await guardarCostosSoftware(ctx.tablero.id, d.lineas, ctx.me.email);
      await historial(ctx, null, "costos_software", antes, despues);
      await tocarTablero(ctx);
      return { costosSoftware: despues };
    },
  },
  // Fecha de inicio DEL PROYECTO (vuelve 2026-12-28 como DATO, en todo tablero de proyecto sea cual sea su plantilla o Clase): solo se guarda y se
  // muestra arriba del tablero; NO mueve el CPM (el CPM automático se retiró el 2026-12-21). `fechaInicio: null` la quita. La cambia quien puede
  // editar todo el tablero (el Admin, el PM en su proyecto), igual que los costos de software; no quien solo ve «lo suyo».
  {
    clave: "tablero.fecha_inicio",
    async ejecutar(ctx, d) {
      if (ctx.tablero.categoria !== "proyecto") throw new ErrorTablero(400, "La fecha de inicio es de los tableros de proyecto");
      exigir(ctx, "editar_valor");
      if (!ctx.acceso.usuario.esAdmin && reglaQueAplica(ctx.acceso.usuario, ctx.tablero, ctx.acceso.reglas)?.soloLoMio) {
        throw new ErrorTablero(403, "Solo quien edita todo el tablero puede cambiar la fecha de inicio del proyecto");
      }
      const nueva = d.fechaInicio === null ? null : d.fechaInicio;
      if (nueva !== null && !fechaInicioValida(nueva)) throw new ErrorTablero(400, "La fecha de inicio no es válida");
      const antes = ctx.tablero.fechaInicio ?? null;
      if (antes === nueva) return { fechaInicio: nueva };
      unwrap(await db().from("tableros").update({ fecha_inicio: nueva, actualizado_at: ahora() }).eq("id", ctx.tablero.id));
      await historial(ctx, null, "fecha_inicio", antes, nueva);
      return { fechaInicio: nueva };
    },
  },
  // «Prioridad GG» puesta a mano (2026-12-29): liga el proyecto a una prioridad del tablero Estrategia cuando no llega a una por su iniciativa
  // (la pantalla solo ofrece el ✎ en ese caso). Solo la lee /prioridades. `estrategiaId: null` la quita. La cambia quien cambia la fecha de inicio.
  {
    clave: "tablero.estrategia",
    async ejecutar(ctx, d) {
      if (ctx.tablero.categoria !== "proyecto") throw new ErrorTablero(400, "La prioridad se liga a los tableros de proyecto");
      exigir(ctx, "editar_valor");
      if (!ctx.acceso.usuario.esAdmin && reglaQueAplica(ctx.acceso.usuario, ctx.tablero, ctx.acceso.reglas)?.soloLoMio) {
        throw new ErrorTablero(403, "Solo quien edita todo el tablero puede ligar el proyecto a una prioridad");
      }
      const nueva = d.estrategiaId === null ? null : id(d, "estrategiaId");
      if (nueva !== null && !(await esPrioridad(nueva))) throw new ErrorTablero(400, "Esa prioridad no existe en el tablero Estrategia");
      const antes = ctx.tablero.estrategiaId ?? null;
      if (antes === nueva) return { estrategiaId: nueva };
      unwrap(await db().from("tableros").update({ estrategia_id: nueva, actualizado_at: ahora() }).eq("id", ctx.tablero.id));
      await historial(ctx, null, "estrategia", antes, nueva);
      return { estrategiaId: nueva };
    },
  },
  {
    clave: "tablero.archivar",
    async ejecutar(ctx) {
      exigir(ctx, "administrar");
      unwrap(await db().from("tableros").update({ archivado_at: ahora() }).eq("id", ctx.tablero.id));
      await historial(ctx, null, "archivado", null, { tablero: ctx.tablero.nombre });
    },
  },
  // Archivar DE LA LISTA (2026-12-21): un Admin lo saca de la lista de /tableros para dejar solo los que se trabajan hoy. No es
  // «tablero.archivar» (ese lo saca también del dashboard y las métricas): este solo lo oculta de la lista; sigue contando en todo.
  {
    clave: "tablero.ocultar",
    async ejecutar(ctx, d) {
      if (!ctx.acceso.usuario.esAdmin) throw new ErrorTablero(403, "Solo un Admin archiva o desarchiva tableros de la lista");
      if (typeof d.oculto !== "boolean") throw new ErrorTablero(400, "Falta oculto");
      const antes = ctx.tablero.ocultoAt ?? null;
      const despues = d.oculto ? (antes ?? ahora()) : null;
      if (antes === despues) return { ocultoAt: despues };
      unwrap(await db().from("tableros").update({ oculto_at: despues }).eq("id", ctx.tablero.id));
      await historial(ctx, null, "oculto_de_la_lista", antes, despues);
      return { ocultoAt: despues };
    },
  },

  {
    clave: "tablero.guardar_plantilla",
    async ejecutar(ctx, d) {
      exigir(ctx, "administrar");
      if (!ctx.me.uid || !tieneAccionTableros(ctx.me.permissions, "plantillas_administrar")) throw new ErrorTablero(403, "No puedes administrar plantillas");
      const completo = await leerTablero(ctx.tablero.id, ctx.acceso);
      if (!completo) throw new ErrorTablero(404, "Tablero no encontrado");
      return { id: await guardarComoPlantilla(completo, d, { uid: ctx.me.uid }) };
    },
  },

  // Actualizar a la plantilla más reciente (opcional): solo AGREGA lo que la plantilla tiene y el tablero no; no borra ni cambia nada de lo que hay,
  // salvo acomodar columnas y pasos de los entregables en el orden de la plantilla y llenar la Fase vacía de un paso (2026-12-30).
  {
    clave: "tablero.plantilla_revisar",
    async ejecutar(ctx) {
      exigir(ctx, "editar_estructura");
      return await revisarActualizacion(ctx.tablero);
    },
  },
  {
    clave: "tablero.plantilla_actualizar",
    async ejecutar(ctx) {
      exigir(ctx, "editar_estructura");
      const r = await aplicarActualizacion(ctx.tablero, ctx.me);
      if (!r.resumen.vacio) {
        await historial(ctx, null, "plantilla_actualizada", null, {
          plantilla: r.plantilla.nombre, version: r.plantilla.version, grupos: r.resumen.grupos, gruposRenombrados: r.resumen.gruposRenombrados,
          columnas: r.resumen.columnas.map((c) => c.titulo),
          roles: r.resumen.roles.map((x) => x.titulo), items: r.resumen.items, subelementos: r.resumen.subelementos,
          pasos: r.resumen.pasos.map((x) => x.entregable),
        });
      }
      return { plantilla: r.plantilla, resumen: r.resumen };
    },
  },

  // Grupos
  {
    clave: "grupo.crear",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const lista = await grupos(ctx);
      unwrap(await db().from("tablero_grupos").insert({
        tablero_id: ctx.tablero.id,
        titulo: limpiarTexto(d.titulo, MAX_TITULO) ?? "Nuevo grupo",
        color: COLORES_GRUPO[lista.length % COLORES_GRUPO.length],
        orden: siguienteOrden(lista),
      }));
      await tocarTablero(ctx);
    },
  },
  {
    clave: "grupo.editar",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const grupoId = id(d, "grupoId");
      const cambios: Partial<Tables<"tablero_grupos">> = {};
      if ("titulo" in d) {
        const t = limpiarTexto(d.titulo, MAX_TITULO);
        if (!t) throw new ErrorTablero(400, "El grupo necesita un título");
        cambios.titulo = t;
      }
      if ("color" in d) cambios.color = typeof d.color === "string" && /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : null;
      if ("fase" in d) cambios.fase = (FASES_VALOR as readonly unknown[]).includes(d.fase) ? (d.fase as string) : null;
      const r = unwrap(await db().from("tablero_grupos").update(cambios).eq("id", grupoId).eq("tablero_id", ctx.tablero.id).select("id"));
      if (!r?.length) throw new ErrorTablero(404, "El grupo ya no existe");
      await tocarTablero(ctx);
    },
  },
  {
    clave: "grupo.mover",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const lista = await grupos(ctx);
      const g = lista.find((x) => x.id === id(d, "grupoId"));
      const otro = g && vecino(lista, g.id, direccion(d));
      if (g && otro) await intercambiar("tablero_grupos", g, otro);
    },
  },
  {
    clave: "grupo.archivar",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const grupoId = id(d, "grupoId");
      const lista = await grupos(ctx);
      if (!lista.some((g) => g.id === grupoId)) throw new ErrorTablero(404, "El grupo ya no existe");
      if (lista.length === 1) throw new ErrorTablero(400, "El tablero necesita al menos un grupo");
      const t = ahora();
      // Sus items y los subitems de esos items se archivan con él.
      const filas = unwrap(await db().from("elementos").select("id").eq("grupo_id", grupoId).is("archivado_at", null)) ?? [];
      const items = filas.map((x) => x.id);
      if (items.length) {
        unwrap(await db().from("elementos").update({ archivado_at: t }).in("parent_id", items).is("archivado_at", null));
        unwrap(await db().from("elementos").update({ archivado_at: t }).in("id", items));
      }
      unwrap(await db().from("tablero_grupos").update({ archivado_at: t }).eq("id", grupoId));
      await tocarTablero(ctx);
    },
  },

  // Columnas
  {
    clave: "columna.crear",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const nueva = normalizarColumnaNueva(d);
      if (!nueva) throw new ErrorTablero(400, "La columna necesita título y tipo");
      const existentes = await columnas(ctx);
      const error = errorColumna(nueva, existentes) ?? await errorConfigEspecial(nueva.tipo, nueva.nivel, nueva.config, existentes);
      if (error) throw new ErrorTablero(400, error);
      unwrap(await db().from("tablero_columnas").insert({
        tablero_id: ctx.tablero.id, nivel: nueva.nivel, titulo: nueva.titulo, tipo: nueva.tipo, rol: nueva.rol,
        config: nueva.config as Json, orden: siguienteOrden(existentes.filter((c) => c.nivel === nueva.nivel)),
      }));
      if (nueva.rol === "responsable") await recalcularResponsables(ctx);
      await tocarTablero(ctx);
    },
  },
  {
    clave: "columna.editar",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const existentes = await columnas(ctx);
      const c = existentes.find((x) => x.id === id(d, "columnaId"));
      if (!c) throw new ErrorTablero(404, "La columna ya no existe");
      const tipo = tipoColumna(c.tipo);
      const cambios: Partial<Tables<"tablero_columnas">> = {};
      if ("titulo" in d) {
        const t = limpiarTexto(d.titulo, MAX_TITULO);
        if (!t) throw new ErrorTablero(400, "La columna necesita un título");
        cambios.titulo = t;
      }
      const config = "config" in d && tipo ? tipo.config.validar(d.config) : c.config;
      if ("config" in d) {
        const error = await errorConfigEspecial(c.tipo, c.nivel, config, existentes, c.id);
        if (error) throw new ErrorTablero(400, error);
        cambios.config = config as Json;
      }
      const rol = "rol" in d ? (typeof d.rol === "string" && d.rol ? d.rol : null) : c.rol;
      const errorRol = errorColumna({ ...c, rol, config }, existentes);
      if (errorRol) throw new ErrorTablero(400, errorRol);
      if ("rol" in d) cambios.rol = rol;
      if ("oculta" in d) cambios.oculta = d.oculta === true;
      if ("ancho" in d) cambios.ancho = typeof d.ancho === "number" ? Math.min(600, Math.max(60, Math.round(d.ancho))) : null;
      unwrap(await db().from("tablero_columnas").update(cambios).eq("id", c.id));
      if ("rol" in cambios && (c.rol === "responsable" || cambios.rol === "responsable")) await recalcularResponsables(ctx);
      await tocarTablero(ctx);
    },
  },
  {
    clave: "columna.mover",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const c = await columna(ctx, id(d, "columnaId"));
      const mismas = (await columnas(ctx)).filter((x) => x.nivel === c.nivel);
      const otra = vecino(mismas, c.id, direccion(d));
      if (otra) await intercambiar("tablero_columnas", c, otra);
    },
  },
  {
    clave: "columna.archivar",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const c = await columna(ctx, id(d, "columnaId"));
      unwrap(await db().from("tablero_columnas").update({ archivada_at: ahora() }).eq("id", c.id));
      if (c.rol === "responsable") await recalcularResponsables(ctx);
      await tocarTablero(ctx);
    },
  },

  // Elementos
  {
    clave: "elemento.crear",
    async ejecutar(ctx, d) {
      return await crearElemento(ctx, d);
    },
  },
  // Pasos de un ENTREGABLE (solo en tableros creados desde una plantilla): al elegir el Tipo «Entregable» en un item, la pantalla pregunta su PAQUETE
  // (`paquete`: «desarrollo», «innovacion» —2026-12-28: lista propia, nació de los 3 pasos del prototipo + los de desarrollo— u «otro») y llama a esta op, que le agrega como
  // subelementos los pasos de ese paquete en la plantilla (dominio/pasos-entregable.ts). Sigue aceptando el formato de antes (`desarrollo: false` = «Otro»).
  // Después se reordenan y se les agregan otros como a cualquier subelemento. Un item que ya tiene subelementos no se toca.
  // Desarrollo e Innovación, además, agregan un subelemento con el nombre del entregable bajo cada item de Cierre de `ITEMS_CIERRE_ENTREGABLE` (si el tablero los tiene).
  {
    clave: "entregable.pasos",
    async ejecutar(ctx, d) {
      const item = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: item });
      if (!ctx.tablero.plantillaId) throw new ErrorTablero(409, "«Entregable» solo está en los tableros creados desde una plantilla.");
      if (item.parentId) throw new ErrorTablero(400, "Solo un elemento (no un subelemento) puede ser un entregable");
      const existentes = unwrap(await db().from("elementos").select("id").eq("parent_id", item.id).is("archivado_at", null)) ?? [];
      if (existentes.length) throw new ErrorTablero(409, "El entregable ya tiene subelementos");
      // «Otro» (no es de desarrollo ni de innovación) lleva su propia lista (por defecto, «Lecciones aprendidas con el equipo»).
      const paquete = paqueteDe(d);
      if (!paquete) throw new ErrorTablero(400, "Paquete de entregable desconocido");
      const listas = await pasosDelTablero(ctx.tablero);
      const pasos = listas[paquete];
      // La columna «Fase» de los subelementos (lista sin rol; si el tablero no la tiene, los pasos nacen sin fase).
      const colFase = (await columnas(ctx)).find(esColumnaFase);
      const opcionesFase = new Set(((colFase?.config as { opciones?: { id: unknown }[] } | null)?.opciones ?? []).map((o) => String(o.id)));
      // El Responsable de cada paso: un rol del proyecto (PM, CKU) o una persona fija del Directorio (por su nombre). Sin columna Responsable, nacen sin él.
      const colResp = (await columnas(ctx)).find((c) => c.nivel === "sub" && c.rol === "responsable" && c.tipo === "persona");
      const roles = colResp && pasos.some((p) => p.rol) ? await rolesDelProyecto(ctx.tablero).catch(() => null) : null;
      const directorio = colResp && pasos.some((p) => p.persona && !p.rol) ? await listarPersonasCorto() : [];
      // Los items del grupo «Cierre» que miden el beneficio de cada entregable de desarrollo o innovación (Beneficio confirmado mes 1, Reporte de beneficio): cada uno recibe
      // un subelemento con el NOMBRE del entregable. Se buscan por nombre; el tablero que no los tenga no recibe nada. Un entregable «Otro» no los usa.
      let destinosCierre: { item: { id: string }; paso: PasoEntregable }[] = [];
      if (midePorCierre(paquete)) {
        const items = unwrap(await db().from("elementos").select("id, nombre").eq("tablero_id", ctx.tablero.id).is("parent_id", null).is("archivado_at", null)) ?? [];
        destinosCierre = ITEMS_CIERRE_ENTREGABLE.flatMap((paso) => {
          const destino = items.find((x) => claveNombre(x.nombre) === claveNombre(paso.nombre));
          return destino ? [{ item: destino, paso }] : [];
        });
      }
      const rolesCierre = colResp && destinosCierre.some((x) => x.paso.rol) && !roles ? await rolesDelProyecto(ctx.tablero).catch(() => null) : roles;
      const directorioCierre = colResp && destinosCierre.some((x) => x.paso.persona && !x.paso.rol) && !directorio.length ? await listarPersonasCorto() : directorio;
      const creados: string[] = [];
      // Crea un subelemento bajo `padreId` con su fase y su responsable (rol del proyecto o persona del Directorio).
      const crearPaso = async (padreId: string, nombre: string, paso: PasoEntregable, rolesDe: PersonasPorRol | null, personasDe: typeof directorio) => {
        const nuevo = await crearElemento(ctx, { nombre, parentId: padreId }); // de uno en uno: el ID automático sube en orden
        creados.push(nuevo.id);
        const hijo = await elemento(ctx, nuevo.id);
        if (colFase && paso.fase && opcionesFase.has(paso.fase)) await escribirValor(ctx, hijo, colFase, [paso.fase]);
        if (!colResp) return;
        if (paso.rol) await marcarRol(ctx, hijo, colResp, paso.rol, rolesDe);
        else if (paso.persona) {
          const persona = personasDe.find((x) => x.activo && claveNombre(x.nombre) === claveNombre(paso.persona!));
          if (persona) await escribirValor(ctx, hijo, colResp, [persona.id]);
        }
      };
      try {
        for (const paso of pasos) await crearPaso(item.id, paso.nombre, paso, roles, directorio);
        for (const { item: destino, paso } of destinosCierre) await crearPaso(destino.id, item.nombre, paso, rolesCierre, directorioCierre);
      } catch (e) {
        // No dejar el entregable a medias: se archivan los pasos que alcanzaron a crearse y se avisa del error.
        for (const sid of creados) await archivarElemento(ctx, await elemento(ctx, sid)).catch(() => {});
        throw e;
      }
      await historial(ctx, item.id, "entregable", null, { desarrollo: paquete !== "otro", paquete, pasos: pasos.length, cierre: destinosCierre.length });
      return { id: item.id, pasos: pasos.length, cierre: destinosCierre.length };
    },
  },
  // Cambia el lugar de un elemento entre sus hermanos (los subelementos de un item, o los items de un grupo): una posición arriba o abajo.
  // Los hermanos se ordenan igual que en pantalla (porOrden: orden y, si empatan, id): así la flecha mueve con el vecino que se ve.
  {
    clave: "elemento.reordenar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e });
      const dir = direccion(d);
      const hermanos = unwrap(await (e.parentId
        ? db().from("elementos").select("id, orden").eq("parent_id", e.parentId).is("archivado_at", null)
        : db().from("elementos").select("id, orden").eq("grupo_id", e.grupoId!).is("parent_id", null).is("archivado_at", null))) ?? [];
      const lista = hermanos.sort(porOrden);
      const i = lista.findIndex((x) => x.id === e.id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= lista.length) return;
      [lista[i], lista[j]] = [lista[j], lista[i]];
      // Se renumera todo (0,1,2…): así un empate de orden no deja el cambio sin efecto.
      for (const [n, x] of lista.entries()) if (x.orden !== n) unwrap(await db().from("elementos").update({ orden: n }).eq("id", x.id));
      await tocarTablero(ctx);
    },
  },
  // Arrastrar para reordenar (2026-12-28; reemplaza a las flechas ↑↓ en pantalla): deja el elemento en `posicion` (0 = primero) entre sus
  // hermanos —los subelementos de su item, o los items de su grupo—, en el orden de la pantalla (porOrden), y renumera 0, 1, 2… Solo cambia
  // de lugar: no lo pasa a otro grupo ni a otro item (eso es «Mover a» / elemento.mover).
  {
    clave: "elemento.colocar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e });
      if (typeof d.posicion !== "number" || !Number.isInteger(d.posicion) || d.posicion < 0) throw new ErrorTablero(400, "Posición inválida");
      const hermanos = unwrap(await (e.parentId
        ? db().from("elementos").select("id, orden").eq("parent_id", e.parentId).is("archivado_at", null)
        : db().from("elementos").select("id, orden").eq("grupo_id", e.grupoId!).is("parent_id", null).is("archivado_at", null))) ?? [];
      const cambios = renumerar(moverA(hermanos.sort(porOrden), e.id, d.posicion));
      if (!cambios.length) return;
      await Promise.all(cambios.map(async (x) => unwrap(await db().from("elementos").update({ orden: x.orden }).eq("id", x.id))));
      await tocarTablero(ctx);
    },
  },
  {
    clave: "elemento.renombrar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e, columna: { id: "nombre", rol: "nombre" } });
      const nombre = limpiarTexto(d.nombre, MAX_NOMBRE) ?? "";
      if (nombre === e.nombre) return;
      unwrap(await db().from("elementos").update({ nombre, actualizado_at: ahora() }).eq("id", e.id));
      await historial(ctx, e.id, "nombre", e.nombre, nombre);
    },
  },
  {
    clave: "elemento.mover",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e });
      if (e.parentId) throw new ErrorTablero(400, "Los subelementos se mueven con su elemento");
      const grupoId = id(d, "grupoId");
      const lista = await grupos(ctx);
      const destino = lista.find((g) => g.id === grupoId);
      if (!destino) throw new ErrorTablero(404, "El grupo ya no existe");
      if (grupoId === e.grupoId) return;
      const hermanos = unwrap(await db().from("elementos").select("orden").eq("grupo_id", grupoId).is("parent_id", null)) ?? [];
      unwrap(await db().from("elementos").update({ grupo_id: grupoId, orden: siguienteOrden(hermanos), actualizado_at: ahora() }).eq("id", e.id));
      await historial(ctx, e.id, "movido", lista.find((g) => g.id === e.grupoId)?.titulo ?? null, destino.titulo);
    },
  },
  {
    clave: "elemento.archivar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e });
      soloAdminElimina(ctx, e);
      await archivarElemento(ctx, e);
      // Sin ese subelemento, el CPM calculado de su elemento puede cambiar (datos/cpm-calculado.ts).
      if (e.parentId) return { tambien: await cpmDelPadre(ctx, e.parentId) };
    },
  },
  // Iniciativas: «Eliminar» (solo un Admin). Es el archivado de siempre: la iniciativa y sus subelementos dejan de verse en toda la app, pero
  // sus datos, su bitácora y su historial se conservan (se puede recuperar). Las que vienen de Monday se eliminan en Monday.
  {
    clave: "iniciativa.eliminar",
    async ejecutar(ctx, d) {
      if (ctx.tablero.categoria !== "iniciativas") throw new ErrorTablero(400, "Esta acción es de las iniciativas");
      const e = await elemento(ctx, id(d, "elementoId"));
      if (e.parentId) throw new ErrorTablero(400, "Solo se eliminan iniciativas");
      soloAdminElimina(ctx, e);
      await archivarElemento(ctx, e);
    },
  },
  {
    clave: "valor.cambiar",
    async ejecutar(ctx, d) {
      // La operación más usada (cada celda que se edita): el elemento y la columna se leen a la vez (los ids se validan antes).
      const elementoId = id(d, "elementoId"), columnaId = id(d, "columnaId");
      const [e, c] = await Promise.all([elemento(ctx, elementoId), columna(ctx, columnaId)]);
      const valor = await escribirValor(ctx, e, c, d.valor);
      // Elegir a mano al Responsable de un elemento marcado con un rol lo saca del rol (si no, «Reasignar roles» le pisaría lo que eligieron).
      // Cambiar solo a los secundarios no lo saca del rol: solo cuenta el principal.
      if (c.rol === "responsable" && e.responsableRol && cambioElPrincipal(e.valores[c.id], valor)) unwrap(await db().from("elementos").update({ responsable_rol: null }).eq("id", e.id));
      // Al ponerle Done, el que sigue arranca solo («Working on it»): la pantalla recibe esos cambios en `tambien`. Si el item es un
      // acuerdo de Prioridades C807 (2026-12-30, datos/acuerdos-tablero.ts), el acuerdo queda cumplido.
      const hecho = conReglasDeStatus(ctx.tablero) && pasaAHecho(c, e.valores[c.id], valor);
      const [tambien] = hecho
        ? await Promise.all([arrancarSiguiente(ctx, e), e.parentId ? null : cumplirAcuerdoDeElemento(e.id, ctx.me)])
        : [[] as CambioAutomatico[]];
      // El CPM de un subelemento cambia el de su elemento, que se calcula de ellos (2026-12-30, datos/cpm-calculado.ts).
      if (e.parentId && c.rol === "plan" && c.tipo === "timeline") tambien.push(...await cpmDelPadre(ctx, e.parentId));
      return { valor, tambien };
    },
  },

  // New Limit Date con aprobación del Sponsor (2026-12-11): en un proyecto de la app la celda no se escribe; se solicita (fecha, razón,
  // responsable del atraso) y la escribe la aprobación. Ver datos/nueva-fecha.ts y dominio/nueva-fecha.ts.
  {
    clave: "nueva_fecha.solicitar",
    async ejecutar(ctx, d) {
      const elementoId = id(d, "elementoId"), columnaId = id(d, "columnaId");
      const [e, c] = await Promise.all([elemento(ctx, elementoId), columna(ctx, columnaId)]);
      if (!nuevaFechaConAprobacion(ctx.tablero, c)) throw new ErrorTablero(400, "Esa columna no pide aprobación");
      if (c.nivel !== (e.parentId ? "sub" : "item")) throw new ErrorTablero(400, "La columna no es de ese nivel");
      exigir(ctx, "editar_valor", { elemento: e, columna: c });
      const { datos, errores } = leerSolicitud(d, e.valores[c.id]);
      if (!datos) throw new ErrorTablero(400, errores.join(" · "));
      const quien = { email: ctx.me.email, nombre: ctx.me.displayName || ctx.me.email, uid: ctx.me.uid };
      return await crearSolicitud({ tablero: ctx.tablero, elemento: e, columna: c, datos, quien });
    },
  },
  {
    clave: "nueva_fecha.cancelar",
    async ejecutar(ctx, d) {
      const s = unwrap(await db().from("tablero_solicitudes_fecha").select("elemento_id, columna_id").eq("id", id(d, "solicitudId")).eq("tablero_id", ctx.tablero.id).maybeSingle());
      if (!s) throw new ErrorTablero(404, "Esa solicitud ya no existe");
      exigir(ctx, "editar_valor", { elemento: await elemento(ctx, s.elemento_id), columna: await columna(ctx, s.columna_id) });
      const quien = { email: ctx.me.email, nombre: ctx.me.displayName || ctx.me.email, uid: ctx.me.uid };
      return { solicitud: await cancelarSolicitud(id(d, "solicitudId"), ctx.tablero.id, quien) };
    },
  },
  {
    // Aprobar o rechazar desde el popup de la celda (lo mismo que el botón de Chat o la página /aprobaciones): solo un aprobador o un Admin.
    clave: "nueva_fecha.resolver",
    async ejecutar(ctx, d) {
      if (d.decision !== "aprobar" && d.decision !== "rechazar") throw new ErrorTablero(400, "Decisión inválida");
      const quien = { email: ctx.me.email, nombre: ctx.me.displayName || ctx.me.email, uid: ctx.me.uid, esAdmin: ctx.acceso.usuario.esAdmin };
      const solicitud = await resolverSolicitud({ id: id(d, "solicitudId"), decision: d.decision, motivo: d.motivo, comentario: d.comentario, quien, via: "app", tableroId: ctx.tablero.id });
      return { solicitud };
    },
  },

  // Medición por item (2026-12-11): el rol al que le cuenta el atraso de un item o subitem (PM, CKU, Sponsor o Desarrollador + `detalle`, qué otro
  // desarrollo lo afectó; null = sin elegir, cuenta al PM).
  // Sin New Limit Date lo elige el PM directamente, sin aprobación. Con una New Limit Date en el elemento ya lo fijó la aprobación del Sponsor
  // (datos/nueva-fecha.ts) y no se cambia aquí.
  {
    clave: "elemento.atraso_rol",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      if (!seMidePorItem(ctx.tablero)) throw new ErrorTablero(400, "Solo los proyectos de la app creados desde una iniciativa se miden por item");
      const cols = await columnas(ctx);
      const nivel = e.parentId ? "sub" : "item";
      const colResp = cols.find((c) => c.nivel === nivel && c.rol === "responsable" && c.tipo === "persona");
      const colNueva = cols.find((c) => c.nivel === nivel && c.rol === "nueva_fecha_limite");
      if (!colResp) throw new ErrorTablero(400, "El tablero no tiene una columna Responsable (de personas) en este nivel");
      exigir(ctx, "editar_valor", { elemento: e, columna: colResp });
      if (colNueva && fechaValida(e.valores[colNueva.id])) {
        throw new ErrorTablero(409, "Este elemento tiene una New Limit Date: su responsable del atraso lo definió la aprobación del Sponsor");
      }
      const rol = d.rol === null || d.rol === undefined || d.rol === "" ? null : d.rol;
      if (rol !== null && !esRolAtraso(rol)) throw new ErrorTablero(400, "Ese rol no existe (PM, CKU, Sponsor o Desarrollador)");
      // «Desarrollador» (2026-12-17) pide el texto de qué otro desarrollo afectó a este; con los demás roles se borra.
      const detalle = pideDetalle(rol) ? leerDetalle(d.detalle) : null;
      if (pideDetalle(rol) && !detalle) throw new ErrorTablero(400, MENSAJE_DETALLE);
      unwrap(await db().from("elementos").update({ atraso_rol: rol, atraso_detalle: detalle }).eq("id", e.id));
      if ((e.atrasoRol ?? null) !== rol) await historial(ctx, e.id, "atraso_rol", e.atrasoRol ?? null, rol);
      if ((e.atrasoDetalle ?? null) !== detalle) await historial(ctx, e.id, "atraso_detalle", e.atrasoDetalle ?? null, detalle);
      await tocarTablero(ctx);
      return { rol, detalle };
    },
  },

  // Responsable por ROL (2026-12-11): el elemento queda marcado con el rol («pm» | «cku»; null = quitarlo) y, si el proyecto nació de una iniciativa,
  // su Responsable pasa a ser la persona de ese rol. Si no hay persona (o el proyecto no tiene iniciativa), queda marcado y se llena con «Reasignar roles».
  {
    clave: "elemento.rol_responsable",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      const col = (await columnas(ctx)).find((c) => c.nivel === (e.parentId ? "sub" : "item") && c.rol === "responsable" && c.tipo === "persona");
      if (!col) throw new ErrorTablero(400, "El tablero no tiene una columna Responsable (de personas) en este nivel");
      exigir(ctx, "editar_valor", { elemento: e, columna: col });
      const rol = d.rol === null || d.rol === undefined || d.rol === "" ? null : d.rol;
      if (rol !== null && !esRolProyecto(rol)) throw new ErrorTablero(400, "Ese rol no existe");
      let asignados: number | null = null;
      if (rol) {
        const n = await marcarRol(ctx, e, col, rol, await rolesDelProyecto(ctx.tablero).catch(() => null));
        asignados = n || null;
      } else {
        unwrap(await db().from("elementos").update({ responsable_rol: null }).eq("id", e.id));
      }
      await historial(ctx, e.id, "responsable_rol", e.responsableRol ?? null, rol);
      await tocarTablero(ctx);
      return { rol, asignados };
    },
  },
  // «Reasignar roles»: pone como Responsable de cada elemento marcado con un rol a la persona que HOY tiene ese rol en la iniciativa del proyecto.
  // Sin `aplicar` solo cuenta lo que cambiaría (la pantalla lo muestra antes de confirmar).
  {
    clave: "proyecto.roles",
    async ejecutar(ctx, d) {
      exigir(ctx, "editar_estructura");
      const roles = await rolesDelProyecto(ctx.tablero);
      const cols = await columnas(ctx);
      const colDe = (nivel: "item" | "sub") => cols.find((c) => c.nivel === nivel && c.rol === "responsable" && c.tipo === "persona");
      const filas = (unwrap(await db().from("elementos").select("*").eq("tablero_id", ctx.tablero.id).not("responsable_rol", "is", null).is("archivado_at", null)) ?? []).map(aElemento);
      const plan = planReasignar(filas.map((e) => {
        const col = colDe(e.parentId ? "sub" : "item");
        return { id: e.id, responsableRol: e.responsableRol ?? null, valorResponsable: col ? e.valores[col.id] : null };
      }), roles);
      const aplicar = d.aplicar === true;
      if (aplicar) {
        const porId = new Map(filas.map((e) => [e.id, e]));
        for (const c of plan.cambios) {
          const e = porId.get(c.elementoId)!;
          const col = colDe(e.parentId ? "sub" : "item");
          if (col) await escribirValor(ctx, e, col, c.personas);
        }
        if (plan.cambios.length) await historial(ctx, null, "roles_reasignados", null, { elementos: plan.cambios.length });
      }
      return { roles, marcados: plan.marcados, cambios: plan.cambios.length, sinPersona: plan.sinPersona, aplicado: aplicar };
    },
  },

  // Iniciativas: «✓ Completar» la acción amarilla del timeline (la Meeting 1, la Meeting 2 o el Plan Futuro): anota su fecha (columna Meet 1 / Meet 2),
  // mueve la etapa (Status) a la de la siguiente acción elegida y deja en el historial QUÉ se completó y CUÁNDO (fecha y hora exactas).
  {
    clave: "iniciativa.completar",
    async ejecutar(ctx, d) {
      if (ctx.tablero.categoria !== "iniciativas") throw new ErrorTablero(400, "Esta acción es de las iniciativas");
      const e = await elemento(ctx, id(d, "elementoId"));
      if (e.parentId) throw new ErrorTablero(400, "Solo las iniciativas se completan");
      const k = columnasNuevaIni(await columnas(ctx));
      const accion = d.accion;
      if (!esAccionCompletable(accion)) throw new ErrorTablero(400, "Esa acción no se completa con el botón");
      // Las reuniones anotan su fecha (Meet 1 / Meet 2); el Plan Futuro no (su columna es la fecha en que se iba a retomar y se conserva) ni Sin Beneficio Definido.
      const esReunion = accion === "Meeting 1" || accion === "Meeting 2";
      const colFecha = accion === "Meeting 1" ? k.meet1 : accion === "Meeting 2" ? k.meet2 : null;
      if (!k.status || (esReunion && !colFecha)) throw new ErrorTablero(400, `Al tablero le faltan las columnas Status${esReunion ? ` y ${accion === "Meeting 2" ? "Meet 2" : "Meet 1"}` : ""}`);
      const config = tipoColumna("status")!.config.validar(k.status.config) as ConfigStatus;
      const actual = e.valores[k.status.id];
      const ahoraIso = ahora();
      const hoyGT = new Date(Date.parse(ahoraIso) - 6 * 3600_000).toISOString().slice(0, 10); // el día en Guatemala (UTC-6)
      const statusActual = typeof actual === "string" ? etiquetaStatus(config, actual)?.texto ?? null : null;
      const plan = planCompletar({
        accion, statusActual, siguiente: d.siguiente,
        fecha: d.fecha, hoy: hoyGT,
      });
      if (!plan.ok) throw new ErrorTablero(409, plan.error);
      // Aprobarla (también volver a aprobar una regresada) pide el Tipo de iniciativa (pedido 2026-12-23).
      if (plan.siguiente === "Aprobada") {
        const falta = faltaParaAprobar(k, (c) => e.valores[c.id]);
        if (falta.length) throw new ErrorTablero(409, `Para aprobarla falta: ${falta.join(", ")}. Llénalo en la pestaña Datos.`);
      }
      // Una Sin Beneficio Definido ya cerrada a mano con «Completar» no se completa ni se aprueba después: no se espera ninguna acción más.
      // (El cierre automático, 5 días hábiles después del 4.º recordatorio, lo oculta la pantalla: depende del registro de envíos.)
      if (accion === "Sin Beneficio Definido") {
        const cierres = unwrap(await db().from("tablero_historial").select("creado_at")
          .eq("tablero_id", ctx.tablero.id).eq("elemento_id", e.id).eq("campo", "accion")
          .filter("despues->>accion", "eq", "Sin Beneficio Definido").filter("despues->>resultado", "eq", "sin-aprobar")
          .order("creado_at", { ascending: false }).limit(1)) ?? [];
        const enEspera = k.espera ? e.valores[k.espera.id] : null;
        const diaCierre = cierres[0] ? new Date(Date.parse(cierres[0].creado_at) - 6 * 3600_000).toISOString().slice(0, 10) : null;
        if (diaCierre && (typeof enEspera !== "string" || diaCierre >= enEspera)) throw new ErrorTablero(409, "Sin Beneficio Definido ya se cerró sin aprobar: no hay más acciones");
      }
      // Sin Beneficio Definido + «Completar» (statusTexto null): se cierra sin aprobar y el Status se queda como está
      const etiqueta = plan.statusTexto ? buscarEtiqueta(config.etiquetas, plan.statusTexto) : undefined;
      if (plan.statusTexto && !etiqueta) throw new ErrorTablero(400, `El Status no tiene la etiqueta «${plan.statusTexto}»`);
      // Además de Meet 1/2 y el Status: Plan Futuro guarda la fecha en que se retoma (de ahí sale el recordatorio de 5 días hábiles) y
      // Sin Beneficio Definido guarda «En Espera» = hoy (de ahí corren los recordatorios de Sin Valor Def: 10 días hábiles, máx. 4).
      // Cerrar Sin Beneficio Definido con «Completar» marca PKU: es la casilla con la que el sistema de recordatorios deja de mandar correos.
      const extra = plan.siguiente === "Plan Futuro" ? { col: k.planFuturo, nombre: "Plan Futuro", valor: plan.fecha as unknown, obligatoria: true }
        : plan.siguiente === "Sin Beneficio Definido" ? { col: k.espera, nombre: "En Espera", valor: hoyGT as unknown, obligatoria: true }
        : plan.siguiente === null ? { col: k.pku, nombre: "PKU", valor: true as unknown, obligatoria: false } : null;
      if (extra?.obligatoria && !extra.col) throw new ErrorTablero(400, `Al tablero le falta la columna ${extra.nombre}`);
      // Primero se revisan los permisos de todas las columnas (nada se escribe a medias por un permiso).
      for (const c of [k.status, ...(colFecha ? [colFecha] : []), ...(extra?.col ? [extra.col] : [])]) {
        exigir(ctx, "editar_valor", { elemento: e, columna: c });
      }
      // En la etapa heredada «Meeting 2» la reunión ya se hizo: se conserva su fecha Meet 2 (solo se anota si no tenía).
      const yaTeniaFecha = !!colFecha && accion === "Meeting 2" && claveNombre(statusActual ?? "") === claveNombre(ETAPA_MEETING2_HECHA)
        && typeof e.valores[colFecha.id] === "string" && !!e.valores[colFecha.id];
      if (colFecha && !yaTeniaFecha) await escribirValor(ctx, e, colFecha, hoyGT);
      if (etiqueta) await escribirValor(ctx, e, k.status, etiqueta.id);
      if (extra?.col) await escribirValor(ctx, e, extra.col, extra.valor);
      await historial(ctx, e.id, "accion", null, plan.siguiente === null
        ? { accion: plan.accion, resultado: "sin-aprobar" }
        : { accion: plan.accion, siguiente: plan.siguiente, ...(plan.fecha ? { fecha: plan.fecha } : {}) });
      return { completadaAt: ahoraIso };
    },
  },

  // Iniciativas APROBADAS: asignar (o corregir) su Clase desde Calidad y Cumplimiento → Aprobadas (2026-12-09). Al aprobarla ya no se pide la
  // Clase: queda en el Status «Aprobada»; aquí un Admin elige una PLANTILLA, que ya trae su Clase. La iniciativa pasa a PM "A" / "B" / "C" (lo que
  // ya entiende todo lo demás) y, si todavía no tiene proyecto, la app CREA el tablero del proyecto desde esa plantilla (fuera de Monday, con el
  // siguiente código PM-0XX), lo enlaza con su «Project ID» y le guarda la Clase: desde ahí se mide como proyecto. Una iniciativa que ya tiene
  // Project ID (un proyecto de Monday) solo cambia su Clase. Se busca por su Ini ID (IN-161). Lo hace quien tiene «Clasificar Proyectos y PML».
  {
    clave: "iniciativa.clasificar",
    async ejecutar(ctx, d) {
      if (ctx.tablero.categoria !== "iniciativas") throw new ErrorTablero(400, "Esta acción es de las iniciativas");
      if (!ctx.acceso.usuario.esAdmin && !ctx.me.permissions.actions.edit_clasificacion) throw new ErrorTablero(403, "No tienes permiso para asignar la Clase");
      const iniId = typeof d.iniId === "string" ? d.iniId.trim() : "";
      if (!iniId || iniId.length > 40) throw new ErrorTablero(400, "Falta el Ini ID");
      const plantillaId = id(d, "plantillaId");
      const { nombre: plantilla, clase } = await claseDePlantilla(plantillaId);
      const cols = await columnas(ctx);
      const k = columnasNuevaIni(cols);
      if (!k.status || !k.iniId) throw new ErrorTablero(400, "Al tablero le faltan las columnas Status e Ini ID");
      const filas = (unwrap(await db().from("elementos").select("*").eq("tablero_id", ctx.tablero.id).is("parent_id", null).is("archivado_at", null)) ?? []).map(aElemento);
      const e = filas.find((x) => textoCelda(k.iniId!, x.valores[k.iniId!.id]) === iniId);
      if (!e) throw new ErrorTablero(404, "No encontré esa iniciativa");
      const config = tipoColumna("status")!.config.validar(k.status.config) as ConfigStatus;
      const actual = e.valores[k.status.id];
      const statusActual = typeof actual === "string" ? etiquetaStatus(config, actual)?.texto ?? null : null;
      const plan = planClasificar({ statusActual, clase });
      if (!plan.ok) throw new ErrorTablero(409, plan.error);
      const etiqueta = buscarEtiqueta(config.etiquetas, plan.statusTexto);
      if (!etiqueta) throw new ErrorTablero(400, `El Status no tiene la etiqueta «${plan.statusTexto}»`);

      // El proyecto: el que ya nació de esta iniciativa, o el de Monday que ya tiene en su Project ID, o uno nuevo desde la plantilla.
      const codigoActual = k.projectId ? textoCelda(k.projectId, e.valores[k.projectId.id]).trim() : "";
      let proyecto = await proyectoDeIniciativa(iniId);
      let creado = false;
      if (!proyecto && !codigoActual) {
        if (!k.projectId) throw new ErrorTablero(400, "Al tablero de Iniciativas le falta la columna «Project ID» para enlazar el proyecto");
        // El código del proyecto lo asigna la app (PM-2701, PM-2702…); solo un Admin puede poner otro que no esté en uso. (No vale `ctx.acceso`: esta
        // operación corre con el acceso del sistema, que siempre es Admin; se mira al usuario.)
        const codigoElegido = typeof d.codigo === "string" ? d.codigo.trim() : "";
        if (codigoElegido && !ctx.me.permissions.actions[ACCION_PUENTE]) throw new ErrorTablero(403, "Solo un Admin puede elegir el código del proyecto");
        proyecto = await crearProyectoDeIniciativa({
          me: ctx.me, iniId, nombre: e.nombre, plantillaId, roles: rolesDeIniciativa(k, e), ...(codigoElegido ? { codigo: codigoElegido } : {}),
          codigosReservados: filas.map((x) => textoCelda(k.projectId!, x.valores[k.projectId!.id])),
        });
        creado = true;
      }
      if (proyecto && !codigoActual && k.projectId) await escribirValor(ctx, e, k.projectId, proyecto.codigo);
      if (proyecto) await saveClase(proyecto.id, clase, ctx.me.email); // la Clase del proyecto: la que mide el EVM y el resto

      await escribirValor(ctx, e, k.status, etiqueta.id);
      await historial(ctx, e.id, "accion", null, {
        accion: "Clasificar", clase: plan.clase, plantilla, ...(proyecto ? { proyecto: proyecto.codigo, proyectoCreado: creado } : {}),
      });
      return { clase: plan.clase, plantilla, proyecto: proyecto ? { ...proyecto, creado } : null };
    },
  },

  // Iniciativas APROBADAS (todavía sin Clase) que un Admin NO aprueba (2026-12-14): «Regresar» → Status «Regresada» (el PM la ve y puede volver a
  // aprobarla) o «Rechazar» → «No aprobada» (cerrada, fuera de toda métrica). El motivo es opcional y queda en el historial. Lo hace quien tiene
  // «Clasificar Proyectos y PML» (la misma puerta que asignar la Clase). Se busca por su Ini ID.
  {
    clave: "iniciativa.revisar",
    async ejecutar(ctx, d) {
      if (ctx.tablero.categoria !== "iniciativas") throw new ErrorTablero(400, "Esta acción es de las iniciativas");
      if (!ctx.acceso.usuario.esAdmin && !ctx.me.permissions.actions.edit_clasificacion) throw new ErrorTablero(403, "No tienes permiso para rechazar o regresar iniciativas");
      const iniId = typeof d.iniId === "string" ? d.iniId.trim() : "";
      if (!iniId || iniId.length > 40) throw new ErrorTablero(400, "Falta el Ini ID");
      const k = columnasNuevaIni(await columnas(ctx));
      if (!k.status || !k.iniId) throw new ErrorTablero(400, "Al tablero le faltan las columnas Status e Ini ID");
      const filas = (unwrap(await db().from("elementos").select("*").eq("tablero_id", ctx.tablero.id).is("parent_id", null).is("archivado_at", null)) ?? []).map(aElemento);
      const e = filas.find((x) => textoCelda(k.iniId!, x.valores[k.iniId!.id]) === iniId);
      if (!e) throw new ErrorTablero(404, "No encontré esa iniciativa");
      const config = tipoColumna("status")!.config.validar(k.status.config) as ConfigStatus;
      const actual = e.valores[k.status.id];
      const statusActual = typeof actual === "string" ? etiquetaStatus(config, actual)?.texto ?? null : null;
      const plan = planRevisar({ statusActual, decision: d.decision, motivo: d.motivo });
      if (!plan.ok) throw new ErrorTablero(409, plan.error);
      const etiqueta = buscarEtiqueta(config.etiquetas, plan.statusTexto);
      if (!etiqueta) throw new ErrorTablero(400, `El Status no tiene la etiqueta «${plan.statusTexto}»`);
      await escribirValor(ctx, e, k.status, etiqueta.id);
      await historial(ctx, e.id, "accion", null, { accion: ACCION_REVISION[plan.decision], ...(plan.motivo ? { motivo: plan.motivo } : {}) });
      return { decision: plan.decision, status: plan.statusTexto };
    },
  },

  // Iniciativas en Plan Futuro: «Cambiar fecha» en el timeline = la fecha en que se retoma (columna Plan Futuro). Por ahora SOLO en esa etapa
  // (pedido del usuario 2026-12-01). El recordatorio (5 días hábiles antes) y la «Próxima acción» se recalculan solos de la columna; el
  // cambio queda en el historial como cualquier otro valor (antes → después).
  {
    clave: "iniciativa.plan_futuro",
    async ejecutar(ctx, d) {
      if (ctx.tablero.categoria !== "iniciativas") throw new ErrorTablero(400, "Esta acción es de las iniciativas");
      const e = await elemento(ctx, id(d, "elementoId"));
      if (e.parentId) throw new ErrorTablero(400, "Solo las iniciativas tienen Plan Futuro");
      const k = columnasNuevaIni(await columnas(ctx));
      if (!k.status || !k.planFuturo) throw new ErrorTablero(400, "Al tablero le faltan las columnas Status y Plan Futuro");
      const config = tipoColumna("status")!.config.validar(k.status.config) as ConfigStatus;
      const actual = e.valores[k.status.id];
      const statusActual = typeof actual === "string" ? etiquetaStatus(config, actual)?.texto ?? null : null;
      const hoyGT = new Date(Date.parse(ahora()) - 6 * 3600_000).toISOString().slice(0, 10); // el día en Guatemala (UTC-6)
      const plan = planCambiarFechaPlanFuturo({ statusActual, fecha: d.fecha, actual: e.valores[k.planFuturo.id], hoy: hoyGT });
      if (!plan.ok) throw new ErrorTablero(409, plan.error);
      return { valor: await escribirValor(ctx, e, k.planFuturo, plan.fecha) };
    },
  },

  // Bitácora (comentarios). Comenta quien puede editar el elemento; edita o borra el autor (o el Admin).
  {
    clave: "comentario.crear",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e });
      // Un comentario puede ir sin texto si trae archivos (los sube el navegador enseguida).
      const texto = normalizarTextoComentario(d.texto) ?? (d.conArchivos === true ? "" : null);
      if (texto === null) throw new ErrorTablero(400, "Escribe el comentario");
      let respuestaA: string | null = null;
      if (d.respuestaA !== undefined && d.respuestaA !== null) {
        const padre = await comentario(ctx, id(d, "respuestaA"));
        if (padre.elemento_id !== e.id) throw new ErrorTablero(400, "Esa actualización es de otro elemento");
        if (padre.respuesta_a) throw new ErrorTablero(400, "Se responde a la actualización, no a otra respuesta");
        respuestaA = padre.id;
      }
      const r = unwrap(await db().from("elemento_comentarios").insert({
        tablero_id: ctx.tablero.id, elemento_id: e.id, autor_id: ctx.me.uid, autor_email: ctx.me.email,
        autor_nombre: ctx.me.displayName || ctx.me.email, texto, respuesta_a: respuestaA,
      }).select("id").single())!;
      return { id: r.id };
    },
  },
  {
    clave: "comentario.editar",
    async ejecutar(ctx, d) {
      const c = await comentario(ctx, id(d, "comentarioId"));
      if (!esMio(ctx, c.autor_id)) throw new ErrorTablero(403, "Solo quien lo escribió puede editarlo");
      const texto = normalizarTextoComentario(d.texto);
      if (!texto) throw new ErrorTablero(400, "Escribe el comentario");
      unwrap(await db().from("elemento_comentarios").update({ texto, editado_at: ahora() }).eq("id", c.id));
    },
  },
  {
    clave: "comentario.borrar",
    async ejecutar(ctx, d) {
      const c = await comentario(ctx, id(d, "comentarioId"));
      if (!esMio(ctx, c.autor_id) && !ctx.acceso.usuario.esAdmin) throw new ErrorTablero(403, "Solo quien lo escribió (o un Admin) puede borrarlo");
      // Sus respuestas y los archivos de todos se van con él.
      const respuestas = (unwrap(await db().from("elemento_comentarios").select("id").eq("respuesta_a", c.id).is("borrado_at", null)) ?? []).map((x) => x.id);
      const ids = [c.id, ...respuestas];
      unwrap(await db().from("elemento_comentarios").update({ borrado_at: ahora() }).in("id", ids));
      await borrarArchivosDeComentarios(ids);
    },
  },

  // Archivos: el navegador sube directo a Storage con una URL firmada (sin pasar por el servidor de
  // la app, que en Vercel limita el tamaño); luego se confirma.
  {
    clave: "archivo.preparar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      let columnaId: string | null = null;
      let comentarioId: string | null = null;
      if (d.comentarioId !== undefined && d.comentarioId !== null) {
        // Adjunto de la bitácora: lo adjunta quien escribió el comentario.
        const cm = await comentario(ctx, id(d, "comentarioId"));
        if (cm.elemento_id !== e.id) throw new ErrorTablero(400, "Ese comentario es de otro elemento");
        exigir(ctx, "editar_valor", { elemento: e });
        if (!esMio(ctx, cm.autor_id)) throw new ErrorTablero(403, "Solo quien escribió el comentario puede adjuntarle archivos");
        const ya = unwrap(await db().from("elemento_archivos").select("id").eq("comentario_id", cm.id).is("borrado_at", null)) ?? [];
        if (ya.length >= MAX_ADJUNTOS_COMENTARIO) throw new ErrorTablero(400, `Máximo ${MAX_ADJUNTOS_COMENTARIO} archivos por comentario`);
        comentarioId = cm.id;
      } else {
        const c = await columna(ctx, id(d, "columnaId"));
        if (c.tipo !== "archivo" || c.nivel !== (e.parentId ? "sub" : "item")) throw new ErrorTablero(400, "Esa columna no es de archivos");
        exigir(ctx, "editar_valor", { elemento: e, columna: c });
        columnaId = c.id;
      }
      const nombre = limpiarTexto(d.nombre, 255);
      const tamano = typeof d.tamano === "number" ? d.tamano : 0;
      if (!nombre) throw new ErrorTablero(400, "Falta el nombre del archivo");
      if (tamano > MAX_ARCHIVO) throw new ErrorTablero(400, "El archivo pasa de 50 MB");
      const ruta = `${ctx.tablero.id}/${e.id}/${randomUUID()}/${nombreSeguro(nombre)}`;
      const firmada = await db().storage.from("tableros").createSignedUploadUrl(ruta);
      if (firmada.error) throw new Error(firmada.error.message);
      const r = unwrap(await db().from("elemento_archivos").insert({
        tablero_id: ctx.tablero.id, elemento_id: e.id, columna_id: columnaId, comentario_id: comentarioId, ruta, nombre, tamano,
        tipo_mime: typeof d.tipoMime === "string" ? d.tipoMime.slice(0, 120) : null, subido_por: ctx.me.uid, subido_email: ctx.me.email,
      }).select("id").single())!;
      return { archivoId: r.id, ruta, token: firmada.data.token };
    },
  },
  {
    clave: "archivo.confirmar",
    async ejecutar(ctx, d) {
      const a = await archivoFila(ctx, id(d, "archivoId"));
      if (!esMio(ctx, a.subido_por)) throw new ErrorTablero(403, "Ese archivo lo está subiendo otra persona");
      const carpeta = a.ruta.slice(0, a.ruta.lastIndexOf("/"));
      const lista = await db().storage.from("tableros").list(carpeta);
      if (lista.error || !lista.data?.length) throw new ErrorTablero(400, "El archivo no llegó a guardarse; vuelve a intentarlo");
      unwrap(await db().from("elemento_archivos").update({ estado: "listo" }).eq("id", a.id));
      await historial(ctx, a.elemento_id, "archivo", null, { nombre: a.nombre });
    },
  },
  {
    clave: "archivo.borrar",
    async ejecutar(ctx, d) {
      const a = await archivoFila(ctx, id(d, "archivoId"));
      const e = await elemento(ctx, a.elemento_id);
      exigir(ctx, "editar_valor", { elemento: e, columna: a.columna_id ? await columna(ctx, a.columna_id) : undefined });
      if (a.comentario_id && !esMio(ctx, a.subido_por) && !ctx.acceso.usuario.esAdmin) {
        throw new ErrorTablero(403, "Solo quien lo subió (o un Admin) puede borrarlo");
      }
      unwrap(await db().from("elemento_archivos").update({ borrado_at: ahora() }).eq("id", a.id));
      await db().storage.from("tableros").remove([a.ruta]);
      await historial(ctx, e.id, "archivo_borrado", { nombre: a.nombre }, null);
    },
  },
  {
    clave: "archivo.descargar",
    async ejecutar(ctx, d) {
      const a = await archivoFila(ctx, id(d, "archivoId"));
      exigir(ctx, "ver", { elemento: await elemento(ctx, a.elemento_id) });
      // Sin `{ download }` de supabase-js: codifica el nombre dos veces (ver urlConNombreDeDescarga).
      const firmada = await db().storage.from("tableros").createSignedUrl(a.ruta, 120);
      if (firmada.error) throw new Error(firmada.error.message);
      return { url: urlConNombreDeDescarga(firmada.data.signedUrl, a.nombre) };
    },
  },
];

export function operacion(clave: unknown): OperacionDef | undefined {
  return OPERACIONES.find((o) => o.clave === clave);
}

export async function ejecutarOperacion(me: Actor, acceso: Acceso, tablero: Tablero, datos: Datos): Promise<unknown> {
  const op = operacion(datos.op);
  if (!op) throw new ErrorTablero(400, "Operación desconocida");
  return op.ejecutar({ me, acceso, tablero }, datos);
}

export const CLAVES_OPERACIONES = OPERACIONES.map((o) => o.clave);

/** Las reglas para adjuntar desde el servidor a un comentario de la bitácora (las mismas que la subida desde el navegador):
 *  editar_valor sobre el elemento y que sea de quien escribió el comentario. `libres` = cuántos archivos caben todavía. */
async function comentarioAdjuntable(ctx: Ctx, comentarioId: string) {
  const cm = await comentario(ctx, comentarioId);
  const e = await elemento(ctx, cm.elemento_id);
  exigir(ctx, "editar_valor", { elemento: e });
  if (cm.autor_email !== ctx.me.email) throw new ErrorTablero(403, "Solo quien escribió el comentario puede adjuntarle archivos");
  const ya = unwrap(await db().from("elemento_archivos").select("id").eq("comentario_id", cm.id).is("borrado_at", null)) ?? [];
  return { cm, e, libres: MAX_ADJUNTOS_COMENTARIO - ya.length };
}

/** La ruta en Storage de un adjunto nuevo del elemento. */
const rutaAdjunto = (tablero: Tablero, elementoId: string, nombre: string) => `${tablero.id}/${elementoId}/${randomUUID()}/${nombreSeguro(nombre)}`;

/**
 * SOLO para el servidor (no es una operación del registro: esas las puede pedir el navegador). Guarda un archivo que ya tiene
 * el servidor (p. ej. uno que mandaron al bot de Google Chat) como adjunto de un comentario de la bitácora, con las mismas
 * reglas que la subida desde el navegador: quien escribió el comentario, hasta MAX_ADJUNTOS_COMENTARIO por comentario y 50 MB.
 */
export async function adjuntarAComentario(
  me: Actor, acceso: Acceso, tablero: Tablero,
  a: { comentarioId: string; nombre: string; tipoMime: string | null; datos: Uint8Array },
): Promise<{ archivoId: string }> {
  const ctx: Ctx = { me, acceso, tablero };
  const { cm, e, libres } = await comentarioAdjuntable(ctx, a.comentarioId);
  if (libres <= 0) throw new ErrorTablero(400, `Máximo ${MAX_ADJUNTOS_COMENTARIO} archivos por comentario`);
  const nombre = limpiarTexto(a.nombre, 255) || "archivo";
  if (a.datos.byteLength > MAX_ARCHIVO) throw new ErrorTablero(400, `«${nombre}» pasa de 50 MB`);
  const ruta = rutaAdjunto(tablero, e.id, nombre);
  const tipoMime = a.tipoMime?.slice(0, 120) || null;
  const subida = await db().storage.from("tableros").upload(ruta, a.datos, { contentType: tipoMime ?? "application/octet-stream", upsert: false });
  if (subida.error) throw new Error(subida.error.message);
  const r = unwrap(await db().from("elemento_archivos").insert({
    tablero_id: tablero.id, elemento_id: e.id, columna_id: null, comentario_id: cm.id, ruta, nombre, tamano: a.datos.byteLength,
    tipo_mime: tipoMime, subido_por: me.uid, subido_email: me.email, estado: "listo",
  }).select("id").single())!;
  await historial(ctx, e.id, "archivo", null, { nombre });
  return { archivoId: r.id };
}

/**
 * SOLO para el servidor. Como «archivo.preparar» de la bitácora pero para quien no sube desde la app (p. ej. los adjuntos de
 * un correo que llegó a la bitácora: los sube el Apps Script de Gmail): deja la fila pendiente y devuelve una URL firmada
 * a la que se sube con un PUT simple. Luego confirmarAdjuntoDeServidor. Mismas reglas que adjuntarAComentario.
 */
export async function prepararAdjuntoAComentario(
  me: Actor, acceso: Acceso, tablero: Tablero,
  a: { comentarioId: string; nombre: string; tipoMime: string | null; tamano: number | null },
): Promise<{ archivoId: string; url: string }> {
  const ctx: Ctx = { me, acceso, tablero };
  const { cm, e, libres } = await comentarioAdjuntable(ctx, a.comentarioId);
  if (libres <= 0) throw new ErrorTablero(400, `Máximo ${MAX_ADJUNTOS_COMENTARIO} archivos por comentario`);
  const nombre = limpiarTexto(a.nombre, 255) || "archivo";
  if ((a.tamano ?? 0) > MAX_ARCHIVO) throw new ErrorTablero(400, `«${nombre}» pasa de 50 MB`);
  const ruta = rutaAdjunto(tablero, e.id, nombre);
  const firmada = await db().storage.from("tableros").createSignedUploadUrl(ruta);
  if (firmada.error) throw new Error(firmada.error.message);
  const r = unwrap(await db().from("elemento_archivos").insert({
    tablero_id: tablero.id, elemento_id: e.id, columna_id: null, comentario_id: cm.id, ruta, nombre, tamano: a.tamano,
    tipo_mime: a.tipoMime?.slice(0, 120) || null, subido_por: me.uid, subido_email: me.email,
  }).select("id").single())!;
  return { archivoId: r.id, url: firmada.data.signedUrl };
}

/** Una URL firmada nueva para un adjunto que quedó pendiente (la subida anterior no llegó). */
export async function reintentarAdjunto(archivoId: string): Promise<string | null> {
  const a = unwrap(await db().from("elemento_archivos").select("ruta, estado").eq("id", archivoId).is("borrado_at", null).maybeSingle());
  if (!a || a.estado !== "pendiente") return null;
  const firmada = await db().storage.from("tableros").createSignedUploadUrl(a.ruta);
  return firmada.error ? null : firmada.data.signedUrl;
}

/** SOLO para el servidor. Cierra la subida de prepararAdjuntoAComentario: si el archivo de verdad está en Storage, queda
 *  «listo» (ya se ve en la bitácora) y va al historial a nombre de quien lo mandó. false = todavía no está. */
export async function confirmarAdjuntoDeServidor(archivoId: string): Promise<boolean> {
  const a = unwrap(await db().from("elemento_archivos").select("*").eq("id", archivoId).is("borrado_at", null).maybeSingle());
  if (!a) return false;
  if (a.estado === "listo") return true;
  const corte = a.ruta.lastIndexOf("/");
  const lista = await db().storage.from("tableros").list(a.ruta.slice(0, corte), { search: a.ruta.slice(corte + 1) });
  const objeto = lista.data?.find((o) => o.name === a.ruta.slice(corte + 1));
  if (lista.error || !objeto) return false;
  const tamano = typeof objeto.metadata?.size === "number" ? objeto.metadata.size : a.tamano;
  unwrap(await db().from("elemento_archivos").update({ estado: "listo", tamano }).eq("id", a.id));
  const tablero = unwrap(await db().from("tableros").select("*").eq("id", a.tablero_id).maybeSingle());
  if (tablero) {
    const ctx: Ctx = {
      me: { uid: a.subido_por, email: a.subido_email ?? "", displayName: a.subido_email ?? "", permissions: { pages: {}, actions: {}, groups: {} } },
      acceso: { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] }, tablero: aTablero(tablero),
    };
    await historial(ctx, a.elemento_id, "archivo", null, { nombre: a.nombre });
  }
  return true;
}

/** Un archivo que ya está en el bucket «tableros» (fuera de la carpeta de un elemento) y se va a pegar a la bitácora. */
export interface ArchivoEnStorage { rutaOrigen: string; nombre: string; tipoMime: string | null; tamano: number | null }

/**
 * SOLO para el servidor. Pega a un comentario de la bitácora archivos que YA están en Storage, p. ej. los que se subieron
 * desde el formulario del bot de Google Chat antes de que existiera la iniciativa: se MUEVEN a la carpeta del elemento (sin
 * bajarlos, así no importa el tamaño), con las reglas de adjuntarAComentario. Devuelve, por archivo, `error` = null si quedó
 * o por qué no (el archivo que no se movió se queda donde estaba).
 */
export async function moverAComentario(
  me: Actor, acceso: Acceso, tablero: Tablero, comentarioId: string, archivos: ArchivoEnStorage[],
): Promise<{ rutaOrigen: string; nombre: string; error: string | null }[]> {
  const ctx: Ctx = { me, acceso, tablero };
  const { cm, e, libres } = await comentarioAdjuntable(ctx, comentarioId);
  return Promise.all(archivos.map(async (a, i) => {
    const nombre = limpiarTexto(a.nombre, 255) || "archivo";
    const fallo = (error: string) => ({ rutaOrigen: a.rutaOrigen, nombre, error });
    if (i >= libres) return fallo(`solo caben ${MAX_ADJUNTOS_COMENTARIO} archivos por entrada de la bitácora`);
    if ((a.tamano ?? 0) > MAX_ARCHIVO) return fallo("pasa de 50 MB");
    const ruta = rutaAdjunto(tablero, e.id, nombre);
    const movido = await db().storage.from("tableros").move(a.rutaOrigen, ruta);
    if (movido.error) {
      console.error("[tableros] mover adjunto", a.rutaOrigen, movido.error.message);
      return fallo("no se pudo mover");
    }
    const fila = await db().from("elemento_archivos").insert({
      tablero_id: tablero.id, elemento_id: e.id, columna_id: null, comentario_id: cm.id, ruta, nombre, tamano: a.tamano,
      tipo_mime: a.tipoMime?.slice(0, 120) || null, subido_por: me.uid, subido_email: me.email, estado: "listo",
    });
    if (fila.error) {
      // Sin su fila el archivo no se vería: vuelve a donde estaba.
      console.error("[tableros] fila de adjunto movido", fila.error.message);
      await db().storage.from("tableros").move(ruta, a.rutaOrigen);
      return fallo("no se pudo guardar");
    }
    await historial(ctx, e.id, "archivo", null, { nombre });
    return { rutaOrigen: a.rutaOrigen, nombre, error: null };
  }));
}
