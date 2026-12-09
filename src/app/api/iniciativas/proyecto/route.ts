// src/app/api/iniciativas/proyecto/route.ts
// «Datos faltantes» de un proyecto que nació de una Iniciativa aprobada (botón en la pestaña Aprobadas de Calidad & Cumplimiento): qué le falta
// para medirse bien en las métricas. Se arma con lo MISMO que ven las métricas (datos/revision-proyecto.ts).
// Requiere la acción «edit_clasificacion», igual que la pestaña.
//  GET ?iniId=IN-161 → { proyecto: { id, codigo, nombre }, revision: RevisionProyecto }

import { NextResponse } from "next/server";
import { requireAction } from "@/lib/users";
import { ErrorTablero, respuestaDeError } from "@/features/tableros/datos/errores";
import { proyectoDeIniciativa } from "@/features/tableros/datos/proyecto-iniciativa";
import { revisionDeProyecto } from "@/features/tableros/datos/revision-proyecto";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireAction(request.headers.get("authorization"), "edit_clasificacion");
    const iniId = (new URL(request.url).searchParams.get("iniId") ?? "").trim();
    if (!iniId || iniId.length > 40) throw new ErrorTablero(400, "Falta el Ini ID");
    const proyecto = await proyectoDeIniciativa(iniId);
    if (!proyecto) throw new ErrorTablero(404, "Esa iniciativa no tiene un proyecto creado en la app");
    return NextResponse.json(await revisionDeProyecto(proyecto.id));
  } catch (err) {
    return respuestaDeError(err);
  }
}
