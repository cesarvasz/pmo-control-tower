// src/app/api/prioridades/route.ts
// GET ?anio=2027 → las prioridades de Gerencia General de ese año (tablero Estrategia) con los proyectos, PML e iniciativas
// que tiene ligados (ver features/tableros/dominio/prioridades.ts). Sin `anio`, el año por defecto. Entra quien tiene la página.

import { NextResponse } from "next/server";
import { requirePage } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { leerPrioridades } from "@/features/tableros/datos/prioridades";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requirePage(request.headers.get("authorization"), "prioridades");
    const crudo = new URL(request.url).searchParams.get("anio");
    const anio = crudo && /^\d{4}$/.test(crudo) ? Number(crudo) : null;
    return NextResponse.json(await leerPrioridades(anio));
  } catch (err) {
    return apiError(err);
  }
}
