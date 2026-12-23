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
