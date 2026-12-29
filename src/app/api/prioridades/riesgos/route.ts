// src/app/api/prioridades/riesgos/route.ts
// GET ?proyectos=PM-2710,PM-011 → { riesgos }: los riesgos abiertos de esos proyectos (pestaña «Riesgos» de cada tablero), del
// más crítico al menos, para el bloque «Riesgos principales y mitigación» de Prioridades GG (2026-12-29). Entra quien tiene la
// página, como /api/prioridades: el Ejecutivo los ve aunque no abra los tableros.

import { NextResponse } from "next/server";
import { requirePage } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { riesgosDeProyectos } from "@/features/tableros/datos/riesgos";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePage(request.headers.get("authorization"), "prioridades");
    const codigos = (new URL(request.url).searchParams.get("proyectos") ?? "").split(",").slice(0, 50);
    return NextResponse.json({ riesgos: await riesgosDeProyectos(codigos) });
  } catch (err) {
    return apiError(err);
  }
}
