// Minutas de llamadas (2026-12-24). En cada tablero se sube la transcripción de una llamada (el Word que genera Meet, un PDF,
// un texto o subtítulos .vtt/.srt) o su audio, y Gemini arma la minuta: resumen, temas tratados, acuerdos, plan de acción con
// responsables, pendientes y riesgos, y participantes. PURO: tipos, qué archivos se aceptan, quién ve y edita qué, y la
// validación de lo que manda el navegador. Lo que se le pide a la IA vive en minutas-ia.ts; leer el Word, en minutas-texto.ts.
//
// Decisiones del usuario (2026-12-24): en TODOS los tableros (pestaña «Minutas» junto a Tabla y Gantt); la minuta nace como
// BORRADOR y alguien la publica; las acciones NO se vuelven elementos del tablero (se siguen aquí: Pendiente / Hecha); el
// audio se borra al terminar (queda la transcripción) y el documento se guarda como adjunto; sube y edita quien edita el
// tablero (Admin, el PM del proyecto y su backup) y la ven todos los que ven el tablero; sin avisos a los responsables por ahora.
// Propuestas mías: quien en el tablero solo ve «lo suyo» (p. ej. el PM en Iniciativas) solo ve las minutas que él subió; el
// responsable de una acción puede marcarla como hecha.
// 2026-12-28 (pedido del usuario): grabar reuniones presenciales desde la app (el APK de Android), por partes que se transcriben
// mientras la reunión sigue (minutas-grabacion.ts). Mientras se graba, la minuta está «grabando» y la ve quien puede editarla.

import { puede, reglaQueAplica, type ReglaPermiso, type TableroRef, type UsuarioTableros } from "./permisos";
import { fechaValida } from "./tipos-columna/tipo";

// ── Tipos ────────────────────────────────────────────────────────────────────

/** «grabando»: una reunión que se está grabando en la app, por partes (minutas-grabacion.ts). */
export const ESTADOS_MINUTA = ["grabando", "procesando", "borrador", "publicada", "error"] as const;
export type EstadoMinuta = (typeof ESTADOS_MINUTA)[number];
export type OrigenMinuta = "documento" | "audio" | "texto" | "grabacion";
export type EstadoAccion = "pendiente" | "hecha";

export interface TemaMinuta { tema: string; detalle: string }
export interface ContenidoMinuta { resumen: string; temas: TemaMinuta[]; acuerdos: string[]; pendientes: string[] }
/** Un participante: del directorio (personaId) o alguien de fuera (solo el nombre). */
export interface ParticipanteMinuta { personaId: string | null; nombre: string }

export interface AccionMinuta {
  id: string;
  accion: string;
  /** Del directorio; si no, responsableTexto (alguien de fuera, o el nombre que dijo la IA y no se encontró). Ninguno = sin asignar. */
  responsablePersonaId: string | null;
  responsableTexto: string | null;
  fechaCompromiso: string | null;
  estado: EstadoAccion;
  hechaAt: string | null;
  hechaPor: string | null;
}

export interface ArchivoMinuta {
  nombre: string;
  tipo: string | null;
  tamano: number | null;
  /** Sigue guardado y se puede bajar (el audio se borra al terminar: queda solo su nombre). */
  disponible: boolean;
}

/** Cómo van las partes de una grabación hecha en la app. */
export interface ResumenPartes {
  /** Las que ya subieron. */
  total: number;
  /** Ya transcritas. */
  listas: number;
  conError: number;
  /** Lo grabado (suma de lo que duran las partes subidas). */
  segundos: number;
  /** Cuándo llegó la última (para notar una grabación que se cortó). */
  ultimaAt: string | null;
}

export interface Minuta {
  id: string;
  tableroId: string;
  titulo: string;
  /** AAAA-MM-DD. */
  fechaReunion: string;
  estado: EstadoMinuta;
  origen: OrigenMinuta;
  archivo: ArchivoMinuta | null;
  /** Solo las grabadas en la app. */
  partes: ResumenPartes | null;
  participantes: ParticipanteMinuta[];
  contenido: ContenidoMinuta | null;
  acciones: AccionMinuta[];
  tieneTranscripcion: boolean;
  modelo: string | null;
  error: string | null;
  procesandoDesde: string | null;
  creadoPor: string | null;
  creadoNombre: string;
  creadoAt: string;
  editadoNombre: string | null;
  editadoAt: string | null;
  publicadoNombre: string | null;
  publicadoAt: string | null;
}

/** Una minuta como la ve quien la pide: con lo que puede hacer en ella. */
export interface MinutaVista extends Minuta {
  puedoEditar: boolean;
  /** Ids de las acciones que puede marcar como hechas (si la minuta está publicada). */
  accionesQueMarco: string[];
}

// ── Archivos que se aceptan ──────────────────────────────────────────────────

/** El límite del bucket «tableros» de Storage. */
export const MAX_ARCHIVO_MINUTA = 50 * 1024 * 1024;
/** Texto pegado: unos 400 mil caracteres (≈ 100 mil tokens, varias horas de reunión). */
export const MAX_TEXTO_MINUTA = 400_000;

export type FormatoMinuta = "docx" | "pdf" | "texto" | "subtitulos" | "audio";
export interface TipoArchivoMinuta { formato: FormatoMinuta; origen: "documento" | "audio"; mime: string }

const doc = (formato: FormatoMinuta, mime: string): TipoArchivoMinuta => ({ formato, origen: "documento", mime });
const audio = (mime: string): TipoArchivoMinuta => ({ formato: "audio", origen: "audio", mime });

/** Por extensión. Audio: los formatos que la API de Gemini documenta (wav, mp3, aiff, aac, ogg, flac) y los de teléfono
 *  (m4a, webm) que documenta su versión de Vertex. */
const POR_EXTENSION: Record<string, TipoArchivoMinuta> = {
  docx: doc("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
  pdf: doc("pdf", "application/pdf"),
  txt: doc("texto", "text/plain"),
  md: doc("texto", "text/plain"),
  vtt: doc("subtitulos", "text/vtt"),
  srt: doc("subtitulos", "text/plain"),
  mp3: audio("audio/mp3"),
  wav: audio("audio/wav"),
  aif: audio("audio/aiff"),
  aiff: audio("audio/aiff"),
  aac: audio("audio/aac"),
  ogg: audio("audio/ogg"),
  oga: audio("audio/ogg"),
  opus: audio("audio/ogg"),
  flac: audio("audio/flac"),
  m4a: audio("audio/mp4"),
  webm: audio("audio/webm"),
};

/** Para el `accept` del selector de archivos. */
export const ACEPTA_ARCHIVO_MINUTA = Object.keys(POR_EXTENSION).map((e) => `.${e}`).join(",");

const extension = (nombre: string) => /\.([a-z0-9]+)$/i.exec(nombre.trim())?.[1]?.toLowerCase() ?? "";

export function tipoArchivoMinuta(nombre: string): TipoArchivoMinuta | null {
  return POR_EXTENSION[extension(nombre)] ?? null;
}

/** Por qué no se acepta un archivo; null = se acepta. */
export function motivoRechazoArchivo(nombre: string, tamano: number): string | null {
  const ext = extension(nombre);
  const tipo = POR_EXTENSION[ext];
  if (!tipo) {
    if (ext === "doc") return "Ese Word es del formato viejo (.doc): ábrelo y guárdalo como .docx.";
    if (ext === "gdoc") return "Ese es un acceso directo de Google Docs: abre el documento y descárgalo como Word (Archivo → Descargar → Microsoft Word).";
    if (["mp4", "mov", "mkv", "avi", "wmv", "m4v"].includes(ext)) {
      return "Los videos no se aceptan (pesan mucho). Sube la transcripción de Meet (Word) o solo el audio de la llamada.";
    }
    return "Formato no aceptado. Sube un Word (.docx), un PDF, un texto (.txt, .vtt, .srt) o un audio (mp3, m4a, wav, ogg…).";
  }
  if (!(tamano > 0)) return "El archivo está vacío.";
  if (tamano > MAX_ARCHIVO_MINUTA) {
    return tipo.origen === "audio"
      ? "El audio pasa de 50 MB. Expórtalo en MP3 o M4A a calidad normal (una hora pesa unos 30 MB)."
      : "El archivo pasa de 50 MB.";
  }
  return null;
}

// ── Permisos ─────────────────────────────────────────────────────────────────

export interface PermisoMinutas {
  ver: boolean;
  /** Puede subir llamadas a este tablero. */
  subir: boolean;
  /** Edita, publica y borra cualquier minuta del tablero: Admin, o quien edita el tablero completo (el PM del proyecto y su backup). */
  todo: boolean;
  /** En el tablero solo ve «lo suyo»: de las minutas, solo las que él subió. */
  soloLasSuyas: boolean;
}

/** Lo que el usuario puede hacer con las minutas de un tablero, con el MISMO motor de permisos del tablero.
 *  `pmDeAlgunaFila`: es el PM de alguna fila de este tablero (PML), donde edita valores aunque su rol solo vea. */
export function permisoMinutas(u: UsuarioTableros, t: TableroRef, reglas: ReglaPermiso[], pmDeAlgunaFila = false): PermisoMinutas {
  if (u.esAdmin) return { ver: true, subir: true, todo: true, soloLasSuyas: false };
  if (!puede(u, "ver", t, reglas)) return { ver: false, subir: false, todo: false, soloLasSuyas: false };
  const soloLoMio = !!reglaQueAplica(u, t, reglas)?.soloLoMio;
  const edita = puede(u, "editar_valor", t, reglas);
  return { ver: true, subir: edita || pmDeAlgunaFila, todo: edita && !soloLoMio, soloLasSuyas: soloLoMio };
}

type MinutaRef = Pick<Minuta, "estado" | "creadoPor">;
const esSuya = (m: MinutaRef, uid: string | null) => !!uid && m.creadoPor === uid;

/** ¿La ve? Publicada: todos los que ven el tablero. Borrador, en proceso o con error: solo quien puede editarla. */
export function veMinuta(m: MinutaRef, p: PermisoMinutas, uid: string | null): boolean {
  if (!p.ver) return false;
  if (p.soloLasSuyas) return esSuya(m, uid);
  return m.estado === "publicada" || p.todo || esSuya(m, uid);
}

/** ¿La edita (y publica, vuelve a generar, borra)? Quien edita todo el tablero, o quien la subió mientras pueda subir. */
export function editaMinuta(m: MinutaRef, p: PermisoMinutas, uid: string | null): boolean {
  return p.todo || (p.subir && esSuya(m, uid));
}

/** ¿Puede marcar esta acción como hecha (o volverla a pendiente)? En una minuta publicada: quien la edita y el responsable de la acción. */
export function marcaAccion(m: MinutaRef, a: Pick<AccionMinuta, "responsablePersonaId">, p: PermisoMinutas, uid: string | null, personaId: string | null): boolean {
  if (m.estado !== "publicada" || !veMinuta(m, p, uid)) return false;
  return editaMinuta(m, p, uid) || (!!personaId && a.responsablePersonaId === personaId);
}

// ── Estado ───────────────────────────────────────────────────────────────────

/** Un proceso dura a lo más 5 minutos (el límite de la función en Vercel). Si lleva más que esto, se cortó. */
export const MINUTOS_SIN_TERMINAR = 7;
export const MENSAJE_PROCESO_CORTADO = "El proceso se cortó antes de terminar. Vuelve a intentarlo.";

export function seCortoElProceso(m: Pick<Minuta, "estado" | "procesandoDesde">, ahoraMs: number): boolean {
  if (m.estado !== "procesando") return false;
  const desde = m.procesandoDesde ? Date.parse(m.procesandoDesde) : Number.NaN;
  return !Number.isFinite(desde) || ahoraMs - desde > MINUTOS_SIN_TERMINAR * 60_000;
}

/** Cómo se muestra: un proceso que se cortó se ve como error (y se puede volver a intentar). */
export function conEstadoVisible<M extends Pick<Minuta, "estado" | "procesandoDesde" | "error">>(m: M, ahoraMs: number): M {
  return seCortoElProceso(m, ahoraMs) ? { ...m, estado: "error", error: MENSAJE_PROCESO_CORTADO } : m;
}

// ── Lo que manda el navegador al guardar un borrador ─────────────────────────

export const LIMITES_MINUTA = {
  titulo: 200, resumen: 8000, tema: 200, detalle: 3000, item: 1500, nombre: 120,
  temas: 40, lista: 80, acciones: 100, participantes: 80,
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** Texto de una línea: espacios de más fuera, recortado. */
export function textoCorto(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Texto de varias líneas: sin espacios al final de cada línea ni más de una línea en blanco seguida. */
export function textoLargo(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t]+$/g, "")).join("\n")
    .replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function limpiarContenido(v: unknown): ContenidoMinuta {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const L = LIMITES_MINUTA;
  return {
    resumen: textoLargo(o.resumen, L.resumen),
    temas: lista(o.temas).map((t) => {
      const x = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
      return { tema: textoCorto(x.tema, L.tema), detalle: textoLargo(x.detalle, L.detalle) };
    }).filter((t) => t.tema || t.detalle).slice(0, L.temas),
    acuerdos: lista(o.acuerdos).map((a) => textoLargo(a, L.item)).filter(Boolean).slice(0, L.lista),
    pendientes: lista(o.pendientes).map((a) => textoLargo(a, L.item)).filter(Boolean).slice(0, L.lista),
  };
}

export function limpiarParticipantes(v: unknown): ParticipanteMinuta[] {
  const vistos = new Set<string>();
  const salida: ParticipanteMinuta[] = [];
  for (const x of lista(v)) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const nombre = textoCorto(o.nombre, LIMITES_MINUTA.nombre);
    const personaId = esUuid(o.personaId) ? o.personaId : null;
    if (!nombre) continue;
    const clave = personaId ?? `n:${nombre.toLowerCase()}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push({ personaId, nombre });
    if (salida.length >= LIMITES_MINUTA.participantes) break;
  }
  return salida;
}

export interface AccionEditada {
  /** La acción que ya existía (para conservar cuándo se marcó hecha); null = nueva. */
  id: string | null;
  accion: string;
  responsablePersonaId: string | null;
  responsableTexto: string | null;
  fechaCompromiso: string | null;
  estado: EstadoAccion;
}

export interface EdicionMinuta {
  titulo: string;
  fechaReunion: string;
  participantes: ParticipanteMinuta[];
  contenido: ContenidoMinuta;
  acciones: AccionEditada[];
}

export function validarEdicion(v: unknown): { ok: true; edicion: EdicionMinuta } | { ok: false; error: string } {
  if (!v || typeof v !== "object") return { ok: false, error: "Datos inválidos" };
  const o = v as Record<string, unknown>;
  const titulo = textoCorto(o.titulo, LIMITES_MINUTA.titulo);
  if (!titulo) return { ok: false, error: "La minuta necesita un título" };
  const fechaReunion = fechaValida(o.fechaReunion);
  if (!fechaReunion) return { ok: false, error: "La fecha de la reunión no es válida" };
  const crudas = lista(o.acciones);
  if (crudas.length > LIMITES_MINUTA.acciones) return { ok: false, error: `Máximo ${LIMITES_MINUTA.acciones} acciones` };
  const acciones: AccionEditada[] = [];
  for (const x of crudas) {
    const a = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const accion = textoLargo(a.accion, LIMITES_MINUTA.item).replace(/\s*\n\s*/g, " ");
    if (!accion) continue; // una fila vacía se descarta
    const personaId = esUuid(a.responsablePersonaId) ? a.responsablePersonaId : null;
    acciones.push({
      id: esUuid(a.id) ? a.id : null,
      accion,
      responsablePersonaId: personaId,
      responsableTexto: personaId ? null : textoCorto(a.responsableTexto, LIMITES_MINUTA.nombre) || null,
      fechaCompromiso: a.fechaCompromiso ? fechaValida(a.fechaCompromiso) : null,
      estado: a.estado === "hecha" ? "hecha" : "pendiente",
    });
  }
  return {
    ok: true,
    edicion: { titulo, fechaReunion, participantes: limpiarParticipantes(o.participantes), contenido: limpiarContenido(o.contenido), acciones },
  };
}

/** Las acciones como se guardan: conserva el id (y cuándo y quién la marcó hecha) de las que ya existían en ESTA minuta. */
export function accionesParaGuardar(
  editadas: AccionEditada[],
  actuales: Pick<AccionMinuta, "id" | "estado" | "hechaAt" | "hechaPor">[],
  ahoraIso: string,
  uid: string | null,
): (Omit<AccionMinuta, "id"> & { id: string | null })[] {
  const porId = new Map(actuales.map((a) => [a.id, a]));
  const usados = new Set<string>();
  return editadas.map((a) => {
    const antes = a.id && !usados.has(a.id) ? porId.get(a.id) : undefined;
    if (antes) usados.add(antes.id);
    const hecha = a.estado === "hecha";
    const seguiaHecha = hecha && antes?.estado === "hecha";
    return {
      id: antes?.id ?? null,
      accion: a.accion,
      responsablePersonaId: a.responsablePersonaId,
      responsableTexto: a.responsableTexto,
      fechaCompromiso: a.fechaCompromiso,
      estado: a.estado,
      hechaAt: hecha ? (seguiaHecha ? antes?.hechaAt ?? ahoraIso : ahoraIso) : null,
      hechaPor: hecha ? (seguiaHecha ? antes?.hechaPor ?? uid : uid) : null,
    };
  });
}

// ── Textos ───────────────────────────────────────────────────────────────────

/** «viernes 20 de diciembre de 2026». */
export function fechaLarga(fecha: string): string {
  const f = fechaValida(fecha);
  if (!f) return fecha;
  return new Intl.DateTimeFormat("es-GT", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${f}T12:00:00Z`));
}

/** «20 dic 2026». */
export function fechaCorta(fecha: string): string {
  const f = fechaValida(fecha);
  if (!f) return fecha;
  return new Intl.DateTimeFormat("es-GT", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${f}T12:00:00Z`)).replace(/\./g, "");
}

/** Quién es el responsable de una acción, para mostrarlo. */
export function nombreResponsable(a: Pick<AccionMinuta, "responsablePersonaId" | "responsableTexto">, nombreDe: (personaId: string) => string | undefined): string {
  if (a.responsablePersonaId) return nombreDe(a.responsablePersonaId) ?? a.responsableTexto ?? "—";
  return a.responsableTexto || "Sin asignar";
}

/** La minuta en texto, para pegarla en un correo o en Google Chat. */
export function minutaComoTexto(m: Pick<Minuta, "titulo" | "fechaReunion" | "participantes" | "contenido" | "acciones">, nombreDe: (personaId: string) => string | undefined): string {
  const l: string[] = [`Minuta: ${m.titulo}`, `Fecha: ${fechaLarga(m.fechaReunion)}`];
  if (m.participantes.length) l.push(`Participantes: ${m.participantes.map((p) => (p.personaId ? nombreDe(p.personaId) ?? p.nombre : p.nombre)).join(", ")}`);
  const c = m.contenido;
  if (c?.resumen) l.push("", "RESUMEN", c.resumen);
  if (c?.temas.length) l.push("", "TEMAS TRATADOS", ...c.temas.map((t) => `• ${t.tema}${t.detalle ? `: ${t.detalle}` : ""}`));
  if (c?.acuerdos.length) l.push("", "ACUERDOS Y DECISIONES", ...c.acuerdos.map((a) => `• ${a}`));
  if (m.acciones.length) {
    l.push("", "PLAN DE ACCIÓN", ...m.acciones.map((a) => {
      const fecha = a.fechaCompromiso ? fechaCorta(a.fechaCompromiso) : "sin fecha";
      return `• ${a.accion} · ${nombreResponsable(a, nombreDe)} · ${fecha}${a.estado === "hecha" ? " · hecha" : ""}`;
    }));
  }
  if (c?.pendientes.length) l.push("", "PENDIENTES Y RIESGOS", ...c.pendientes.map((p) => `• ${p}`));
  return l.join("\n");
}

// Meet nombra la transcripción «Reunión semanal (2026-12-17 10:03 GMT-6) - Transcripción» (en inglés «- Transcript») y las
// notas de Gemini «Reunión semanal - 2026/12/17 10:03 GMT-06:00 - Notas de Gemini»; al bajarla en Word, Windows cambia «:» por «_».
const FECHA_EN_NOMBRE = /(\d{4})[-/_.](\d{1,2})[-/_.](\d{1,2})/;
const SUFIJO_MEET = /\s*[-–—]\s*(transcripci[oó]n|transcript|notas de gemini|notes by gemini|grabaci[oó]n|recording)\s*$/i;
const FECHA_ENTRE_PARENTESIS = /\s*\(\s*\d{4}[-/_.]\d{1,2}[-/_.]\d{1,2}[^)]*\)\s*/g;
const FECHA_AL_FINAL = /\s*[-–—]?\s*\d{4}[-/_.]\d{1,2}[-/_.]\d{1,2}([ T_]+\d{1,2}[:_.h]\d{2}([:_.]\d{2})?)?(\s*(gmt|utc)\s*[+-]?\d{1,2}([:_.]?\d{2})?)?\s*$/i;

/** «Reunión de seguimiento (2026-12-17 10_03 GMT-6) - Transcripción.docx» → «Reunión de seguimiento» (título sugerido al elegir el archivo). */
export function tituloDeArchivo(nombre: string): string {
  const sinExtension = nombre.replace(/\.[a-z0-9]+$/i, "");
  const titulo = sinExtension.replace(SUFIJO_MEET, "").replace(FECHA_ENTRE_PARENTESIS, " ").replace(FECHA_AL_FINAL, "")
    .replace(/[_]+/g, " ").replace(/\s+/g, " ").replace(/^[\s\-–—]+|[\s\-–—]+$/g, "").trim();
  return (titulo || sinExtension.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim()).slice(0, LIMITES_MINUTA.titulo);
}

/** La fecha de la reunión que trae el nombre del archivo de Meet (AAAA-MM-DD); null si no trae una válida. */
export function fechaDeArchivo(nombre: string): string | null {
  const m = FECHA_EN_NOMBRE.exec(nombre);
  return m ? fechaValida(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`) : null;
}
