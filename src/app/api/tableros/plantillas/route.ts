// src/app/api/tableros/plantillas/route.ts
// Plantillas de tableros. Guardar una se hace desde el tablero (op tablero.guardar_plantilla) y
// crear un tablero desde una, con POST /api/tableros/tableros { plantillaId }.
//  GET               → { plantillas }
//  GET ?id=<uuid>    → { definicion, categoria }: la estructura completa, para editarla (acción plantillas_administrar)
//  PATCH { id, nombre?, descripcion?, clase?, definicion?, cpmBloqueado? } → edita la plantilla (acción plantillas_administrar); clase A/B/C o null;
//                      definicion = grupos y columnas editados (versión +1); cpmBloqueado = true/false: solo un Admin escribe las fechas CPM (sin versión nueva)
//  DELETE ?id=<uuid> → archiva la plantilla (acción plantillas_administrar)

import { NextResponse } from "next/server";
import { exigirAccion } from "@/features/tableros/datos/puerta";
import { archivarPlantilla, editarPlantilla, leerDefinicionPlantilla, listarPlantillas } from "@/features/tableros/datos/plantillas";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    // Con ?id=<uuid>: la estructura completa de esa plantilla, para editarla (solo quien las administra).
    const id = new URL(request.url).searchParams.get("id");
    if (id !== null) {
      await exigirAccion(request, "plantillas_administrar");
      if (!UUID_RE.test(id)) throw new ErrorTablero(400, "Parámetros inválidos");
      const { definicion, categoria } = await leerDefinicionPlantilla(id);
      return NextResponse.json({ definicion, categoria });
    }
    await exigirAccion(request, "tableros_ver");
    return NextResponse.json({ plantillas: await listarPlantillas() });
  } catch (err) {
    return respuestaDeError(err);
  }
}

/** Edita nombre, descripción y Clase (A / B / C, o null para quitarla) de una plantilla. */
export async function PATCH(request: Request) {
  try {
    await exigirAccion(request, "plantillas_administrar");
    const body = (await request.json().catch(() => null)) as { id?: unknown; nombre?: unknown; descripcion?: unknown; clase?: unknown; definicion?: unknown; cpmBloqueado?: unknown } | null;
    const id = typeof body?.id === "string" ? body.id : "";
    if (!UUID_RE.test(id)) throw new ErrorTablero(400, "Parámetros inválidos");
    await editarPlantilla(id, { nombre: body?.nombre, descripcion: body?.descripcion, clase: body?.clase, definicion: body?.definicion, cpmBloqueado: body?.cpmBloqueado });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaDeError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    await exigirAccion(request, "plantillas_administrar");
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!UUID_RE.test(id)) throw new ErrorTablero(400, "Parámetros inválidos");
    await archivarPlantilla(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return respuestaDeError(err);
  }
}
