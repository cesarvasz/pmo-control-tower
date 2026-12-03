// SOLO SERVIDOR. Correo de la bitácora de Iniciativas (reglas en dominio/correo-bitacora.ts).
// Un Apps Script en la cuenta del PMO (apps-script/bitacora-correo.gs) revisa Gmail cada minuto y manda cada correo nuevo
// dirigido a una dirección «cuenta+in-120.k7f3q2@…» a POST /api/bitacora-correo:
//   1. recibirCorreo: valida dirección (Ini ID + etiqueta firmada) y remitente (@c807.com), evita duplicados por Message-ID
//      (tabla bitacora_correos), crea la entrada de la bitácora a nombre de quien lo mandó y devuelve una URL firmada por
//      adjunto (el script los sube directo a Storage: Vercel no acepta peticiones de más de 4.5 MB).
//   2. confirmarAdjuntos: cuando el script terminó de subirlos, quedan visibles.
// Variables: BITACORA_CORREO (la cuenta del PMO que recibe, p. ej. pmo@c807.com) y BITACORA_CORREO_SECRET (lo manda el script).

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin, PG, unwrap } from "@/lib/supabase-admin";
import { appUserPorEmail } from "@/lib/users";
import { MAX_ADJUNTOS_COMENTARIO, MAX_COMENTARIO } from "../dominio/bitacora";
import {
  ALFABETO_ETIQUETA, direccionDeBitacora, LARGO_ETIQUETA, leerDireccion, parteDeIniId, remitentePermitido, textoDeCorreo,
} from "../dominio/correo-bitacora";
import { columnasNuevaIni } from "../dominio/nueva-iniciativa";
import { textoCelda, type TableroCompleto } from "../dominio/tablero";
import { tableroDeIniciativas } from "./iniciativas-app";
import { ejecutarOperacion, prepararAdjuntoAComentario, confirmarAdjuntoDeServidor, reintentarAdjunto, type Actor } from "./operaciones";
import { aColumna, aElemento, leerTableroFila, type Acceso } from "./tableros";
import { ErrorTablero } from "./errores";

/** El correo actúa con acceso de sistema: la puerta es la dirección firmada + el remitente de la empresa. */
const ACCESO_SISTEMA: Acceso = { usuario: { rolId: "admin", esAdmin: true, personaId: null }, reglas: [] };
const MAX_BYTES = 50 * 1024 * 1024;
const db = () => getSupabaseAdmin();

/** La cuenta del PMO que recibe los correos (BITACORA_CORREO); null = apagado. */
export function cuentaBitacora(): string | null {
  const c = process.env.BITACORA_CORREO?.trim().toLowerCase();
  return c && /^[^@\s+]+@[^@\s]+$/.test(c) ? c : null;
}

/** El dominio de los remitentes permitidos: el de la empresa (el de la cuenta, si no está NEXT_PUBLIC_ALLOWED_DOMAIN). */
function dominioEmpresa(cuenta: string): string {
  return (process.env.NEXT_PUBLIC_ALLOWED_DOMAIN?.trim().replace(/^@/, "") || cuenta.split("@")[1]).toLowerCase();
}

/** ¿El que llama es el script? (Authorization: Bearer BITACORA_CORREO_SECRET) */
export function esElScript(authorization: string | null): boolean {
  const secreto = process.env.BITACORA_CORREO_SECRET;
  if (!secreto || !authorization?.startsWith("Bearer ")) return false;
  const a = createHash("sha256").update(authorization.slice(7)).digest();
  const b = createHash("sha256").update(secreto).digest();
  return timingSafeEqual(a, b);
}

/** La etiqueta de la dirección de un elemento: firma corta (no se puede adivinar ni sacar de otra dirección). */
export function etiquetaDe(elementoId: string): string {
  const base = process.env.SUPABASE_SECRET_KEY;
  if (!base) throw new Error("Falta SUPABASE_SECRET_KEY para firmar");
  const llave = createHash("sha256").update(`tableros/bitacora-correo:${base}`).digest();
  const d = createHmac("sha256", llave).update(elementoId).digest();
  return Array.from(d.subarray(0, LARGO_ETIQUETA), (b) => ALFABETO_ETIQUETA[b % ALFABETO_ETIQUETA.length]).join("");
}

const mismaEtiqueta = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** La dirección de la bitácora de un elemento, para mostrarla. Por ahora solo las iniciativas del tablero oficial. */
export async function correoDeElemento(t: TableroCompleto, elementoId: string): Promise<string | null> {
  const cuenta = cuentaBitacora();
  if (!cuenta || t.tablero.categoria !== "iniciativas") return null;
  const e = t.elementos.find((x) => x.id === elementoId);
  const col = columnasNuevaIni(t.columnas).iniId;
  if (!e || e.parentId || !col || (await tableroDeIniciativas()) !== t.tablero.id) return null;
  const iniId = textoCelda(col, e.valores[col.id]);
  return iniId ? direccionDeBitacora(cuenta, iniId, etiquetaDe(e.id)) : null;
}

// ── Recibir ─────────────────────────────────────────────────────────────────────────────────

export interface CorreoEntrante {
  /** Message-ID del correo (o el id de Gmail): con él no se duplica si el script lo vuelve a mandar. */
  mensajeId: string;
  de: { email: string; nombre: string };
  /** Las direcciones a las que llegó (Para, CC y Delivered-To): se toman las de bitácora de esta cuenta. */
  para: string[];
  asunto: string;
  texto: string;
  adjuntos: { indice: number; nombre: string; tipoMime: string | null; tamano: number }[];
}

export interface ResultadoCorreo {
  direccion: string;
  estado: "creado" | "repetido" | "ignorado";
  motivo?: string;
  iniciativa?: string;
  /** Adjuntos que el script tiene que subir (PUT a `url`) y luego confirmar. */
  subidas: { indice: number; archivoId: string; url: string }[];
  /** Adjuntos que no se guardan (y por qué). */
  omitidos: { indice: number; motivo: string }[];
}

/** Quién queda como autor: su cuenta de la app si tiene; si no, su nombre del Directorio (o el del correo). */
async function autorDe(de: CorreoEntrante["de"]): Promise<Actor> {
  const email = de.email.trim().toLowerCase();
  const [cuenta, persona] = await Promise.all([
    appUserPorEmail(email).catch(() => null),
    db().from("personas").select("nombre").eq("email", email).eq("activo", true).maybeSingle().then((r) => r.data),
  ]);
  const nombre = persona?.nombre || cuenta?.displayName || de.nombre.trim() || email;
  return { uid: cuenta?.uid ?? null, email, displayName: nombre, permissions: cuenta?.permissions ?? { pages: {}, actions: {}, groups: {} } };
}

export async function recibirCorreo(c: CorreoEntrante): Promise<ResultadoCorreo[]> {
  const cuenta = cuentaBitacora();
  if (!cuenta) throw new ErrorTablero(503, "El correo de la bitácora no está configurado (BITACORA_CORREO)");
  const direcciones = [...new Set(c.para.map((d) => d.trim().toLowerCase()))]
    .map((direccion) => ({ direccion, d: leerDireccion(direccion, cuenta) }))
    .filter((x): x is { direccion: string; d: NonNullable<ReturnType<typeof leerDireccion>> } => !!x.d);
  if (!direcciones.length) return [];
  const ignorado = (direccion: string, motivo: string): ResultadoCorreo => ({ direccion, estado: "ignorado", motivo, subidas: [], omitidos: [] });
  if (!remitentePermitido(c.de.email, dominioEmpresa(cuenta))) {
    return direcciones.map((x) => ignorado(x.direccion, "el remitente no es de la empresa"));
  }

  const tableroId = await tableroDeIniciativas();
  const tablero = tableroId ? await leerTableroFila(tableroId) : null;
  if (!tablero) throw new ErrorTablero(503, "No encontré el tablero de Iniciativas");
  const columnas = (unwrap(await db().from("tablero_columnas").select("*").eq("tablero_id", tablero.id).is("archivada_at", null)) ?? []).map(aColumna);
  const col = columnasNuevaIni(columnas).iniId;
  if (!col) throw new ErrorTablero(503, "El tablero de Iniciativas no tiene columna de Ini ID");
  const autor = await autorDe(c.de);

  const out: ResultadoCorreo[] = [];
  for (const { direccion, d } of direcciones) {
    // El Ini ID de la dirección («in-120») → la iniciativa cuyo Ini ID termina en ese número y cuya etiqueta cuadra.
    const numero = d.iniId.match(/(\d+)$/)?.[1];
    const filas = numero
      ? unwrap(await db().from("elementos").select("*").eq("tablero_id", tablero.id).is("archivado_at", null).is("parent_id", null)
        .ilike(`valores->>${col.id}`, `%${numero}`)) ?? []
      : [];
    const e = filas.map(aElemento).find((x) => parteDeIniId(textoCelda(col, x.valores[col.id])) === d.iniId && mismaEtiqueta(etiquetaDe(x.id), d.etiqueta));
    if (!e) { out.push(ignorado(direccion, "la dirección no corresponde a ninguna iniciativa vigente")); continue; }
    const iniciativa = `${textoCelda(col, e.valores[col.id])} · ${e.nombre}`;
    out.push({ ...(await pasarCorreo(c, autor, tablero, e.id, direccion)), iniciativa });
  }
  return out;
}

async function pasarCorreo(c: CorreoEntrante, autor: Actor, tablero: NonNullable<Awaited<ReturnType<typeof leerTableroFila>>>, elementoId: string, direccion: string): Promise<ResultadoCorreo> {
  // Primero se aparta el Message-ID: si ya estaba, es el mismo correo otra vez (el script reintentó).
  const apartado = await db().from("bitacora_correos").insert({
    mensaje_id: c.mensajeId.slice(0, 500), elemento_id: elementoId, remitente: autor.email, asunto: c.asunto.slice(0, 500) || null,
  }).select("id").single();
  if (apartado.error) {
    if (apartado.error.code !== PG.uniqueViolation) throw new Error(apartado.error.message);
    return repetido(c, elementoId, direccion);
  }
  try {
    const { id: comentarioId } = (await ejecutarOperacion(autor, ACCESO_SISTEMA, tablero, {
      op: "comentario.crear", elementoId, texto: textoDeCorreo({ asunto: c.asunto, cuerpo: c.texto, maximo: MAX_COMENTARIO }), conArchivos: c.adjuntos.length > 0,
    })) as { id: string };
    unwrap(await db().from("bitacora_correos").update({ comentario_id: comentarioId }).eq("id", apartado.data.id));
    const r: ResultadoCorreo = { direccion, estado: "creado", subidas: [], omitidos: [] };
    for (const [i, a] of c.adjuntos.entries()) {
      if (i >= MAX_ADJUNTOS_COMENTARIO) { r.omitidos.push({ indice: a.indice, motivo: `solo se guardan ${MAX_ADJUNTOS_COMENTARIO} por correo` }); continue; }
      if (a.tamano > MAX_BYTES) { r.omitidos.push({ indice: a.indice, motivo: "pasa de 50 MB" }); continue; }
      const s = await prepararAdjuntoAComentario(autor, ACCESO_SISTEMA, tablero, { comentarioId, nombre: a.nombre, tipoMime: a.tipoMime, tamano: a.tamano });
      r.subidas.push({ indice: a.indice, ...s });
    }
    return r;
  } catch (e) {
    // No quedó: se suelta el Message-ID para que el siguiente intento del script lo vuelva a pasar.
    await db().from("bitacora_correos").delete().eq("id", apartado.data.id);
    throw e;
  }
}

/** El correo ya se había pasado: si quedaron adjuntos sin subir (el script se cortó), se le dan URLs nuevas. */
async function repetido(c: CorreoEntrante, elementoId: string, direccion: string): Promise<ResultadoCorreo> {
  const r: ResultadoCorreo = { direccion, estado: "repetido", subidas: [], omitidos: [] };
  const previo = unwrap(await db().from("bitacora_correos").select("comentario_id").eq("mensaje_id", c.mensajeId.slice(0, 500)).eq("elemento_id", elementoId).maybeSingle());
  if (!previo?.comentario_id) return r;
  const pendientes = unwrap(await db().from("elemento_archivos").select("id, nombre").eq("comentario_id", previo.comentario_id)
    .eq("estado", "pendiente").is("borrado_at", null).order("creado_at")) ?? [];
  for (const p of pendientes) {
    // Si ya está en Storage, solo faltaba confirmarlo; si no, se vuelve a subir (se reconoce por el nombre).
    if (await confirmarAdjuntoDeServidor(p.id)) continue;
    const a = c.adjuntos.find((x) => x.nombre === p.nombre);
    const url = a ? await reintentarAdjunto(p.id) : null;
    if (a && url) r.subidas.push({ indice: a.indice, archivoId: p.id, url });
  }
  return r;
}

/** El script terminó de subir: quedan visibles los que de verdad están en Storage. */
export async function confirmarAdjuntos(archivoIds: unknown): Promise<{ confirmados: number; faltan: string[] }> {
  const ids = Array.isArray(archivoIds) ? archivoIds.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
  const faltan: string[] = [];
  for (const id of ids) if (!(await confirmarAdjuntoDeServidor(id))) faltan.push(id);
  return { confirmados: ids.length - faltan.length, faltan };
}
