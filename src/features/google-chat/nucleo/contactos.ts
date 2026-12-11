// SOLO SERVIDOR (salvo contactoDeEvento, que es pura). Bot de Google Chat · núcleo: con quién puede hablar el bot POR SU CUENTA (sin que
// le escriban primero), p. ej. para pedirle a un Sponsor que apruebe una New Limit Date.
// Como app (cuenta de servicio), la Chat API no acepta el correo para encontrar el mensaje directo con una persona: pide su id de Google
// Chat («users/123…»). Ese id llega en cada evento: aquí se guarda (google_chat_contactos) junto con el espacio del mensaje directo. Una
// persona que nunca le ha escrito al bot (y a la que el admin de Workspace no se lo instaló) no se puede contactar por Chat.

import { getSupabaseAdmin, unwrap } from "@/lib/supabase-admin";
import { buscarMensajeDirecto, chatApiDisponible, crearMensajeEn, type MensajeBot } from "./chat-api";
import { esMensajeDirectoConBot, espacioDeEvento, type EventoChat } from "./eventos";

export interface ContactoChat { email: string; usuario: string | null; espacioDm: string | null }

/** Lo que el evento dice de quién escribe: su correo, su id de Chat y (si fue en su mensaje directo con el bot) ese espacio. */
export function contactoDeEvento(e: EventoChat): ContactoChat | null {
  const email = e.chat?.user?.email?.trim().toLowerCase();
  if (!email) return null;
  const nombre = e.chat?.user?.name?.trim();
  const usuario = nombre && nombre.startsWith("users/") ? nombre : null;
  const espacio = espacioDeEvento(e);
  const espacioDm = esMensajeDirectoConBot(espacio) ? espacio!.name! : null;
  if (!usuario && !espacioDm) return null;
  return { email, usuario, espacioDm };
}

/** Guarda (o actualiza) el contacto de quien escribió. true = es nuevo o cambió (p. ej. para entregarle lo que tenía pendiente). */
export async function registrarContacto(e: EventoChat): Promise<{ email: string; nuevo: boolean } | null> {
  const c = contactoDeEvento(e);
  if (!c) return null;
  const db = getSupabaseAdmin();
  const antes = unwrap(await db.from("google_chat_contactos").select("usuario, espacio_dm").eq("email", c.email).maybeSingle());
  const usuario = c.usuario ?? antes?.usuario ?? null;
  const espacioDm = c.espacioDm ?? antes?.espacio_dm ?? null;
  const nuevo = !antes || antes.usuario !== usuario || antes.espacio_dm !== espacioDm;
  if (nuevo) {
    unwrap(await db.from("google_chat_contactos").upsert({ email: c.email, usuario, espacio_dm: espacioDm, actualizado_at: new Date().toISOString() }));
  }
  return { email: c.email, nuevo };
}

/** El espacio del mensaje directo con esa persona: el guardado o, si solo se conoce su id, el que encuentra la Chat API (y se guarda). */
async function espacioDmDe(email: string): Promise<string | null> {
  const db = getSupabaseAdmin();
  const c = unwrap(await db.from("google_chat_contactos").select("usuario, espacio_dm").eq("email", email.toLowerCase()).maybeSingle());
  if (!c) return null;
  if (c.espacio_dm) return c.espacio_dm;
  if (!c.usuario) return null;
  const espacio = await buscarMensajeDirecto(c.usuario);
  if (espacio) unwrap(await db.from("google_chat_contactos").update({ espacio_dm: espacio, actualizado_at: new Date().toISOString() }).eq("email", email.toLowerCase()));
  return espacio;
}

/** Le escribe a una persona en su mensaje directo con el bot. Devuelve el nombre del mensaje (para cambiarlo después) o null si no se pudo
 *  (sin cuenta de servicio, la persona no tiene el bot, o Chat falló: se anota en el log y se sigue). */
export async function mandarA(email: string, m: MensajeBot): Promise<string | null> {
  if (!chatApiDisponible()) return null;
  try {
    const espacio = await espacioDmDe(email);
    return espacio ? await crearMensajeEn(espacio, m) : null;
  } catch (err) {
    console.error(`[google-chat] no se pudo escribirle a ${email}`, err);
    return null;
  }
}
