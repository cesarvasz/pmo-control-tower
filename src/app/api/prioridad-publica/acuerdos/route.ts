// src/app/api/prioridad-publica/acuerdos/route.ts
// Acuerdos desde la vista PÚBLICA de una prioridad (/prioridad/<nombre>, 2026-12-29, decisión del usuario): SIN sesión, cualquiera
// con el enlace registra y cierra acuerdos. No se sabe quién fue: quedan como «Vista pública» (AUTOR_VISTA_PUBLICA). Mismas reglas
// que /api/prioridades/acuerdos (dominio/acuerdos.ts: validación, cierre sin vuelta atrás) y la misma tabla, así que /prioridades los
// ve al momento por los avisos en vivo. Tope de TOPE_PUBLICOS_POR_HORA registros por prioridad y hora contra el abuso.
//  POST  { prioridadId, acuerdo, responsable, fecha } → { acuerdos }   (responsable = "gg" o el id de una persona activa)
//  PATCH { id, estado: "cumplido" | "desestimado" }   → { acuerdos }
// Las dos devuelven la lista al día de esa prioridad para que la vista la pinte sin volver a pedirla.

import { NextResponse } from "next/server";
import {
  AUTOR_VISTA_PUBLICA, cerrarAcuerdo, crearAcuerdo, exigirCupoPublico, exigirPrioridad, listarAcuerdos, prioridadDelAcuerdo,
} from "@/features/tableros/datos/acuerdos";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { esCierreAcuerdo } from "@/features/tableros/dominio/acuerdos";
import { esUuid } from "@/features/tableros/dominio/minutas";

export const dynamic = "force-dynamic";

async function cuerpo(request: Request): Promise<Record<string, unknown>> {
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new ErrorTablero(400, "Solicitud inválida");
  return b as Record<string, unknown>;
}

const conLista = async (prioridadId: string) => NextResponse.json({ acuerdos: (await listarAcuerdos(prioridadId)).acuerdos });

export async function POST(request: Request) {
  try {
    const b = await cuerpo(request);
    if (!esUuid(b.prioridadId)) throw new ErrorTablero(400, "Falta la prioridad");
    await exigirPrioridad(b.prioridadId);
    await exigirCupoPublico(b.prioridadId);
    await crearAcuerdo(b.prioridadId, AUTOR_VISTA_PUBLICA, b);
    return await conLista(b.prioridadId);
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const b = await cuerpo(request);
    if (!esUuid(b.id) || !esCierreAcuerdo(b.estado)) throw new ErrorTablero(400, "Falta el acuerdo o el cierre");
    const prioridad = await prioridadDelAcuerdo(b.id);
    if (!prioridad) throw new ErrorTablero(404, "El acuerdo ya no existe");
    await exigirPrioridad(prioridad);
    await cerrarAcuerdo(b.id, b.estado, AUTOR_VISTA_PUBLICA);
    return await conLista(prioridad);
  } catch (err) {
    return respuestaDeError(err);
  }
}
