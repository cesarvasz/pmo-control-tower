// src/app/api/tableros/tableros/[id]/minutas/route.ts
// Minutas de llamadas de un tablero (2026-12-24, features/tableros/datos/minutas.ts). Pasa por la puerta de Tableros y por el
// motor de permisos del tablero (quién ve, sube y edita lo decide dominio/minutas.ts).
//  GET                      → { minutas, puedoSubir }   (sin las transcripciones)
//  GET ?minuta=<id>          → { transcripcion }
//  POST { op: "preparar", nombre, tamano }                          → { minutaId, ruta, token }  (URL firmada para subir a Storage)
//  POST { op: "crear", titulo, fechaReunion, participantes, minutaId, ruta, nombre, tamano | texto } → { minutaId }  (procesa en segundo plano)
//  POST { op: "guardar", minutaId, titulo, fechaReunion, participantes, contenido, acciones, publicar? }
//  POST { op: "regenerar", minutaId }  ·  { op: "borrar", minutaId }  ·  { op: "accion", accionId, hecha }  ·  { op: "descargar", minutaId } → { url }
// Grabar en la app, por partes (2026-12-28, dominio/minutas-grabacion.ts):
//  POST { op: "grabacion.iniciar", minutaId, fechaReunion, titulo? }                       → { minutaId }  (nace «grabando»)
//  POST { op: "parte.preparar", minutaId, numero, tipo, tamano, inicioSeg, duracionSeg }   → { yaEsta } | { yaEsta: false, ruta, token }
//  POST { op: "parte.confirmar", (lo mismo) }                                               → { ok }  (la transcribe en segundo plano)
//  POST { op: "grabacion.terminar", minutaId, titulo, fechaReunion, participantes, partes } → { minutaId }  (arma la minuta en segundo plano)
// El proceso con Gemini corre con after(): hasta maxDuration (5 min en Vercel con Fluid Compute).

import { after, NextResponse } from "next/server";
import { exigirAccesoTablero } from "@/features/tableros/datos/puerta";
import { accesoDe, leerTableroFila } from "@/features/tableros/datos/tableros";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { puede } from "@/features/tableros/dominio/permisos";
import {
  borrarMinuta, confirmarParte, crearMinuta, enlaceArchivo, guardarMinuta, iniciarGrabacion, leerTranscripcion, listarMinutas,
  marcarAccionMinuta, prepararParte, prepararSubida, procesarMinuta, regenerarMinuta, terminarGrabacion, transcribirParte,
} from "@/features/tableros/datos/minutas";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Cuánto le queda al proceso: el límite de la función menos un margen para guardar el resultado. */
const TIEMPO_PROCESO_MS = (maxDuration - 15) * 1000;

/** «Volver a generar» seguido: a lo más 6 cada 10 minutos por persona (en memoria, por instancia; cuida la cuota de Gemini). */
const VENTANA_MS = 10 * 60_000;
const MAX_POR_VENTANA = 6;
const usos = new Map<string, number[]>();
function contarRegenerar(uid: string) {
  const t = Date.now();
  const recientes = (usos.get(uid) ?? []).filter((x) => t - x < VENTANA_MS);
  if (recientes.length >= MAX_POR_VENTANA) throw new ErrorTablero(429, "Muchos intentos seguidos; espera unos minutos");
  recientes.push(t);
  usos.set(uid, recientes);
}

async function contexto(request: Request, params: Promise<{ id: string }>) {
  const { id } = await params;
  if (!UUID_RE.test(id)) throw new ErrorTablero(404, "Tablero no encontrado");
  const me = await exigirAccesoTablero(request, id);
  const [acceso, tablero] = await Promise.all([accesoDe(me), leerTableroFila(id)]);
  if (!tablero || !puede(acceso.usuario, "ver", tablero, acceso.reglas)) throw new ErrorTablero(404, "Tablero no encontrado");
  return { me, acceso, tablero };
}

/** Lanza el proceso después de responder (la pantalla se entera por los avisos en vivo). */
function procesarDespues(minutaId: string) {
  const limite = Date.now() + TIEMPO_PROCESO_MS;
  after(() => procesarMinuta(minutaId, limite));
}

/** Transcribe una parte recién subida después de responder (la grabación sigue mientras tanto). */
function transcribirDespues(parteId: string) {
  const limite = Date.now() + TIEMPO_PROCESO_MS;
  after(() => transcribirParte(parteId, limite));
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { me, acceso, tablero } = await contexto(request, params);
    const minuta = new URL(request.url).searchParams.get("minuta");
    if (minuta) return NextResponse.json({ transcripcion: await leerTranscripcion(tablero, acceso, me, minuta) });
    const { minutas, permiso } = await listarMinutas(tablero, acceso, me);
    return NextResponse.json({ minutas, puedoSubir: permiso.subir });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const [{ me, acceso, tablero }, cuerpo] = await Promise.all([contexto(request, params), request.json().catch(() => null)]);
    const d = cuerpo as Record<string, unknown> | null;
    if (!d || typeof d !== "object") throw new ErrorTablero(400, "Datos inválidos");
    switch (d.op) {
      case "preparar":
        return NextResponse.json(await prepararSubida(tablero, acceso, d));
      case "crear": {
        const minutaId = await crearMinuta(tablero, acceso, me, d);
        procesarDespues(minutaId);
        return NextResponse.json({ minutaId });
      }
      case "guardar":
        await guardarMinuta(tablero, acceso, me, d);
        return NextResponse.json({ ok: true });
      case "regenerar": {
        contarRegenerar(me.uid);
        const minutaId = await regenerarMinuta(tablero, acceso, me, d.minutaId);
        procesarDespues(minutaId);
        return NextResponse.json({ minutaId });
      }
      case "borrar":
        await borrarMinuta(tablero, acceso, me, d.minutaId);
        return NextResponse.json({ ok: true });
      case "accion":
        await marcarAccionMinuta(tablero, acceso, me, d);
        return NextResponse.json({ ok: true });
      case "descargar":
        return NextResponse.json({ url: await enlaceArchivo(tablero, acceso, me, d.minutaId) });
      case "grabacion.iniciar":
        return NextResponse.json({ minutaId: await iniciarGrabacion(tablero, acceso, me, d) });
      case "parte.preparar":
        return NextResponse.json(await prepararParte(tablero, acceso, me, d));
      case "parte.confirmar":
        transcribirDespues(await confirmarParte(tablero, acceso, me, d));
        return NextResponse.json({ ok: true });
      case "grabacion.terminar": {
        const { minutaId, lanzar } = await terminarGrabacion(tablero, acceso, me, d);
        if (lanzar) procesarDespues(minutaId);
        return NextResponse.json({ minutaId });
      }
      default:
        throw new ErrorTablero(400, "Operación desconocida");
    }
  } catch (err) {
    return respuestaDeError(err);
  }
}
