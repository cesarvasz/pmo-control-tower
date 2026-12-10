// src/app/api/tableros/tableros/[id]/iniciativa/route.ts
//  GET → la iniciativa de la que nació este proyecto (tableros.desde_iniciativa): { tableroId, iniId, elemento, grupo, columnas, personas,
//        ligados, archivos, comentarios, valoresApp }. Pide poder ver el proyecto Y ver esa iniciativa en el tablero de Iniciativas
//        (datos/iniciativa-del-proyecto.ts). La bitácora y el historial se piden a las rutas del tablero de Iniciativas.

import { NextResponse } from "next/server";
import { exigirAccesoTablero } from "@/features/tableros/datos/puerta";
import { accesoDe, leerTableroFila } from "@/features/tableros/datos/tableros";
import { iniciativaDelProyecto } from "@/features/tableros/datos/iniciativa-del-proyecto";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { puede } from "@/features/tableros/dominio/permisos";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) throw new ErrorTablero(404, "Tablero no encontrado");
    const me = await exigirAccesoTablero(request, id);
    const acceso = await accesoDe(me);
    const tablero = await leerTableroFila(id);
    if (!tablero || !puede(acceso.usuario, "ver", tablero, acceso.reglas)) throw new ErrorTablero(404, "Tablero no encontrado");
    if (!tablero.desdeIniciativa) throw new ErrorTablero(409, "Este tablero no nació de una iniciativa");
    return NextResponse.json(await iniciativaDelProyecto(tablero.desdeIniciativa, me, acceso));
  } catch (err) {
    return respuestaDeError(err);
  }
}
