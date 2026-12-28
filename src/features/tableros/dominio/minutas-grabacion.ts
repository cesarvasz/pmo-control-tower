// Minutas · grabar en la app (2026-12-28): reuniones presenciales grabadas desde el teléfono (o la computadora) POR PARTES.
// Cada ~10 minutos de grabación el navegador cierra una parte (un archivo de audio completo), la sube y el servidor la
// transcribe mientras la reunión sigue; al terminar se unen los textos (con la hora corrida) y se arma la minuta. Así ninguna
// llamada a Gemini pasa del límite de 5 minutos de Vercel y, si el teléfono se apaga, lo ya subido no se pierde.
// PURO y SIN dependencias: lo usan la grabadora del navegador (ui/minutas/grabadora.ts), el servidor (datos/minutas.ts) y las
// pruebas, también la de Chrome con micrófono simulado.

/** Segundos de grabación por parte (sin contar las pausas). */
export const SEGUNDOS_POR_PARTE = 600;
/** Máximo de partes de una grabación: 60 × 10 min = 10 horas. */
export const MAX_PARTES = 60;
/** Lo más que pesa una parte (el límite del bucket de Storage). A 48 kb/s, 10 minutos pesan unos 4 MB. */
export const MAX_BYTES_PARTE = 50 * 1024 * 1024;
/** Calidad pedida al navegador: voz a 48 kb/s. */
export const BITS_POR_SEGUNDO = 48_000;
/** Una parte más corta que esto al terminar (se tocó «Terminar» justo al cambiar de parte) no se sube. */
export const SEGUNDOS_MINIMOS_PARTE = 1;

/** Formatos en orden de preferencia. Opus en WebM es lo que graba Chrome (el APK de Android) y pesa la mitad que AAC; el iPhone
 *  (Safari) graba AAC en MP4. Probados con Gemini el 2026-12-28 con lo que grabó Chrome: los dos se transcriben bien. */
export const FORMATOS_GRABACION = ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];

/** El formato con que grabar en este navegador (MediaRecorder.isTypeSupported); null = el que elija el navegador. */
export function formatoDeGrabacion(soporta: (tipo: string) => boolean): string | null {
  for (const t of FORMATOS_GRABACION) {
    try { if (soporta(t)) return t; } catch { /* navegador que lanza en vez de contestar: se prueba el siguiente */ }
  }
  return null;
}

/** «audio/webm;codecs=opus» → «audio/webm». */
export const tipoBase = (tipo: string) => tipo.split(";")[0].trim().toLowerCase();

export type ExtensionGrabacion = "webm" | "m4a" | "ogg" | "wav" | "mp3";

export function extensionDeGrabacion(tipo: string): ExtensionGrabacion | null {
  switch (tipoBase(tipo)) {
    case "audio/webm": case "video/webm": return "webm";
    case "audio/mp4": case "video/mp4": case "audio/x-m4a": case "audio/m4a": case "audio/aac": return "m4a";
    case "audio/ogg": return "ogg";
    case "audio/wav": case "audio/x-wav": case "audio/wave": return "wav";
    case "audio/mpeg": case "audio/mp3": return "mp3";
    default: return null;
  }
}

/** El tipo con que se le manda a Gemini (sin códecs; MP4 y M4A como audio/mp4, que es como lo probamos). */
export function mimeParaGemini(tipo: string): string {
  switch (extensionDeGrabacion(tipo)) {
    case "webm": return "audio/webm";
    case "m4a": return "audio/mp4";
    case "ogg": return "audio/ogg";
    case "wav": return "audio/wav";
    case "mp3": return "audio/mp3";
    default: return tipoBase(tipo);
  }
}

/** El archivo de una parte dentro de la carpeta de su minuta: «parte-03.webm». */
export function nombreDeParte(numero: number, tipo: string): string {
  return `parte-${String(numero).padStart(2, "0")}.${extensionDeGrabacion(tipo) ?? "audio"}`;
}

export interface DatosParte {
  numero: number;
  /** El formato que grabó el navegador (con sus códecs). */
  tipo: string;
  tamano: number;
  /** En qué segundo de la grabación empieza (sin contar pausas). */
  inicioSeg: number;
  duracionSeg: number;
}

const entero = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

/** Lo que manda el navegador de una parte (al pedir su subida y al avisar que ya subió). */
export function validarParte(v: unknown): { ok: true; parte: DatosParte } | { ok: false; error: string } {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const numero = entero(o.numero, 1, MAX_PARTES);
  if (numero === null) return { ok: false, error: `La grabación llegó al máximo de ${MAX_PARTES} partes` };
  const tipo = typeof o.tipo === "string" ? o.tipo.trim().slice(0, 100) : "";
  if (!extensionDeGrabacion(tipo)) return { ok: false, error: "Formato de audio no aceptado" };
  const tamano = entero(o.tamano, 1, MAX_BYTES_PARTE);
  if (tamano === null) return { ok: false, error: "La parte está vacía o pasa de 50 MB" };
  const inicioSeg = entero(o.inicioSeg, 0, MAX_PARTES * SEGUNDOS_POR_PARTE * 2) ?? 0;
  const duracionSeg = entero(o.duracionSeg, 0, SEGUNDOS_POR_PARTE * 2) ?? 0;
  return { ok: true, parte: { numero, tipo, tamano, inicioSeg, duracionSeg } };
}

/** «65» → «01:05»; «3725» → «1:02:05». */
export function tiempoCorrido(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const dos = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${dos(m)}:${dos(r)}` : `${dos(m)}:${dos(r)}`;
}

/** «47 min», «1 h 05 min» (para decir cuánto se grabó). */
export function duracionLegible(segundos: number): string {
  const min = Math.round(Math.max(0, segundos) / 60);
  if (min < 1) return "menos de 1 min";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

const MARCA = /^(\s*\[)(\d{1,3}):(\d{2})(?::(\d{2}))?(\])/;

/** Corre `segundos` hacia adelante las marcas de tiempo ([mm:ss] o [h:mm:ss]) con que empieza cada línea. */
export function correrMarcas(texto: string, segundos: number): string {
  if (!segundos) return texto;
  return texto.split("\n").map((l) => l.replace(MARCA, (_t, abre: string, a: string, b: string, c: string | undefined, cierra: string) => {
    const s = c === undefined ? Number(a) * 60 + Number(b) : Number(a) * 3600 + Number(b) * 60 + Number(c);
    return `${abre}${tiempoCorrido(s + segundos)}${cierra}`;
  })).join("\n");
}

export interface ParteTranscrita { numero: number; inicioSeg: number; transcripcion: string | null }

/** Las transcripciones de las partes en una sola, en orden y con la hora corrida desde el inicio de la grabación. */
export function unirPartes(partes: ParteTranscrita[]): string {
  return [...partes].sort((a, b) => a.numero - b.numero)
    .map((p) => correrMarcas((p.transcripcion ?? "").trim(), p.inicioSeg))
    .filter(Boolean)
    .join("\n\n");
}

/** Lo último de una transcripción (para darle el hilo a la parte siguiente): desde el inicio de una línea. */
export function finalDeTranscripcion(texto: string | null, maximo = 1200): string | null {
  const t = (texto ?? "").trim();
  if (!t) return null;
  if (t.length <= maximo) return t;
  const cola = t.slice(-maximo);
  const salto = cola.indexOf("\n");
  return (salto >= 0 && salto < cola.length - 1 ? cola.slice(salto + 1) : cola).trim();
}

/** Sin una parte nueva en este rato, una grabación sin terminar seguramente se cortó (se apagó el teléfono, se cerró la app). */
export const MINUTOS_GRABACION_INTERRUMPIDA = 15;

export function grabacionInterrumpida(ultimaParteIso: string | null, creadaIso: string, ahoraMs: number): boolean {
  const desde = Date.parse(ultimaParteIso ?? creadaIso);
  return Number.isFinite(desde) && ahoraMs - desde > MINUTOS_GRABACION_INTERRUMPIDA * 60_000;
}
