// src/app/api/prioridades/route.ts
// GET ?anio=2027 → las prioridades de Gerencia General de ese año (tablero Estrategia) con los proyectos, PML e iniciativas
// que tiene ligados (ver features/tableros/dominio/prioridades.ts). Sin `anio`, el año por defecto; con ?prioridad=<id> (un enlace
// a una prioridad, p. ej. desde la campanita), el año de esa prioridad. Entra quien tiene la página; cada Sponsor ve solo sus
// prioridades y todas solo quien tiene la acción prioridades_ver_todas (2026-12-29).

import { NextResponse } from "next/server";
import { requirePage } from "@/lib/users";
import { apiError } from "@/lib/api-errors";
import { alcancePrioridades, leerPrioridades } from "@/features/tableros/datos/prioridades";
import { esUuid } from "@/features/tableros/dominio/minutas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const me = await requirePage(request.headers.get("authorization"), "prioridades");
    const params = new URL(request.url).searchParams;
    const crudo = params.get("anio");
    const anio = crudo && /^\d{4}$/.test(crudo) ? Number(crudo) : null;
    const prioridad = params.get("prioridad");
    return NextResponse.json(await leerPrioridades(anio, esUuid(prioridad) ? prioridad : null, alcancePrioridades(me)));
  } catch (err) {
    return apiError(err);
  }
}
