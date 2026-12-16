// src/lib/push.ts
// SOLO SERVIDOR. Avisos push (fase 5 de la app móvil): guardar las suscripciones de cada navegador/teléfono y mandarles avisos.
// Qué dice cada aviso y a quién le toca: lib/avisosPush.ts (puro). El service worker (public/sw.js) los muestra y, al tocarlos,
// abre la pantalla de su `url`.
//
// Llaves VAPID en el entorno (ver .env.example): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (secreta) y VAPID_SUBJECT. Sin ellas los
// avisos quedan apagados: la app sigue igual y el menú no ofrece activarlos.

import { sendNotification, setVapidDetails, WebPushError } from "web-push";
import { getSupabaseAdmin, leerFilas, unwrap } from "@/lib/supabase-admin";
import type { AvisoPush } from "@/lib/avisosPush";

export function clavePublicaPush(): string | null {
  const publica = process.env.VAPID_PUBLIC_KEY, privada = process.env.VAPID_PRIVATE_KEY;
  return publica && privada ? publica : null;
}

let configurado = false;
function configurar(): boolean {
  const publica = clavePublicaPush();
  if (!publica) return false;
  if (!configurado) {
    setVapidDetails(process.env.VAPID_SUBJECT || "https://pmo-control-tower.vercel.app", publica, process.env.VAPID_PRIVATE_KEY!);
    configurado = true;
  }
  return true;
}

/** La forma de PushSubscription.toJSON() del navegador. */
export interface SuscripcionNavegador {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export function esSuscripcion(x: unknown): x is SuscripcionNavegador {
  const s = x as Partial<SuscripcionNavegador> | null;
  return !!s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 2000
    && typeof s.keys?.p256dh === "string" && typeof s.keys?.auth === "string";
}

/** Guarda (o reasigna a esta cuenta) la suscripción de un navegador. */
export async function guardarSuscripcion(email: string, s: SuscripcionNavegador, userAgent: string | null): Promise<void> {
  unwrap(await getSupabaseAdmin().from("push_suscripciones").upsert({
    endpoint: s.endpoint, email: email.trim().toLowerCase(), p256dh: s.keys.p256dh, auth: s.keys.auth, user_agent: userAgent?.slice(0, 300) ?? null,
  }));
}

/** Quita la suscripción de un navegador (solo si es de esta cuenta). */
export async function borrarSuscripcion(email: string, endpoint: string): Promise<void> {
  unwrap(await getSupabaseAdmin().from("push_suscripciones").delete().eq("endpoint", endpoint).eq("email", email.trim().toLowerCase()));
}

/**
 * Manda el aviso a todos los navegadores de esos correos. Nunca lanza (un aviso que no sale no debe tumbar lo que lo
 * disparó). Una suscripción que el servicio de push da por vencida (404/410: la persona desinstaló la app o quitó el
 * permiso) se borra. Devuelve a cuántos navegadores llegó.
 */
export async function avisarA(correos: string[], aviso: AvisoPush): Promise<number> {
  const lista = [...new Set(correos.map((c) => c.trim().toLowerCase()).filter(Boolean))];
  if (!lista.length || !configurar()) return 0;
  try {
    const db = getSupabaseAdmin();
    const subs = await leerFilas(db.from("push_suscripciones").select("endpoint, p256dh, auth").in("email", lista));
    const cuerpo = JSON.stringify(aviso);
    const resultados = await Promise.all(subs.map(async (s) => {
      try {
        // TTL 12 h: si el teléfono está apagado más tiempo, el aviso ya no sirve. urgency high: que llegue aunque ahorre batería.
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, cuerpo, { TTL: 12 * 3600, urgency: "high" });
        return { endpoint: s.endpoint, ok: true, vencida: false };
      } catch (e) {
        const vencida = e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410);
        if (!vencida) console.warn("[push] no se pudo mandar un aviso:", e instanceof Error ? e.message : e);
        return { endpoint: s.endpoint, ok: false, vencida };
      }
    }));
    const vencidas = resultados.filter((r) => r.vencida).map((r) => r.endpoint);
    const enviadas = resultados.filter((r) => r.ok).map((r) => r.endpoint);
    await Promise.all([
      vencidas.length ? db.from("push_suscripciones").delete().in("endpoint", vencidas) : null,
      enviadas.length ? db.from("push_suscripciones").update({ ultimo_envio_at: new Date().toISOString() }).in("endpoint", enviadas) : null,
    ]);
    return enviadas.length;
  } catch (e) {
    console.warn("[push] falló el envío de avisos:", e instanceof Error ? e.message : e);
    return 0;
  }
}
