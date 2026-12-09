// src/app/api/tableros/tableros/[id]/datos-faltantes/route.ts
//  GET → { proyecto, revision }: «Datos faltantes» de un proyecto nacido de una iniciativa, desde el propio tablero (botón del encabezado).
// Es lo mismo que ve el botón de la pestaña Aprobadas (datos/revision-proyecto.ts). Revisa todo el tablero, así que pide poder editar valores
// y no estar limitado a «solo lo mío».

import { NextResponse } from "next/server";
import { exigirAccesoTablero } from "@/features/tableros/datos/puerta";
import { accesoDe, leerTableroFila } from "@/features/tableros/datos/tableros";
import { revisionDeProyecto } from "@/features/tableros/datos/revision-proyecto";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { puede, reglaQueAplica } from "@/features/tableros/dominio/permisos";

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
    if (!puede(acceso.usuario, "editar_valor", tablero, acceso.reglas) || (!acceso.usuario.esAdmin && reglaQueAplica(acceso.usuario, tablero, acceso.reglas)?.soloLoMio)) {
      throw new ErrorTablero(403, "Para ver los datos faltantes necesitas poder editar todo el tablero");
    }
    return NextResponse.json(await revisionDeProyecto(id));
  } catch (err) {
    return respuestaDeError(err);
  }
}
