// SOLO SERVIDOR. Minutas de llamadas (2026-12-24): leer, preparar la subida, crear, procesar con Gemini, guardar el borrador,
// publicar, marcar acciones y borrar. Las reglas (quién ve y edita, qué archivos, validación) viven en dominio/minutas.ts; lo
// que se le pide a la IA, en dominio/minutas-ia.ts; leer el Word y los subtítulos, en dominio/minutas-texto.ts.
//
// El proceso corre DESPUÉS de responder (after() en la ruta, hasta 5 min en Vercel): la minuta queda «procesando» y, al
// terminar, «borrador» o «error». La pantalla se entera sola por los avisos en vivo de la tabla minutas.
//
// Grabar en la app (2026-12-28, dominio/minutas-grabacion.ts): la minuta nace «grabando» y recibe sus partes de ~10 minutos;
// cada una se transcribe en cuanto llega (transcribirParte), mientras la reunión sigue. Al terminar pasa a «procesando» y la
// ÚLTIMA parte en quedar transcrita une los textos y arma la minuta (intentarArmar → procesarMinuta).

import { randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { DbError, getSupabaseAdmin, leer, leerFilas, PG, selectAll, unwrap } from "@/lib/supabase-admin";
import type { AppUser } from "@/lib/permissions";
import type { Json, Tables } from "@/types/supabase";
import { borrarArchivoDeGemini, pedirAGemini, subirArchivoAGemini, type ArchivoGemini, type ParteGemini } from "@/lib/gemini";
import { urlConNombreDeDescarga } from "../dominio/descarga";
import type { Tablero } from "../dominio/tablero";
import {
  accionesParaGuardar, conEstadoVisible, editaMinuta, esUuid, limpiarContenido, limpiarParticipantes, LIMITES_MINUTA, marcaAccion,
  MAX_TEXTO_MINUTA, motivoRechazoArchivo, permisoMinutas, textoCorto, textoLargo, tipoArchivoMinuta, validarEdicion, veMinuta,
  type AccionMinuta, type ContenidoMinuta, type EstadoMinuta, type Minuta, type MinutaVista, type OrigenMinuta, type ParticipanteMinuta,
  type PermisoMinutas, type ResumenPartes,
} from "../dominio/minutas";
import {
  armarResultado, contextoMinuta, contextoParte, contextoTranscripcion, ESQUEMA_MINUTA, INSTRUCCIONES_MINUTA, INSTRUCCIONES_TRANSCRIPCION,
  leerRespuestaMinuta, textoDeParte, transcripcionParaModelo, type PersonaParaIA,
} from "../dominio/minutas-ia";
import { finalDeTranscripcion, mimeParaGemini, nombreDeParte, unirPartes, validarParte } from "../dominio/minutas-grabacion";
import { textoDeDocx, textoDeSubtitulos, textoPlano } from "../dominio/minutas-texto";
import { fechaValida } from "../dominio/tipos-columna/tipo";
import { ErrorTablero } from "./errores";
import type { Acceso } from "./tableros";

const db = () => getSupabaseAdmin();
const BUCKET = "tableros";
const ahora = () => new Date().toISOString();

type FilaMinuta = Tables<"minutas">;
type FilaAccion = Tables<"minuta_acciones">;
type FilaParte = Tables<"minuta_partes">;
type ResumenFilaParte = Pick<FilaParte, "id" | "minuta_id" | "estado" | "duracion_seg" | "creado_at">;

/** Cuántas llamadas puede subir una persona por hora (cuida la cuota gratuita de Gemini). */
const MAX_POR_HORA = 15;
/** La transcripción más larga que se guarda y se manda (≈ 250 mil tokens). */
const MAX_TRANSCRIPCION = 1_000_000;
/** Una parte cuyo audio Gemini no pudo leer estas veces ya no detiene la minuta: se arma sin ella (y la transcripción lo dice). */
const INTENTOS_POR_PARTE = 2;

/** Los modelos que arman la minuta, en orden (se pasa al siguiente si uno está saturado o sin cuota). Se cambian con
 *  GEMINI_MODELOS_MINUTAS (separados por coma). Probados el 2026-12-24 con la versión gratuita: los tres arman bien la minuta.
 *  Desde el 2026-12-28 primero 3.5-flash (propuesta mía): flash-latest contestaba 503 o se quedaba colgado hasta el límite. */
export function modelosMinuta(): string[] {
  return listaModelos(process.env.GEMINI_MODELOS_MINUTAS, ["gemini-3.5-flash", "gemini-flash-latest", "gemini-3.5-flash-lite"]);
}
/** Los que transcriben el audio (GEMINI_MODELOS_TRANSCRIPCION). Desde el 2026-12-28 primero flash-lite (propuesta mía): en las
 *  pruebas transcribió bien en segundos, mientras los grandes contestaban 503 (saturados) o tardaban más de un minuto. */
export function modelosTranscripcion(): string[] {
  return listaModelos(process.env.GEMINI_MODELOS_TRANSCRIPCION, ["gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-3.5-flash"]);
}
function listaModelos(v: string | undefined, porDefecto: string[]): string[] {
  const l = (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return l.length ? l : porDefecto;
}

// ── Lectura ──────────────────────────────────────────────────────────────────

const nombreDe = (me: Pick<AppUser, "displayName" | "email">) => (me.displayName || me.email || "").slice(0, 120);

function aContenido(v: Json | null): ContenidoMinuta | null {
  return v && typeof v === "object" && !Array.isArray(v) ? limpiarContenido(v) : null;
}

function aAccion(a: FilaAccion): AccionMinuta {
  return {
    id: a.id, accion: a.accion, responsablePersonaId: a.responsable_persona_id, responsableTexto: a.responsable_texto,
    fechaCompromiso: a.fecha_compromiso, estado: a.estado === "hecha" ? "hecha" : "pendiente", hechaAt: a.hecha_at, hechaPor: a.hecha_por,
  };
}

/** Cómo van las partes de una grabación (para la lista y la ventana de la minuta). */
export function resumenPartes(ps: Pick<FilaParte, "estado" | "duracion_seg" | "creado_at">[]): ResumenPartes {
  const r: ResumenPartes = { total: ps.length, listas: 0, conError: 0, segundos: 0, ultimaAt: null };
  for (const p of ps) {
    if (p.estado === "lista") r.listas++;
    else if (p.estado === "error") r.conError++;
    r.segundos += p.duracion_seg;
    if (!r.ultimaAt || Date.parse(p.creado_at) > Date.parse(r.ultimaAt)) r.ultimaAt = p.creado_at;
  }
  return r;
}

export function aMinuta(f: FilaMinuta, acciones: FilaAccion[], partes: Pick<FilaParte, "estado" | "duracion_seg" | "creado_at">[] = []): Minuta {
  const estado = f.estado as EstadoMinuta;
  const tipo = f.archivo_nombre ? tipoArchivoMinuta(f.archivo_nombre) : null;
  const terminada = estado === "borrador" || estado === "publicada";
  return {
    id: f.id, tableroId: f.tablero_id, titulo: f.titulo, fechaReunion: f.fecha_reunion, estado, origen: f.origen as OrigenMinuta,
    archivo: f.archivo_nombre ? { nombre: f.archivo_nombre, tipo: f.archivo_tipo, tamano: f.archivo_tamano, disponible: !!f.archivo_ruta } : null,
    partes: f.origen === "grabacion" ? resumenPartes(partes) : null,
    participantes: limpiarParticipantes(f.participantes),
    contenido: aContenido(f.contenido),
    acciones: acciones.sort((a, b) => a.orden - b.orden).map(aAccion),
    // El PDF se lee entero en Gemini (no se saca su texto): su «transcripción» es el archivo mismo.
    tieneTranscripcion: f.origen === "texto" || (terminada && tipo?.formato !== "pdf"),
    modelo: f.modelo, error: f.error, procesandoDesde: f.procesando_desde,
    creadoPor: f.creado_por, creadoNombre: f.creado_nombre, creadoAt: f.creado_at,
    editadoNombre: f.editado_nombre, editadoAt: f.editado_at, publicadoNombre: f.publicado_nombre, publicadoAt: f.publicado_at,
  };
}

/** Lo que el usuario puede hacer con las minutas de este tablero. En el PML, ser PM de alguna fila de ESTE tablero deja subir. */
export async function permisoDe(acceso: Acceso, tablero: Tablero): Promise<PermisoMinutas> {
  const filas = acceso.usuario.pmFilas ?? [];
  let pmDeAlgunaFila = false;
  if (tablero.categoria === "pml" && filas.length && !acceso.usuario.esAdmin) {
    const r = unwrap(await db().from("elementos").select("id").eq("tablero_id", tablero.id).in("id", filas.slice(0, 300)).limit(1));
    pmDeAlgunaFila = (r ?? []).length > 0;
  }
  return permisoMinutas(acceso.usuario, tablero, acceso.reglas, pmDeAlgunaFila);
}

const COLUMNAS_LISTA = "id, tablero_id, titulo, fecha_reunion, estado, origen, archivo_ruta, archivo_nombre, archivo_tipo, archivo_tamano, participantes, "
  + "contenido, modelo, error, procesando_desde, creado_por, creado_email, creado_nombre, creado_at, editado_nombre, editado_at, publicado_nombre, publicado_at";

/** Las minutas del tablero que el usuario ve (sin la transcripción, que se pide aparte), las más recientes primero. */
export async function listarMinutas(tablero: Tablero, acceso: Acceso, me: AppUser): Promise<{ minutas: MinutaVista[]; permiso: PermisoMinutas }> {
  const [permiso, filas, acciones, partes] = await Promise.all([
    permisoDe(acceso, tablero),
    leerFilas(db().from("minutas").select(COLUMNAS_LISTA).eq("tablero_id", tablero.id)
      .order("fecha_reunion", { ascending: false }).order("creado_at", { ascending: false }).limit(500)),
    selectAll<FilaAccion>((d, h) => db().from("minuta_acciones").select("*").eq("tablero_id", tablero.id).order("id").range(d, h)),
    selectAll<ResumenFilaParte>((d, h) => db().from("minuta_partes").select("id, minuta_id, estado, duracion_seg, creado_at")
      .eq("tablero_id", tablero.id).order("id").range(d, h)),
  ]);
  const porMinuta = new Map<string, FilaAccion[]>();
  for (const a of acciones) porMinuta.set(a.minuta_id, [...(porMinuta.get(a.minuta_id) ?? []), a]);
  const partesDe = new Map<string, ResumenFilaParte[]>();
  for (const p of partes) partesDe.set(p.minuta_id, [...(partesDe.get(p.minuta_id) ?? []), p]);
  const ms = Date.now();
  const minutas = (filas as unknown as FilaMinuta[])
    .map((f) => conEstadoVisible(aMinuta({ ...f, transcripcion: null }, porMinuta.get(f.id) ?? [], partesDe.get(f.id) ?? []), ms))
    .filter((m) => veMinuta(m, permiso, me.uid))
    .map((m): MinutaVista => ({
      ...m,
      puedoEditar: editaMinuta(m, permiso, me.uid),
      accionesQueMarco: m.acciones.filter((a) => marcaAccion(m, a, permiso, me.uid, acceso.usuario.personaId)).map((a) => a.id),
    }));
  return { minutas, permiso };
}

async function filaMinuta(tablero: Tablero, minutaId: unknown): Promise<FilaMinuta> {
  if (!esUuid(minutaId)) throw new ErrorTablero(400, "Minuta inválida");
  const f = unwrap(await db().from("minutas").select("*").eq("id", minutaId).eq("tablero_id", tablero.id).maybeSingle());
  if (!f) throw new ErrorTablero(404, "La minuta ya no existe");
  return f;
}

/** La minuta (fila y su estado visible) si el usuario la ve; si no, 404 (no se dice que existe). */
async function minutaVisible(tablero: Tablero, acceso: Acceso, me: AppUser, minutaId: unknown) {
  const [f, permiso] = await Promise.all([filaMinuta(tablero, minutaId), permisoDe(acceso, tablero)]);
  const m = conEstadoVisible({ estado: f.estado as EstadoMinuta, procesandoDesde: f.procesando_desde, error: f.error, creadoPor: f.creado_por }, Date.now());
  if (!veMinuta(m, permiso, me.uid)) throw new ErrorTablero(404, "La minuta ya no existe");
  return { f, m, permiso };
}

async function minutaEditable(tablero: Tablero, acceso: Acceso, me: AppUser, minutaId: unknown) {
  const r = await minutaVisible(tablero, acceso, me, minutaId);
  if (!editaMinuta(r.m, r.permiso, me.uid)) throw new ErrorTablero(403, "Solo quien la subió o quien edita el tablero puede cambiarla");
  return r;
}

export async function leerTranscripcion(tablero: Tablero, acceso: Acceso, me: AppUser, minutaId: unknown): Promise<string | null> {
  const { f } = await minutaVisible(tablero, acceso, me, minutaId);
  return f.transcripcion;
}

// ── Subir y crear ────────────────────────────────────────────────────────────

const nombreSeguro = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").slice(-120) || "archivo";
const carpetaDe = (tableroId: string, minutaId: string) => `${tableroId}/minutas/${minutaId}/`;

/** Paso 1 de subir un archivo: la URL firmada para que el navegador lo suba directo a Storage (Vercel no deja pasar más de 4,5 MB). */
export async function prepararSubida(tablero: Tablero, acceso: Acceso, d: Record<string, unknown>) {
  const permiso = await permisoDe(acceso, tablero);
  if (!permiso.subir) throw new ErrorTablero(403, "No puedes subir llamadas a este tablero");
  const nombre = textoCorto(d.nombre, 255);
  const tamano = typeof d.tamano === "number" ? d.tamano : 0;
  const motivo = motivoRechazoArchivo(nombre, tamano);
  if (motivo) throw new ErrorTablero(400, motivo);
  const minutaId = randomUUID();
  const ruta = `${carpetaDe(tablero.id, minutaId)}${nombreSeguro(nombre)}`;
  const firmada = await db().storage.from(BUCKET).createSignedUploadUrl(ruta);
  if (firmada.error) throw new Error(firmada.error.message);
  return { minutaId, ruta, token: firmada.data.token };
}

async function contarRecientes(uid: string): Promise<number> {
  const desde = new Date(Date.now() - 3600_000).toISOString();
  const r = await db().from("minutas").select("id", { count: "exact", head: true }).eq("creado_por", uid).gte("creado_at", desde);
  if (r.error) throw new Error(r.error.message);
  return r.count ?? 0;
}

/** Paso 2: crea la minuta «procesando» (con el archivo ya en Storage, o con el texto pegado). Devuelve su id; el proceso lo
 *  lanza la ruta con after(). */
export async function crearMinuta(tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>): Promise<string> {
  const permiso = await permisoDe(acceso, tablero);
  if (!permiso.subir) throw new ErrorTablero(403, "No puedes subir llamadas a este tablero");
  const titulo = textoCorto(d.titulo, LIMITES_MINUTA.titulo);
  if (!titulo) throw new ErrorTablero(400, "Ponle un título a la reunión");
  const fechaReunion = fechaValida(d.fechaReunion);
  if (!fechaReunion) throw new ErrorTablero(400, "La fecha de la reunión no es válida");
  if ((await contarRecientes(me.uid)) >= MAX_POR_HORA) {
    throw new ErrorTablero(429, `Llegaste al máximo de ${MAX_POR_HORA} llamadas por hora (cuida la cuota gratuita de Gemini). Intenta más tarde.`);
  }
  const participantes = await participantesValidos(limpiarParticipantes(d.participantes));
  const base = {
    tablero_id: tablero.id, titulo, fecha_reunion: fechaReunion, estado: "procesando", participantes: participantes as unknown as Json,
    procesando_desde: ahora(), creado_por: me.uid, creado_email: me.email, creado_nombre: nombreDe(me),
  };

  if (typeof d.texto === "string") {
    const texto = textoLargo(d.texto, MAX_TEXTO_MINUTA + 1);
    if (!texto) throw new ErrorTablero(400, "Pega el texto de la transcripción");
    if (texto.length > MAX_TEXTO_MINUTA) throw new ErrorTablero(400, "El texto es demasiado largo; súbelo como archivo");
    const r = unwrap(await db().from("minutas").insert({ ...base, origen: "texto", transcripcion: texto }).select("id").single())!;
    return r.id;
  }

  // Con archivo: tiene que estar en SU carpeta (la que dio «preparar») y haber llegado a Storage.
  const minutaId = d.minutaId;
  const ruta = typeof d.ruta === "string" ? d.ruta : "";
  if (!esUuid(minutaId) || !ruta.startsWith(carpetaDe(tablero.id, minutaId)) || ruta.includes("..")) throw new ErrorTablero(400, "Subida inválida");
  const nombre = textoCorto(d.nombre, 255);
  const tipo = tipoArchivoMinuta(nombre);
  if (!tipo) throw new ErrorTablero(400, "Formato no aceptado");
  const enStorage = await tamanoEnStorage(ruta);
  if (enStorage === null) throw new ErrorTablero(400, "El archivo no llegó a guardarse; vuelve a intentarlo");
  const tamano = enStorage || (typeof d.tamano === "number" ? d.tamano : null);
  try {
    unwrap(await db().from("minutas").insert({
      ...base, id: minutaId, origen: tipo.origen, archivo_ruta: ruta, archivo_nombre: nombre, archivo_tipo: tipo.mime, archivo_tamano: tamano,
    }));
  } catch (e) {
    if (e instanceof DbError && e.code === PG.uniqueViolation) throw new ErrorTablero(409, "Esa llamada ya se subió");
    throw e;
  }
  return minutaId;
}

/** Lo que pesa un archivo en Storage (0 si no lo dice); null = no está. */
async function tamanoEnStorage(ruta: string): Promise<number | null> {
  const corte = ruta.lastIndexOf("/");
  const nombre = ruta.slice(corte + 1);
  const lista = await db().storage.from(BUCKET).list(ruta.slice(0, corte), { search: nombre });
  const objeto = lista.data?.find((o) => o.name === nombre);
  if (lista.error || !objeto) return null;
  return typeof objeto.metadata?.size === "number" ? objeto.metadata.size : 0;
}

/** Solo personas que existen en el directorio (un id raro queda como nombre suelto). */
async function participantesValidos(ps: ParticipanteMinuta[]): Promise<ParticipanteMinuta[]> {
  const ids = ps.map((p) => p.personaId).filter((x): x is string => !!x);
  if (!ids.length) return ps;
  const existen = new Set((unwrap(await db().from("personas").select("id").in("id", ids)) ?? []).map((p) => p.id));
  return ps.map((p) => (p.personaId && !existen.has(p.personaId) ? { personaId: null, nombre: p.nombre } : p));
}

// ── El proceso con Gemini ────────────────────────────────────────────────────

const MENSAJES: Record<string, string> = {
  "ia-sin-configurar": "Falta la llave de Gemini en el servidor (GEMINI_API_KEY).",
  "ia-cuota": "La versión gratuita de Gemini llegó a su límite de uso. Vuelve a intentarlo en unos minutos (si se acabó la cuota del día, mañana).",
  "ia-saturado": "Gemini está saturado o tardó demasiado en responder. Vuelve a intentarlo en unos minutos.",
  "ia-archivo": "Gemini no pudo leer el archivo. Si es un audio, prueba con MP3; si es un documento, con Word (.docx).",
  "ia-sin-respuesta": "Gemini no devolvió una minuta válida. Vuelve a intentarlo.",
  "ia-error": "Gemini no pudo procesar la llamada. Vuelve a intentarlo.",
  "docx-ilegible": "No se pudo leer el Word. Ábrelo y guárdalo otra vez como .docx (o súbelo en PDF).",
  "minuta-vacia": "El archivo no tiene texto. ¿Es la transcripción correcta?",
  "minuta-sin-fuente": "Ya no está el archivo original para volver a generarla. Sube la llamada de nuevo.",
  "minuta-descarga": "No se pudo leer el archivo guardado. Vuelve a intentarlo.",
  "grabacion-vacia": "No se entendió nada en la grabación: revisa que el micrófono no esté tapado y vuelve a grabar.",
};

export function mensajeDeError(e: unknown): string {
  const codigo = e instanceof Error ? e.message : "";
  return MENSAJES[codigo] ?? "No se pudo procesar la llamada. Vuelve a intentarlo.";
}

/** Lo que contesta Gemini al transcribir, sin las comillas de código que a veces le pone. */
const limpiarTranscripcion = (texto: string) => textoLargo(texto.replace(/^```[a-z]*\n?|\n?```$/gi, ""), MAX_TRANSCRIPCION);

const inflar = (d: Uint8Array) => new Uint8Array(inflateRawSync(d, { maxOutputLength: 60 * 1024 * 1024 }));

async function descargar(ruta: string): Promise<Uint8Array> {
  const r = await db().storage.from(BUCKET).download(ruta);
  if (r.error || !r.data) throw new Error("minuta-descarga");
  return new Uint8Array(await r.data.arrayBuffer());
}

async function personasParaIA(): Promise<PersonaParaIA[]> {
  const filas = await selectAll<{ id: string; nombre: string; activo: boolean }>((d, h) =>
    db().from("personas").select("id, nombre, activo").order("id").range(d, h));
  return filas.filter((p) => p.nombre?.trim());
}

/**
 * Procesa una minuta «procesando»: saca la transcripción (Word, texto, subtítulos o, con Gemini, del audio), pide la minuta,
 * guarda el plan de acción y la deja en «borrador». Si algo falla, queda en «error» con un mensaje para el usuario (y el archivo
 * sigue guardado para reintentar). `limite`: hora (ms) en que la función del servidor se apaga.
 * Una grabación hecha en la app sin transcripción todavía: transcribe las partes que falten y la última en terminar arma la
 * minuta (intentarArmar, que vuelve a llamar aquí ya con la transcripción unida).
 */
export async function procesarMinuta(minutaId: string, limite: number): Promise<void> {
  const enGemini: ArchivoGemini[] = [];
  try {
    const f = unwrap(await db().from("minutas").select("*").eq("id", minutaId).maybeSingle());
    if (!f || f.estado !== "procesando") return;
    if (f.origen === "grabacion" && !f.transcripcion?.trim()) {
      const pendientes = await leerFilas(db().from("minuta_partes").select("id").eq("minuta_id", minutaId).neq("estado", "lista"));
      await Promise.all(pendientes.map((p) => transcribirParte(p.id, limite)));
      await intentarArmar(minutaId, limite);
      return;
    }
    const [tablero, personas] = await Promise.all([
      leer(db().from("tableros").select("codigo, nombre").eq("id", f.tablero_id).maybeSingle()),
      personasParaIA(),
    ]);
    const indicados = limpiarParticipantes(f.participantes);
    const tipo = f.archivo_nombre ? tipoArchivoMinuta(f.archivo_nombre) : null;
    let transcripcion = f.transcripcion?.trim() ? f.transcripcion : null;
    let pdf: ArchivoGemini | null = null;

    if (!transcripcion) {
      if (!f.archivo_ruta || !tipo) throw new Error("minuta-sin-fuente");
      const datos = await descargar(f.archivo_ruta);
      if (tipo.formato === "docx") transcripcion = textoDeDocx(datos, inflar);
      else if (tipo.formato === "texto") transcripcion = textoPlano(datos);
      else if (tipo.formato === "subtitulos") transcripcion = textoDeSubtitulos(textoPlano(datos));
      else {
        const archivo = await subirArchivoAGemini(datos, tipo.mime, f.archivo_nombre ?? "archivo", limite);
        enGemini.push(archivo);
        if (tipo.formato === "pdf") pdf = archivo;
        else {
          const r = await pedirAGemini({
            sistema: INSTRUCCIONES_TRANSCRIPCION,
            partes: [{ text: contextoTranscripcion(indicados) }, { fileData: { mimeType: archivo.mimeType, fileUri: archivo.uri } }],
            temperatura: 0.1, maxTokens: 65_536, esperaMs: 210_000, limite, modelos: modelosTranscripcion(),
          });
          if (r.cortada) console.warn(`[minutas] ${minutaId}: la transcripción llegó al máximo de tokens`);
          transcripcion = limpiarTranscripcion(r.texto);
        }
      }
      if (transcripcion !== null) {
        transcripcion = transcripcion.slice(0, MAX_TRANSCRIPCION);
        if (!transcripcion.trim()) throw new Error("minuta-vacia");
        // Se guarda ya: si la minuta falla, «Volver a intentar» no tiene que volver a transcribir el audio.
        unwrap(await db().from("minutas").update({ transcripcion }).eq("id", minutaId));
      }
    }

    const contexto = contextoMinuta({
      tablero: { codigo: tablero?.codigo ?? null, nombre: tablero?.nombre ?? "" }, titulo: f.titulo, fechaReunion: f.fecha_reunion,
      participantes: indicados, personas, presencial: f.origen === "grabacion",
    });
    const partes: ParteGemini[] = transcripcion
      ? [{ text: contexto }, { text: transcripcionParaModelo(transcripcion) }]
      : [{ text: contexto }, { fileData: { mimeType: pdf!.mimeType, fileUri: pdf!.uri } }, { text: "La transcripción de la reunión es el documento PDF adjunto." }];
    const r = await pedirAGemini({
      sistema: INSTRUCCIONES_MINUTA, partes, esquema: ESQUEMA_MINUTA, temperatura: 0.2, maxTokens: 16_384, esperaMs: 100_000, limite, modelos: modelosMinuta(),
    });
    const leida = leerRespuestaMinuta(r.texto);
    if (!leida) throw new Error("ia-sin-respuesta");
    const resultado = armarResultado(leida, personas, indicados);

    // El plan de acción y luego la minuta (si se borró mientras tanto, la base avisa con minuta-no-encontrada).
    unwrap(await db().rpc("minuta_reemplazar_acciones", {
      p_minuta: minutaId,
      p_acciones: resultado.acciones.map((a) => ({ ...a, estado: "pendiente" })) as unknown as Json,
    }));
    const audio = tipo?.origen === "audio" && f.archivo_ruta ? f.archivo_ruta : null;
    unwrap(await db().from("minutas").update({
      estado: "borrador", contenido: resultado.contenido as unknown as Json, participantes: resultado.participantes as unknown as Json,
      modelo: r.modelo, error: null, procesando_desde: null, ...(audio ? { archivo_ruta: null } : {}),
    }).eq("id", minutaId).eq("estado", "procesando"));
    // El audio se borra al terminar (decisión del usuario): queda su transcripción.
    if (audio) await db().storage.from(BUCKET).remove([audio]);
  } catch (e) {
    console.error(`[minutas] ${minutaId}: ${e instanceof Error ? e.message : String(e)}`);
    await db().from("minutas").update({ estado: "error", error: mensajeDeError(e), procesando_desde: null })
      .eq("id", minutaId).eq("estado", "procesando");
  } finally {
    for (const a of enGemini) await borrarArchivoDeGemini(a.nombre);
  }
}

/** «Volver a generar» (o reintentar un error): con la transcripción guardada, o con el archivo si todavía no la hay. */
export async function regenerarMinuta(tablero: Tablero, acceso: Acceso, me: AppUser, minutaId: unknown): Promise<string> {
  const { f, m } = await minutaEditable(tablero, acceso, me, minutaId);
  if (m.estado === "grabando") throw new ErrorTablero(409, "Primero termina la grabación");
  if (m.estado === "procesando") throw new ErrorTablero(409, "Ya se está procesando");
  if (m.estado === "publicada") throw new ErrorTablero(409, "Ya está publicada; edítala a mano");
  const conFuente = !!f.transcripcion?.trim() || !!f.archivo_ruta || (f.origen === "grabacion" && (await partesRecuperables(f.id)));
  if (!conFuente) throw new ErrorTablero(409, MENSAJES["minuta-sin-fuente"]);
  if ((await contarRecientes(me.uid)) >= MAX_POR_HORA * 2) throw new ErrorTablero(429, "Demasiados intentos seguidos; espera un rato");
  // Solo si sigue como se leyó (otro pudo haberla lanzado en el mismo instante).
  let q = db().from("minutas").update({ estado: "procesando", procesando_desde: ahora(), error: null }).eq("id", f.id).eq("estado", f.estado);
  q = f.procesando_desde ? q.eq("procesando_desde", f.procesando_desde) : q.is("procesando_desde", null);
  const hecho = unwrap(await q.select("id")) ?? [];
  if (!hecho.length) throw new ErrorTablero(409, "Otra persona acaba de cambiarla; vuelve a intentarlo");
  return f.id;
}

// ── Grabar en la app, por partes (2026-12-28) ────────────────────────────────

const TITULO_GRABACION = "Reunión presencial";

/**
 * Empieza una grabación: la minuta nace «grabando» (la ve solo quien puede editarla) y va recibiendo sus partes. El id lo pone
 * el navegador, así un reintento tras perder la respuesta no crea otra.
 */
export async function iniciarGrabacion(tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>): Promise<string> {
  const minutaId = d.minutaId;
  if (!esUuid(minutaId)) throw new ErrorTablero(400, "Grabación inválida");
  const [permiso, ya, recientes] = await Promise.all([
    permisoDe(acceso, tablero),
    leer(db().from("minutas").select("tablero_id, creado_por, origen").eq("id", minutaId).maybeSingle()),
    contarRecientes(me.uid),
  ]);
  if (!permiso.subir) throw new ErrorTablero(403, "No puedes subir llamadas a este tablero");
  if (ya) {
    if (ya.tablero_id === tablero.id && ya.creado_por === me.uid && ya.origen === "grabacion") return minutaId;
    throw new ErrorTablero(409, "Grabación inválida");
  }
  if (recientes >= MAX_POR_HORA) {
    throw new ErrorTablero(429, `Llegaste al máximo de ${MAX_POR_HORA} llamadas por hora (cuida la cuota gratuita de Gemini). Se volverá a intentar sola.`);
  }
  const fechaReunion = fechaValida(d.fechaReunion);
  if (!fechaReunion) throw new ErrorTablero(400, "La fecha de la reunión no es válida");
  const participantes = await participantesValidos(limpiarParticipantes(d.participantes));
  try {
    unwrap(await db().from("minutas").insert({
      id: minutaId, tablero_id: tablero.id, titulo: textoCorto(d.titulo, LIMITES_MINUTA.titulo) || TITULO_GRABACION,
      fecha_reunion: fechaReunion, estado: "grabando", origen: "grabacion", participantes: participantes as unknown as Json,
      creado_por: me.uid, creado_email: me.email, creado_nombre: nombreDe(me),
    }));
  } catch (e) {
    // Dos reintentos a la vez: el otro ya la creó.
    if (e instanceof DbError && e.code === PG.uniqueViolation) return minutaId;
    throw e;
  }
  return minutaId;
}

/** La minuta de una grabación que sigue abierta (para recibir partes o terminarla). */
async function grabacionAbierta(tablero: Tablero, acceso: Acceso, me: AppUser, minutaId: unknown): Promise<FilaMinuta> {
  const { f } = await minutaEditable(tablero, acceso, me, minutaId);
  if (f.origen !== "grabacion") throw new ErrorTablero(400, "Esta minuta no es una grabación");
  if (f.estado !== "grabando") throw new ErrorTablero(409, "Esta grabación ya terminó");
  return f;
}

const rutaDeParte = (tableroId: string, minutaId: string, numero: number, tipo: string) =>
  `${carpetaDe(tableroId, minutaId)}${nombreDeParte(numero, tipo)}`;

/** Paso 1 de subir una parte: la URL firmada para subirla directo a Storage, o `yaEsta` si ya había llegado (el navegador
 *  reintenta cuando pierde una respuesta). */
export async function prepararParte(
  tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>,
): Promise<{ yaEsta: true } | { yaEsta: false; ruta: string; token: string }> {
  const f = await grabacionAbierta(tablero, acceso, me, d.minutaId);
  const v = validarParte(d);
  if (!v.ok) throw new ErrorTablero(400, v.error);
  const ya = unwrap(await db().from("minuta_partes").select("id").eq("minuta_id", f.id).eq("numero", v.parte.numero).maybeSingle());
  if (ya) return { yaEsta: true };
  const ruta = rutaDeParte(tablero.id, f.id, v.parte.numero, v.parte.tipo);
  // upsert: si una subida anterior llegó a Storage pero no se confirmó, esta la reemplaza.
  const firmada = await db().storage.from(BUCKET).createSignedUploadUrl(ruta, { upsert: true });
  if (firmada.error) throw new Error(firmada.error.message);
  return { yaEsta: false, ruta, token: firmada.data.token };
}

/** Paso 2: la parte ya está en Storage → queda «subida» y la ruta la transcribe en segundo plano (devuelve su id). */
export async function confirmarParte(tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>): Promise<string> {
  const f = await grabacionAbierta(tablero, acceso, me, d.minutaId);
  const v = validarParte(d);
  if (!v.ok) throw new ErrorTablero(400, v.error);
  const p = v.parte;
  const ruta = rutaDeParte(tablero.id, f.id, p.numero, p.tipo);
  const tamano = await tamanoEnStorage(ruta);
  if (tamano === null) throw new ErrorTablero(400, "La parte no llegó a guardarse; vuelve a intentarlo");
  try {
    const r = unwrap(await db().from("minuta_partes").insert({
      minuta_id: f.id, tablero_id: tablero.id, numero: p.numero, ruta, tipo: p.tipo, tamano: tamano || p.tamano,
      inicio_seg: p.inicioSeg, duracion_seg: p.duracionSeg,
    }).select("id").single())!;
    return r.id;
  } catch (e) {
    if (e instanceof DbError && e.code === PG.uniqueViolation) {
      // Ya estaba: el navegador reintentó tras perder la respuesta.
      const ya = unwrap(await db().from("minuta_partes").select("id").eq("minuta_id", f.id).eq("numero", p.numero).maybeSingle());
      if (ya) return ya.id;
    }
    throw e;
  }
}

/**
 * Termina una grabación con su título, fecha y participantes: pasa a «procesando» y `lanzar` le dice a la ruta que lance
 * procesarMinuta (transcribe lo que falte y arma la minuta). `partes`: cuántas subió el navegador; si aquí hay menos, alguna
 * aún está subiendo. Si ya estaba terminada (el navegador reintenta tras perder la respuesta), no hace nada.
 */
export async function terminarGrabacion(
  tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>,
): Promise<{ minutaId: string; lanzar: boolean }> {
  const { f } = await minutaEditable(tablero, acceso, me, d.minutaId);
  if (f.origen !== "grabacion") throw new ErrorTablero(400, "Esta minuta no es una grabación");
  if (f.estado !== "grabando") return { minutaId: f.id, lanzar: false };
  const titulo = textoCorto(d.titulo, LIMITES_MINUTA.titulo) || f.titulo;
  const fechaReunion = d.fechaReunion === undefined ? f.fecha_reunion : fechaValida(d.fechaReunion);
  if (!fechaReunion) throw new ErrorTablero(400, "La fecha de la reunión no es válida");
  const participantes = d.participantes === undefined
    ? limpiarParticipantes(f.participantes)
    : await participantesValidos(limpiarParticipantes(d.participantes));
  const cuenta = await db().from("minuta_partes").select("id", { count: "exact", head: true }).eq("minuta_id", f.id);
  if (cuenta.error) throw new Error(cuenta.error.message);
  const total = cuenta.count ?? 0;
  if (!total) throw new ErrorTablero(409, "No llegó ninguna parte de la grabación");
  if (typeof d.partes === "number" && d.partes > total) throw new ErrorTablero(409, "Todavía hay partes subiéndose; espera un momento");
  const hecho = unwrap(await db().from("minutas").update({
    titulo, fecha_reunion: fechaReunion, participantes: participantes as unknown as Json, partes_total: total,
    estado: "procesando", procesando_desde: ahora(), error: null,
  }).eq("id", f.id).eq("estado", "grabando").select("id")) ?? [];
  return { minutaId: f.id, lanzar: hecho.length > 0 };
}

/** ¿Se puede volver a armar? Todas sus partes están transcritas o conservan su audio. */
async function partesRecuperables(minutaId: string): Promise<boolean> {
  const ps = await leerFilas(db().from("minuta_partes").select("estado, ruta").eq("minuta_id", minutaId));
  return ps.length > 0 && ps.every((p) => p.estado === "lista" || !!p.ruta);
}

/** El error de una parte cuyo audio Gemini no puede leer (reintentarla no sirve de nada). */
const AUDIO_ILEGIBLE = "Gemini no pudo leer su audio.";
const mensajeDeErrorParte = (e: unknown) => (e instanceof Error && e.message === "ia-archivo" ? AUDIO_ILEGIBLE : mensajeDeError(e));

/**
 * Transcribe una parte (después de responder, con after(); o desde procesarMinuta, las que falten). La toma solo si nadie más
 * la tiene, le pide a Gemini su texto con el final de la anterior para seguir el hilo, la guarda y borra su audio; si falla,
 * queda «error» con su audio para reintentar. Al final, si la grabación ya terminó y era lo último, arma la minuta.
 */
export async function transcribirParte(parteId: string, limite: number): Promise<void> {
  let archivo: ArchivoGemini | null = null;
  let p: FilaParte | null = null;
  try {
    if (unwrap(await db().rpc("minuta_reclamar_parte", { p_parte: parteId })) !== true) return;
    p = unwrap(await db().from("minuta_partes").select("*").eq("id", parteId).maybeSingle());
    if (!p?.ruta) return;
    const [minuta, anterior] = await Promise.all([
      leer(db().from("minutas").select("participantes").eq("id", p.minuta_id).maybeSingle()),
      p.numero > 1
        ? leer(db().from("minuta_partes").select("transcripcion").eq("minuta_id", p.minuta_id).eq("numero", p.numero - 1).maybeSingle())
        : Promise.resolve(null),
    ]);
    if (!minuta) return; // se borró mientras tanto
    archivo = await subirArchivoAGemini(await descargar(p.ruta), mimeParaGemini(p.tipo), `parte-${p.numero}`, limite);
    const r = await pedirAGemini({
      sistema: INSTRUCCIONES_TRANSCRIPCION,
      partes: [
        { text: contextoParte({
          numero: p.numero, participantes: limpiarParticipantes(minuta.participantes), anterior: finalDeTranscripcion(anterior?.transcripcion ?? null),
        }) },
        { fileData: { mimeType: archivo.mimeType, fileUri: archivo.uri } },
      ],
      temperatura: 0.1, maxTokens: 32_768, esperaMs: 120_000, limite, modelos: modelosTranscripcion(), vacioValido: true,
    });
    if (r.cortada) console.warn(`[minutas] parte ${p.id}: la transcripción llegó al máximo de tokens`);
    unwrap(await db().from("minuta_partes").update({
      estado: "lista", transcripcion: textoDeParte(limpiarTranscripcion(r.texto)), modelo: r.modelo, error: null, ruta: null, procesando_desde: null,
    }).eq("id", p.id));
    // El audio se borra en cuanto queda su transcripción (decisión del usuario: no se guardan audios).
    await db().storage.from(BUCKET).remove([p.ruta]);
  } catch (e) {
    console.error(`[minutas] parte ${parteId}: ${e instanceof Error ? e.message : String(e)}`);
    if (p) await db().from("minuta_partes").update({ estado: "error", error: mensajeDeErrorParte(e), procesando_desde: null }).eq("id", p.id);
  } finally {
    if (archivo) await borrarArchivoDeGemini(archivo.nombre);
  }
  if (!p) return;
  try {
    await intentarArmar(p.minuta_id, limite);
  } catch (e) {
    console.error(`[minutas] ${p.minuta_id} (armar): ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Si la grabación ya terminó y ninguna parte está por transcribirse, une los textos (con la hora corrida desde el inicio) y
 * arma la minuta. Lo hace UN solo proceso: el que logra guardar la transcripción. Una parte que falló deja la minuta en
 * «error» («Volver a intentar» la reintenta), salvo que Gemini no pueda leer su audio tras INTENTOS_POR_PARTE intentos: esa
 * se salta (la transcripción dice que falta) para no perder la reunión entera por un pedazo.
 */
async function intentarArmar(minutaId: string, limite: number): Promise<void> {
  const [f, partes] = await Promise.all([
    leer(db().from("minutas").select("estado, origen, transcripcion").eq("id", minutaId).maybeSingle()),
    leerFilas(db().from("minuta_partes").select("id, numero, ruta, inicio_seg, estado, transcripcion, error, intentos").eq("minuta_id", minutaId)),
  ]);
  if (!f || f.estado !== "procesando" || f.origen !== "grabacion" || f.transcripcion) return;
  if (!partes.length || partes.some((p) => p.estado === "subida" || p.estado === "transcribiendo")) return;
  partes.sort((a, b) => a.numero - b.numero);
  const comoError = (error: string) => db().from("minutas").update({ estado: "error", error, procesando_desde: null })
    .eq("id", minutaId).eq("estado", "procesando").is("transcripcion", null);
  const perdida = (p: (typeof partes)[number]) => p.estado === "error" && p.error === AUDIO_ILEGIBLE && p.intentos >= INTENTOS_POR_PARTE;
  const reintentable = partes.find((p) => p.estado === "error" && !perdida(p));
  if (reintentable) {
    await comoError(`No se pudo transcribir la parte ${reintentable.numero} de la grabación. ${reintentable.error ?? ""}`.trim());
    return;
  }
  const perdidas = partes.filter(perdida);
  if (perdidas.length === partes.length) {
    await comoError(`No se pudo transcribir la grabación. ${AUDIO_ILEGIBLE}`);
    return;
  }
  const transcripcion = unirPartes(partes.map((p) => ({
    numero: p.numero, inicioSeg: p.inicio_seg,
    // La marca va en 00:00: unirPartes la corre al minuto en que empezó la parte.
    transcripcion: perdida(p) ? `[00:00] [Falta la parte ${p.numero} de la grabación: no se pudo transcribir]` : p.transcripcion,
  }))).slice(0, MAX_TRANSCRIPCION);
  if (!partes.some((p) => !perdida(p) && p.transcripcion?.trim())) {
    await comoError(MENSAJES["grabacion-vacia"]);
    return;
  }
  const tomada = unwrap(await db().from("minutas").update({ transcripcion, procesando_desde: ahora() })
    .eq("id", minutaId).eq("estado", "procesando").is("transcripcion", null).select("id")) ?? [];
  if (!tomada.length) return;
  // Las partes que no se pudieron transcribir ya no se reintentan: su audio también se borra.
  const audios = perdidas.map((p) => p.ruta).filter((r): r is string => !!r);
  if (audios.length) {
    await db().from("minuta_partes").update({ ruta: null }).in("id", perdidas.map((p) => p.id));
    await db().storage.from(BUCKET).remove(audios);
  }
  await procesarMinuta(minutaId, limite);
}

// ── Guardar, publicar, marcar, borrar, bajar ─────────────────────────────────

/** Guarda el borrador (o una publicada que se corrige) y, con `publicar`, la publica. */
export async function guardarMinuta(tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>): Promise<void> {
  const { f, m } = await minutaEditable(tablero, acceso, me, d.minutaId);
  if (m.estado !== "borrador" && m.estado !== "publicada") throw new ErrorTablero(409, "Todavía no está lista para editarse");
  const v = validarEdicion(d);
  if (!v.ok) throw new ErrorTablero(400, v.error);
  const { edicion } = v;
  const actuales = (await leerFilas(db().from("minuta_acciones").select("*").eq("minuta_id", f.id))).map(aAccion);
  // Responsables que no existen en el directorio quedan sin persona (con su nombre si lo traían).
  const ids = [...new Set(edicion.acciones.map((a) => a.responsablePersonaId).filter((x): x is string => !!x))];
  const existen = new Set(ids.length ? (unwrap(await db().from("personas").select("id").in("id", ids)) ?? []).map((p) => p.id) : []);
  const acciones = accionesParaGuardar(
    edicion.acciones.map((a) => (a.responsablePersonaId && !existen.has(a.responsablePersonaId) ? { ...a, responsablePersonaId: null } : a)),
    actuales, ahora(), me.uid,
  );
  unwrap(await db().rpc("minuta_reemplazar_acciones", { p_minuta: f.id, p_acciones: acciones as unknown as Json }));
  const publicar = d.publicar === true && m.estado === "borrador";
  unwrap(await db().from("minutas").update({
    titulo: edicion.titulo, fecha_reunion: edicion.fechaReunion,
    participantes: (await participantesValidos(edicion.participantes)) as unknown as Json, contenido: edicion.contenido as unknown as Json,
    editado_nombre: nombreDe(me), editado_at: ahora(),
    ...(publicar ? { estado: "publicada", publicado_nombre: nombreDe(me), publicado_at: ahora() } : {}),
  }).eq("id", f.id));
}

/** Marca una acción de una minuta publicada como hecha (o la regresa a pendiente). */
export async function marcarAccionMinuta(tablero: Tablero, acceso: Acceso, me: AppUser, d: Record<string, unknown>): Promise<void> {
  if (!esUuid(d.accionId)) throw new ErrorTablero(400, "Acción inválida");
  const a = unwrap(await db().from("minuta_acciones").select("*").eq("id", d.accionId).eq("tablero_id", tablero.id).maybeSingle());
  if (!a) throw new ErrorTablero(404, "Esa acción ya no existe");
  const { m, permiso } = await minutaVisible(tablero, acceso, me, a.minuta_id);
  if (!marcaAccion(m, { responsablePersonaId: a.responsable_persona_id }, permiso, me.uid, acceso.usuario.personaId)) {
    throw new ErrorTablero(403, "Solo su responsable o quien edita la minuta puede marcarla");
  }
  const hecha = d.hecha === true;
  unwrap(await db().from("minuta_acciones").update(hecha
    ? { estado: "hecha", hecha_at: ahora(), hecha_por: me.uid }
    : { estado: "pendiente", hecha_at: null, hecha_por: null }).eq("id", a.id));
}

export async function borrarMinuta(tablero: Tablero, acceso: Acceso, me: AppUser, minutaId: unknown): Promise<void> {
  const { f } = await minutaEditable(tablero, acceso, me, minutaId);
  unwrap(await db().from("minutas").delete().eq("id", f.id));
  // Lo que haya quedado en su carpeta de Storage (el archivo, o una subida que no se usó).
  const carpeta = carpetaDe(tablero.id, f.id).replace(/\/$/, "");
  const lista = await db().storage.from(BUCKET).list(carpeta);
  const rutas = (lista.data ?? []).map((o) => `${carpeta}/${o.name}`);
  if (f.archivo_ruta && !rutas.includes(f.archivo_ruta)) rutas.push(f.archivo_ruta);
  if (rutas.length) await db().storage.from(BUCKET).remove(rutas);
}

/** Enlace firmado (2 minutos) para bajar el documento original. */
export async function enlaceArchivo(tablero: Tablero, acceso: Acceso, me: AppUser, minutaId: unknown): Promise<string> {
  const { f } = await minutaVisible(tablero, acceso, me, minutaId);
  if (!f.archivo_ruta || !f.archivo_nombre) throw new ErrorTablero(404, "El archivo original ya no está (los audios se borran al terminar)");
  const firmada = await db().storage.from(BUCKET).createSignedUrl(f.archivo_ruta, 120);
  if (firmada.error) throw new Error(firmada.error.message);
  return urlConNombreDeDescarga(firmada.data.signedUrl, f.archivo_nombre);
}
