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
  validarValor, valoresIniciales, vecino, categoriaValida, esDatoDeMonday, textoCelda, MENSAJE_DATO_DE_MONDAY, type Columna, type Elemento, type Tablero,
} from "../dominio/tablero";
import { tieneAccionTableros } from "../dominio/acciones";
import { buscarEtiqueta, esAccionCompletable, ETAPA_MEETING2_HECHA, planCambiarFechaPlanFuturo, planClasificar, planCompletar } from "../dominio/acciones-iniciativa";
import { claveNombre } from "../dominio/personas";
import { columnasNuevaIni } from "../dominio/nueva-iniciativa";
import { etiquetaStatus, type ConfigStatus } from "../dominio/tipos-columna/status";
import { aColumna, aElemento, aGrupo, aTablero, leerTablero, type Acceso } from "./tableros";
import { ErrorTablero } from "./errores";
import { claseDePlantilla, guardarComoPlantilla, pasosDelTablero } from "./plantillas";
import { aplicarActualizacion, revisarActualizacion } from "./actualizar-plantilla";
import { crearProyectoDeIniciativa, proyectoDeIniciativa } from "./proyecto-iniciativa";
import { guardarCostosSoftware } from "./costos-software";
import { admiteEntregable, eligioEntregable, MENSAJE_ENTREGABLE_FUERA_DE_LAUNCH } from "../dominio/pasos-entregable";
import { saveClase } from "@/lib/store";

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

/** Convivencia con Monday: lo que viene de Monday no se cambia aquí (llega con la sincronización). */
function noDeMonday(ctx: Ctx, e: Pick<Elemento, "mondayItemId">, c?: Pick<Columna, "mondayColumnId">): void {
  if (esDatoDeMonday(ctx.tablero, e, c)) throw new ErrorTablero(409, MENSAJE_DATO_DE_MONDAY);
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

/** Cambia el valor de UNA celda con todas las reglas (nivel, permiso, convivencia con Monday, tipo) y deja su historial. Devuelve el valor guardado. */
async function escribirValor(ctx: Ctx, e: Elemento, c: Columna, crudo: unknown): Promise<unknown> {
  if (c.nivel !== (e.parentId ? "sub" : "item")) throw new ErrorTablero(400, "La columna no es de ese nivel");
  exigir(ctx, "editar_valor", { elemento: e, columna: c });
  noDeMonday(ctx, e, c);
  if (!esEditable(c.tipo)) throw new ErrorTablero(400, esCalculado(c.tipo) ? "Esa columna se calcula sola" : "Esa columna la llena la app");
  const valor = validarValor(c, crudo);
  if (valor === undefined) throw new ErrorTablero(400, "Tipo de columna desconocido");
  // El Tipo «Entregable» solo en la fase Launch (un subelemento usa la fase del grupo de su elemento). Si ya lo era, no se rechaza.
  if (eligioEntregable(c, valor) && !eligioEntregable(c, e.valores[c.id])) {
    const grupoId = e.parentId ? (await elemento(ctx, e.parentId)).grupoId : e.grupoId;
    const fase = grupoId ? unwrap(await db().from("tablero_grupos").select("fase").eq("id", grupoId).maybeSingle())?.fase : null;
    if (!admiteEntregable(fase)) throw new ErrorTablero(400, MENSAJE_ENTREGABLE_FUERA_DE_LAUNCH);
  }
  unwrap(await db().rpc("tablero_cambiar_valor", {
    p_elemento: e.id, p_columna: c.id, p_valor: valor as Json, p_usuario: ctx.me.uid as string, p_email: ctx.me.email, // null = alguien sin cuenta (la función lo acepta)
  }));
  return valor;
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
      if (ctx.tablero.sincronizaMonday && ("nombre" in d || "codigo" in d)) {
        throw new ErrorTablero(409, "El nombre y el código vienen de Monday: se cambian en Monday y llegan con la sincronización.");
      }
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
  {
    clave: "tablero.archivar",
    async ejecutar(ctx) {
      exigir(ctx, "administrar");
      unwrap(await db().from("tableros").update({ archivado_at: ahora() }).eq("id", ctx.tablero.id));
      await historial(ctx, null, "archivado", null, { tablero: ctx.tablero.nombre });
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

  // Actualizar a la plantilla más reciente (opcional): solo AGREGA lo que la plantilla tiene y el tablero no; no borra ni cambia nada de lo que hay.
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
      const filas = unwrap(await db().from("elementos").select("id, monday_item_id").eq("grupo_id", grupoId).is("archivado_at", null)) ?? [];
      if (ctx.tablero.sincronizaMonday && filas.some((x) => x.monday_item_id)) {
        throw new ErrorTablero(409, "Este grupo tiene elementos que vienen de Monday: se archivan en Monday y llegan aquí con la sincronización.");
      }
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
  // Entregable DE DESARROLLO (solo en tableros creados desde una plantilla): al elegir el Tipo «Entregable» en un item, la pantalla pregunta si es de
  // desarrollo y, si lo es, llama a esta op, que le agrega los pasos de la plantilla como subelementos (dominio/pasos-entregable.ts). Después se
  // reordenan y se les agregan otros como a cualquier subelemento. Un item que ya tiene subelementos no se toca.
  {
    clave: "entregable.pasos",
    async ejecutar(ctx, d) {
      const item = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: item });
      if (!ctx.tablero.plantillaId) throw new ErrorTablero(409, "«Entregable» solo está en los tableros creados desde una plantilla.");
      if (item.parentId) throw new ErrorTablero(400, "Solo un elemento (no un subelemento) puede ser un entregable");
      const existentes = unwrap(await db().from("elementos").select("id").eq("parent_id", item.id).is("archivado_at", null)) ?? [];
      if (existentes.length) throw new ErrorTablero(409, "El entregable ya tiene subelementos");
      const pasos = await pasosDelTablero(ctx.tablero);
      const creados: string[] = [];
      try {
        for (const paso of pasos) creados.push((await crearElemento(ctx, { nombre: paso, parentId: item.id })).id); // de uno en uno: el ID automático sube en orden
      } catch (e) {
        // No dejar el entregable a medias: se archivan los pasos que alcanzaron a crearse y se avisa del error.
        for (const sid of creados) await archivarElemento(ctx, await elemento(ctx, sid)).catch(() => {});
        throw e;
      }
      await historial(ctx, item.id, "entregable", null, { desarrollo: true, pasos: pasos.length });
      return { id: item.id, pasos: pasos.length };
    },
  },
  // Cambia el lugar de un elemento entre sus hermanos (los subelementos de un item, o los items de un grupo): una posición arriba o abajo.
  {
    clave: "elemento.reordenar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e });
      noDeMonday(ctx, e);
      const dir = direccion(d);
      const hermanos = unwrap(await (e.parentId
        ? db().from("elementos").select("id, orden, creado_at").eq("parent_id", e.parentId).is("archivado_at", null)
        : db().from("elementos").select("id, orden, creado_at").eq("grupo_id", e.grupoId!).is("parent_id", null).is("archivado_at", null))) ?? [];
      const lista = hermanos.sort((a, b) => a.orden - b.orden || a.creado_at.localeCompare(b.creado_at));
      const i = lista.findIndex((x) => x.id === e.id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= lista.length) return;
      [lista[i], lista[j]] = [lista[j], lista[i]];
      // Se renumera todo (0,1,2…): así un empate de orden no deja el cambio sin efecto.
      for (const [n, x] of lista.entries()) if (x.orden !== n) unwrap(await db().from("elementos").update({ orden: n }).eq("id", x.id));
      await tocarTablero(ctx);
    },
  },
  {
    clave: "elemento.renombrar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      exigir(ctx, "editar_valor", { elemento: e, columna: { id: "nombre", rol: "nombre" } });
      noDeMonday(ctx, e);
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
      noDeMonday(ctx, e);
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
      noDeMonday(ctx, e);
      await archivarElemento(ctx, e);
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
      noDeMonday(ctx, e);
      await archivarElemento(ctx, e);
    },
  },
  {
    clave: "valor.cambiar",
    async ejecutar(ctx, d) {
      const e = await elemento(ctx, id(d, "elementoId"));
      const c = await columna(ctx, id(d, "columnaId"));
      return { valor: await escribirValor(ctx, e, c, d.valor) };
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
        noDeMonday(ctx, e, c);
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
        const pm = k.pm ? e.valores[k.pm.id] : null;
        proyecto = await crearProyectoDeIniciativa({
          me: ctx.me, iniId, nombre: e.nombre, plantillaId, pm: Array.isArray(pm) ? pm.filter((x): x is string => typeof x === "string") : [],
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
      if (ctx.tablero.sincronizaMonday && c.monday_update_id) throw new ErrorTablero(409, MENSAJE_DATO_DE_MONDAY);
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
        if (ctx.tablero.sincronizaMonday && cm.monday_update_id) throw new ErrorTablero(409, MENSAJE_DATO_DE_MONDAY);
        if (!esMio(ctx, cm.autor_id)) throw new ErrorTablero(403, "Solo quien escribió el comentario puede adjuntarle archivos");
        const ya = unwrap(await db().from("elemento_archivos").select("id").eq("comentario_id", cm.id).is("borrado_at", null)) ?? [];
        if (ya.length >= MAX_ADJUNTOS_COMENTARIO) throw new ErrorTablero(400, `Máximo ${MAX_ADJUNTOS_COMENTARIO} archivos por comentario`);
        comentarioId = cm.id;
      } else {
        const c = await columna(ctx, id(d, "columnaId"));
        if (c.tipo !== "archivo" || c.nivel !== (e.parentId ? "sub" : "item")) throw new ErrorTablero(400, "Esa columna no es de archivos");
        exigir(ctx, "editar_valor", { elemento: e, columna: c });
        noDeMonday(ctx, e, c);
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
      if (ctx.tablero.sincronizaMonday && a.monday_asset_id) throw new ErrorTablero(409, MENSAJE_DATO_DE_MONDAY);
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
