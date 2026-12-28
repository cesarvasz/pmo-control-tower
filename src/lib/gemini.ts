// src/lib/gemini.ts  (SOLO SERVIDOR)
// Llamada a la API de Gemini (Google AI Studio) por REST, sin SDK. La llave va en GEMINI_API_KEY y nunca sale al
// navegador. El modelo, en GEMINI_MODELO; por defecto el alias «gemini-flash-lite-latest» (Google lo mueve al Flash Lite
// vigente; es el que respondía rápido en la prueba del 2026-12-23, cuando los Flash grandes estaban saturados).
// Si el modelo está saturado (429 / 5xx) o no contesta a tiempo, se prueba el de respaldo.
// Errores con código en el mensaje: ia-sin-configurar | ia-sin-respuesta | ia-error | ia-saturado.

const URL_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const MODELO_POR_DEFECTO = "gemini-flash-lite-latest";
const MODELO_DE_RESPALDO = "gemini-3.5-flash-lite";
const ESPERA_MS = 15_000;

interface RespuestaGemini {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  error?: { message?: string };
}

export const geminiConfigurado = () => !!process.env.GEMINI_API_KEY?.trim();

/** Los modelos en el orden en que se prueban (sin repetir). */
export function modelosAProbar(configurado: string | undefined): string[] {
  return [...new Set([configurado?.trim() || MODELO_POR_DEFECTO, MODELO_DE_RESPALDO])];
}

/** Un fallo por el que vale la pena probar otro modelo: saturado, error del servidor de Google o sin respuesta a tiempo. */
const esPasajero = (status: number) => status === 429 || status >= 500;

/** Pide a Gemini un texto: `sistema` = las instrucciones, `texto` = lo del usuario. Devuelve lo que contesta, tal cual. */
export async function generarConGemini(sistema: string, texto: string, temperatura = 0.3): Promise<string> {
  const llave = process.env.GEMINI_API_KEY?.trim();
  if (!llave) throw new Error("ia-sin-configurar");

  let ultimo = "ia-error";
  for (const modelo of modelosAProbar(process.env.GEMINI_MODELO)) {
    let res: Response;
    try {
      res = await fetch(`${URL_BASE}/${encodeURIComponent(modelo)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": llave },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sistema }] },
          contents: [{ role: "user", parts: [{ text: texto }] }],
          generationConfig: { temperature: temperatura, maxOutputTokens: 8192 },
        }),
        signal: AbortSignal.timeout(ESPERA_MS),
        cache: "no-store",
      });
    } catch (e) {
      // Sin respuesta a tiempo o sin red: se intenta con el siguiente.
      console.error(`[gemini] ${modelo}: ${e instanceof Error ? e.message : "sin respuesta"}`);
      ultimo = "ia-saturado";
      continue;
    }
    const j = (await res.json().catch(() => ({}))) as RespuestaGemini;
    if (!res.ok) {
      // El detalle queda en el log del servidor; al usuario solo le llega un mensaje general.
      console.error(`[gemini] ${modelo}: ${res.status} ${j.error?.message ?? ""}`.trim());
      if (esPasajero(res.status)) { ultimo = "ia-saturado"; continue; }
      throw new Error("ia-error");
    }
    const salida = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
    if (!salida) throw new Error("ia-sin-respuesta");
    return salida;
  }
  throw new Error(ultimo);
}

// ── Pedidos largos y con archivos (Minutas de llamadas, 2026-12-24) ──────────
// Lo de arriba (Mejorar texto) es un texto corto con 15 s de espera. Las minutas mandan transcripciones largas o un audio
// (subido antes a la Files API de Gemini), piden la respuesta en JSON con un esquema y pueden tardar minutos.
// Errores, además de los de arriba: ia-cuota (la versión gratuita llegó a su límite de pedidos) | ia-archivo (Gemini no
// aceptó o no pudo leer el archivo).

const URL_ARCHIVOS = "https://generativelanguage.googleapis.com/upload/v1beta/files";
const URL_V1BETA = "https://generativelanguage.googleapis.com/v1beta";

/** Una parte del mensaje: texto, o un archivo ya subido a la Files API. */
export type ParteGemini = { text: string } | { fileData: { mimeType: string; fileUri: string } };

export interface PedidoGemini {
  /** Las instrucciones de sistema. */
  sistema: string;
  partes: ParteGemini[];
  /** Esquema de la respuesta (responseSchema de Gemini): con él contesta JSON con esa forma. */
  esquema?: unknown;
  temperatura?: number;
  maxTokens?: number;
  /** Espera máxima de cada modelo (ms). */
  esperaMs: number;
  /** Hora límite (ms desde epoch) para todo el pedido: el modelo de respaldo solo se prueba si aún queda tiempo. */
  limite: number;
  /** Modelos en el orden en que se prueban. */
  modelos: string[];
  /** Una respuesta vacía que terminó bien (STOP) vale: p. ej. un pedazo de grabación en silencio. Si no, se prueba otro modelo. */
  vacioValido?: boolean;
}

export interface RespuestaPedido {
  texto: string;
  modelo: string;
  /** Se cortó por el máximo de tokens (la respuesta puede venir incompleta). */
  cortada: boolean;
}

interface RespuestaGeminiCompleta extends RespuestaGemini {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

/** Margen que se deja antes de la hora límite para guardar el resultado (o el error). */
const MARGEN_MS = 8_000;

/** Pide a Gemini con varios modelos de respaldo y una hora límite. Lanza ia-* (ver arriba). */
export async function pedirAGemini(p: PedidoGemini): Promise<RespuestaPedido> {
  const llave = process.env.GEMINI_API_KEY?.trim();
  if (!llave) throw new Error("ia-sin-configurar");

  let ultimo = "ia-error";
  for (const modelo of [...new Set(p.modelos.map((m) => m.trim()).filter(Boolean))]) {
    const espera = Math.min(p.esperaMs, p.limite - Date.now() - MARGEN_MS);
    if (espera < 5_000) { ultimo = ultimo === "ia-error" ? "ia-saturado" : ultimo; break; }
    let res: Response;
    try {
      res = await fetch(`${URL_BASE}/${encodeURIComponent(modelo)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": llave },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: p.sistema }] },
          contents: [{ role: "user", parts: p.partes }],
          generationConfig: {
            temperature: p.temperatura ?? 0.2,
            maxOutputTokens: p.maxTokens ?? 8192,
            ...(p.esquema ? { responseMimeType: "application/json", responseSchema: p.esquema } : {}),
          },
        }),
        signal: AbortSignal.timeout(espera),
        cache: "no-store",
      });
    } catch (e) {
      console.error(`[gemini] ${modelo}: ${e instanceof Error ? e.message : "sin respuesta"}`);
      ultimo = "ia-saturado";
      continue;
    }
    const j = (await res.json().catch(() => ({}))) as RespuestaGeminiCompleta;
    if (!res.ok) {
      console.error(`[gemini] ${modelo}: ${res.status} ${j.error?.message ?? ""}`.trim());
      // 429 = la versión gratuita llegó a su límite (por minuto o por día). Cada modelo tiene su propia cuota: se prueba el siguiente.
      if (res.status === 429) { ultimo = "ia-cuota"; continue; }
      if (esPasajero(res.status)) { ultimo = "ia-saturado"; continue; }
      // 400 con el archivo (formato que no acepta, archivo vencido o ilegible).
      if (res.status === 400 && /file|mime|audio|document|unsupported/i.test(j.error?.message ?? "")) throw new Error("ia-archivo");
      throw new Error("ia-error");
    }
    const candidato = j.candidates?.[0];
    const texto = (candidato?.content?.parts ?? []).map((x) => x.text ?? "").join("").trim();
    if (!texto && p.vacioValido && candidato?.finishReason === "STOP") return { texto: "", modelo, cortada: false };
    if (!texto) {
      console.error(`[gemini] ${modelo}: sin texto (${candidato?.finishReason ?? j.promptFeedback?.blockReason ?? "?"})`);
      ultimo = "ia-sin-respuesta";
      continue;
    }
    return { texto, modelo, cortada: candidato?.finishReason === "MAX_TOKENS" };
  }
  throw new Error(ultimo);
}

export interface ArchivoGemini { nombre: string; uri: string; mimeType: string }

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sube un archivo (audio, PDF) a la Files API de Gemini y espera a que quede listo. Google lo borra solo a las 48 h; igual se
 *  borra al terminar con borrarArchivoDeGemini. */
export async function subirArchivoAGemini(datos: Uint8Array, mimeType: string, nombre: string, limite: number): Promise<ArchivoGemini> {
  const llave = process.env.GEMINI_API_KEY?.trim();
  if (!llave) throw new Error("ia-sin-configurar");
  const espera = () => AbortSignal.timeout(Math.max(5_000, limite - Date.now() - MARGEN_MS));
  try {
    // Subida «resumable» en dos pasos: abrir la sesión (devuelve la URL de subida) y mandar los bytes.
    const inicio = await fetch(URL_ARCHIVOS, {
      method: "POST",
      headers: {
        "x-goog-api-key": llave,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(datos.byteLength),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: nombre.slice(0, 120) } }),
      signal: espera(),
      cache: "no-store",
    });
    const urlSubida = inicio.headers.get("x-goog-upload-url");
    if (!inicio.ok || !urlSubida) {
      console.error(`[gemini] archivo (inicio): ${inicio.status} ${await inicio.text().catch(() => "")}`.slice(0, 500));
      throw new Error(inicio.status === 429 ? "ia-cuota" : esPasajero(inicio.status) ? "ia-saturado" : "ia-archivo");
    }
    const subida = await fetch(urlSubida, {
      method: "POST",
      headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
      body: new Blob([datos as Uint8Array<ArrayBuffer>]),
      signal: espera(),
      cache: "no-store",
    });
    const j = (await subida.json().catch(() => ({}))) as { file?: { name?: string; uri?: string; mimeType?: string; state?: string }; error?: { message?: string } };
    if (!subida.ok || !j.file?.name || !j.file.uri) {
      console.error(`[gemini] archivo (subida): ${subida.status} ${j.error?.message ?? ""}`.trim());
      throw new Error(esPasajero(subida.status) ? "ia-saturado" : "ia-archivo");
    }
    // Queda PROCESSING unos segundos; se usa cuando está ACTIVE.
    let estado = j.file.state ?? "ACTIVE";
    while (estado === "PROCESSING") {
      if (Date.now() > limite - MARGEN_MS - 30_000) throw new Error("ia-saturado");
      await dormir(2_000);
      const r = await fetch(`${URL_V1BETA}/${j.file.name}`, { headers: { "x-goog-api-key": llave }, signal: espera(), cache: "no-store" });
      const f = (await r.json().catch(() => ({}))) as { state?: string };
      estado = r.ok ? f.state ?? "ACTIVE" : "PROCESSING";
    }
    if (estado !== "ACTIVE") {
      console.error(`[gemini] archivo ${j.file.name}: ${estado}`);
      await borrarArchivoDeGemini(j.file.name);
      throw new Error("ia-archivo");
    }
    return { nombre: j.file.name, uri: j.file.uri, mimeType: j.file.mimeType ?? mimeType };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("ia-")) throw e;
    console.error(`[gemini] archivo: ${e instanceof Error ? e.message : "sin respuesta"}`);
    throw new Error("ia-saturado");
  }
}

/** Borra un archivo de la Files API (si falla no importa: Google lo borra solo a las 48 h). */
export async function borrarArchivoDeGemini(nombre: string): Promise<void> {
  const llave = process.env.GEMINI_API_KEY?.trim();
  if (!llave || !/^files\/[\w-]+$/.test(nombre)) return;
  try {
    await fetch(`${URL_V1BETA}/${nombre}`, { method: "DELETE", headers: { "x-goog-api-key": llave }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch { /* Google lo borra solo */ }
}
