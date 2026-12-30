// src/app/api/prioridades/riesgos/route.ts
// GET ?proyectos=PM-2710,PM-011 → { riesgos }: los riesgos de esos proyectos en todos sus estados (pestaña «Riesgos» de cada
// tablero), abiertos primero y del más crítico al menos, para el bloque «Riesgos principales y mitigación» de Prioridades GG
// (2026-12-29). La tabla muestra los abiertos; el filtro por responsable y la meta de la semana usan también los cerrados
// (2026-12-30). Entra quien tiene la página, como /api/prioridades: el Ejecutivo los ve aunque no abra los tableros. Sin la
// acción prioridades_ver_todas, solo los de proyectos ligados a SUS prioridades (las que tiene de Sponsor); los demás códigos
// se ignoran.

import { NextResponse } from "next/server";
import { requirePage } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { riesgosDeProyectos } from "@/features/tableros/datos/riesgos";
import { alcancePrioridades, proyectosVisibles } from "@/features/tableros/datos/prioridades";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await requirePage(request.headers.get("authorization"), "prioridades");
    const codigos = (new URL(request.url).searchParams.get("proyectos") ?? "").split(",").slice(0, 50);
    const visibles = await proyectosVisibles(await alcancePrioridades(me));
    const permitidos = visibles ? codigos.filter((c) => visibles.has(c.trim().toUpperCase())) : codigos;
    return NextResponse.json({ riesgos: await riesgosDeProyectos(permitidos) });
  } catch (err) {
    return apiError(err);
  }
}
