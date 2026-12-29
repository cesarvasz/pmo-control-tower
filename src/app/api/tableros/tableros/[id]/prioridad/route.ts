// src/app/api/tableros/tableros/[id]/prioridad/route.ts
//  GET → la «Prioridad GG» de un tablero de proyecto: { porIniciativa, aMano, opciones } (dominio/prioridades.ts → prioridadDelProyecto).
//        porIniciativa = a las que llega por su iniciativa (no se cambian aquí); aMano = la ligada en el tablero (op tablero.estrategia);
//        opciones = las prioridades con Año para elegir. Pide poder ver el tablero.

import { NextResponse } from "next/server";
import { exigirAccesoTablero } from "@/features/tableros/datos/puerta";
import { accesoDe, leerTableroFila } from "@/features/tableros/datos/tableros";
import { prioridadDeTablero } from "@/features/tableros/datos/prioridades";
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
    if (tablero.categoria !== "proyecto") throw new ErrorTablero(409, "La prioridad se liga a los tableros de proyecto");
    return NextResponse.json(await prioridadDeTablero(tablero));
  } catch (err) {
    return respuestaDeError(err);
  }
}
